mod commands;
mod db;
mod dock;
mod model;
mod reminders;
mod state;

use dock::{DockEdge, DockedBar, PixelRect};
use state::AppState;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow, Window, WindowEvent,
};
use windows_sys::Win32::Foundation::POINT;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, GetSystemMetrics, SM_SWAPBUTTON};

pub fn run() {
    tauri::Builder::default()
        // Must be registered first so a second launch focuses the running app
        // instead of starting a second reminder scheduler.
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler(tauri::generate_handler![
            commands::list_tasks,
            commands::create_task,
            commands::update_task,
            commands::toggle_task,
            commands::delete_task,
            commands::reorder_tasks,
            commands::snooze_reminder,
            commands::get_settings,
            commands::set_theme,
            commands::set_opacity,
            commands::set_auto_height,
            commands::set_autostart,
            commands::set_window_height,
            commands::set_window_width,
            commands::set_window_compact,
            commands::get_window_state,
            commands::begin_ball_pull,
            commands::restore_docked_bar,
            commands::hide_to_tray,
            commands::quit_app,
        ])
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let conn = db::open(&data_dir.join("daily-planner.db"))?;
            let auto_height = db::get_setting(&conn, "auto_height", "1") != "0";
            app.manage(AppState {
                conn: Mutex::new(conn),
                auto_height: AtomicBool::new(auto_height),
                expected_height: Mutex::new(None),
                quitting: AtomicBool::new(false),
                geometry_save_scheduled: AtomicBool::new(false),
                compact: AtomicBool::new(false),
                restore_height: Mutex::new(None),
                restore_width: Mutex::new(None),
                expected_moves: Mutex::new(Vec::new()),
                dock: Mutex::new(None),
                dock_armed: AtomicBool::new(false),
                undock_pending: AtomicBool::new(false),
                dock_finalize_pending: AtomicBool::new(false),
                ball_click_pending: AtomicBool::new(false),
                ball_origin_y: Mutex::new(None),
                ball_origin_cursor: Mutex::new(None),
            });

            setup_tray(app.handle())?;

            if let Some(window) = app.get_webview_window("main") {
                restore_geometry(app.handle(), &window);
                window.show()?;
            }

            reminders::spawn(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let state = app.state::<AppState>();
                    if !state.quitting.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
                WindowEvent::Moved(_) => {
                    schedule_geometry_save(app);
                    handle_moved(app, window);
                }
                WindowEvent::Resized(_) => handle_resize(app, window),
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn show_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn hide_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "显示面板", true, None::<&str>)?;
    let hide = MenuItem::with_id(app, "hide", "隐藏面板", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出 daily-planner", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &hide, &quit])?;

    TrayIconBuilder::with_id("main")
        .tooltip("daily-planner")
        .icon(tauri::include_image!("icons/32x32.png"))
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => show_main(app),
            "hide" => hide_main(app),
            "quit" => {
                persist_geometry_now(app);
                app.state::<AppState>()
                    .quitting
                    .store(true, Ordering::SeqCst);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(window) = app.get_webview_window("main") {
                    if window.is_visible().unwrap_or(false) {
                        let _ = window.hide();
                    } else {
                        let _ = window.show();
                        let _ = window.set_focus();
                    }
                }
            }
        })
        .build(app)?;
    Ok(())
}

fn restore_geometry(app: &AppHandle, window: &WebviewWindow) {
    let (width, height, x, y) = {
        let state = app.state::<AppState>();
        let conn = match state.conn.lock() {
            Ok(conn) => conn,
            Err(_) => return,
        };
        (
            db::get_setting(&conn, "win_w", "320")
                .parse::<f64>()
                .unwrap_or(320.0),
            db::get_setting(&conn, "win_h", "420")
                .parse::<f64>()
                .unwrap_or(420.0),
            db::get_setting(&conn, "win_x", "").parse::<i32>().ok(),
            db::get_setting(&conn, "win_y", "").parse::<i32>().ok(),
        )
    };

    let width = width.clamp(280.0, 900.0);
    let height = height.clamp(180.0, 1000.0);
    let _ = window.set_size(LogicalSize::new(width, height));

    let mut placed = false;
    if let (Some(x), Some(y)) = (x, y) {
        if point_on_screen(app, x, y) {
            let _ = window.set_position(PhysicalPosition::new(x, y));
            placed = true;
        }
    }
    if !placed {
        place_default(window, width);
    }
}

fn point_on_screen(app: &AppHandle, x: i32, y: i32) -> bool {
    match app.available_monitors() {
        Ok(monitors) => monitors.iter().any(|monitor| {
            let origin = monitor.position();
            let size = monitor.size();
            x >= origin.x
                && y >= origin.y
                && x < origin.x + size.width as i32
                && y < origin.y + size.height as i32
        }),
        Err(_) => false,
    }
}

/// Default: near the right edge, a small margin below the top.
fn place_default(window: &WebviewWindow, width: f64) {
    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let origin = monitor.position();
        let size = monitor.size();
        let margin = 24.0 * scale;
        let x = origin.x + size.width as i32 - (width * scale) as i32 - margin as i32;
        let y = origin.y + (72.0 * scale) as i32;
        let _ = window.set_position(PhysicalPosition::new(x.max(origin.x), y));
    }
}

fn handle_resize(app: &AppHandle, window: &Window) {
    let state = app.state::<AppState>();
    // Compact mode owns the height; its resize must not disable auto height or
    // overwrite the geometry the user will return to.
    if state.is_compact() {
        return;
    }
    let scale = window.scale_factor().unwrap_or(1.0);
    let size = match window.inner_size() {
        Ok(size) => size,
        Err(_) => return,
    };
    let logical_height = size.height as f64 / scale;

    if state.is_auto_height() {
        let expected = state
            .expected_height
            .lock()
            .ok()
            .and_then(|guard| guard.as_ref().map(|value| (value.logical, value.at)));

        if let Some((expected_height, at)) = expected {
            let programmatic = at.elapsed() < Duration::from_millis(2000)
                && (expected_height - logical_height).abs() <= 10.0;
            if !programmatic {
                // The user dragged a window edge. Respect that size and stop
                // auto-fitting until it is turned back on in settings.
                state.set_auto_height(false);
                if let Ok(conn) = state.conn.lock() {
                    let _ = db::set_setting(&conn, "auto_height", "0");
                }
                let _ = app.emit("settings-changed", ());
            }
        }
    }

    schedule_geometry_save(app);
}

pub(crate) fn physical(logical: f64, scale: f64) -> i32 {
    (logical * scale).round() as i32
}

pub(crate) fn monitor_rect(monitor: &tauri::Monitor) -> PixelRect {
    let origin = monitor.position();
    let size = monitor.size();
    PixelRect::new(origin.x, origin.y, size.width as i32, size.height as i32)
}

fn window_rect(position: PhysicalPosition<i32>, size: tauri::PhysicalSize<u32>) -> PixelRect {
    PixelRect::new(
        position.x,
        position.y,
        size.width as i32,
        size.height as i32,
    )
}

/// Win32 because Tauri has no pointer-up event for an OS-driven drag; the
/// high bit of GetAsyncKeyState is the current state of the button.
///
/// Tauri starts a drag on the logical primary button, while GetAsyncKeyState
/// reports physical buttons. When Windows is set to swap the buttons, the
/// primary button is the physical right one, so check `SM_SWAPBUTTON` first;
/// otherwise a press looks released and every gesture becomes a click.
fn is_primary_button_down() -> bool {
    let button = if swapped_buttons() {
        VK_RBUTTON
    } else {
        VK_LBUTTON
    };
    // SAFETY: GetAsyncKeyState is a pure query and both virtual-key codes are
    // valid keys.
    let state = unsafe { GetAsyncKeyState(i32::from(button)) };
    (state as u16 & 0x8000) != 0
}

fn swapped_buttons() -> bool {
    // SAFETY: GetSystemMetrics is a pure query.
    unsafe { GetSystemMetrics(SM_SWAPBUTTON) != 0 }
}

/// Screen cursor position in physical pixels, the same space as window and
/// monitor rects.
fn screen_cursor_position() -> Option<(i32, i32)> {
    let mut point = POINT { x: 0, y: 0 };
    // SAFETY: GetCursorPos writes to a valid POINT.
    let ok = unsafe { GetCursorPos(&mut point) };
    (ok != 0).then_some((point.x, point.y))
}

/// Pull-out is measured on the cursor, not the window. Windows can move the
/// window when the button goes up even though the pointer never moved, and
/// that transient move must not turn a click into a drag.
fn cursor_pulled_out(edge: DockEdge, origin: (i32, i32), ball: i32, margin: i32) -> Option<bool> {
    let (x, _) = screen_cursor_position()?;
    let inward = match edge {
        DockEdge::Left => x - origin.0,
        DockEdge::Right => origin.0 - x,
    };
    Some(inward > ball / 2 + margin)
}

/// Puts the ball back on the edge at its current height. While the ball is
/// docked, every move that is not an active pull of the ball itself lands
/// here, including the OS drag's final position adjustment on mouse-up.
fn pin_ball(
    window: &Window,
    position: PhysicalPosition<i32>,
    monitor: PixelRect,
    ball: i32,
    edge: DockEdge,
) {
    pin_ball_to(window, position, monitor, ball, edge, position.y);
}

/// Pins the ball to the docked edge at `y`. Pulling below the undock
/// threshold must not let the ball follow the cursor vertically: the click
/// restore keeps the press-time y, so that movement would be discarded.
fn pin_ball_to(
    window: &Window,
    position: PhysicalPosition<i32>,
    monitor: PixelRect,
    ball: i32,
    edge: DockEdge,
    y: i32,
) {
    let x = dock::docked_x(edge, monitor, ball);
    let y = y.clamp(monitor.top(), (monitor.bottom() - ball).max(monitor.top()));
    if position.x != x || position.y != y {
        let _ = window.set_position(PhysicalPosition::new(x, y));
    }
}

fn handle_moved(app: &AppHandle, window: &Window) {
    let state = app.state::<AppState>();
    if !state.is_compact() {
        return;
    }

    let (Ok(position), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return;
    };
    // The width fit repositions the bar around its near screen edge. That
    // programmatic move is not a drag toward an edge, so it must not dock.
    if state.take_expected_move(position.x, position.y) {
        return;
    }
    let scale = window.scale_factor().unwrap_or(1.0);
    let bar = window_rect(position, size);
    let ball = physical(dock::BALL_WINDOW, scale);

    if let Some(docked) = state.docked_bar() {
        // The ball straddles the screen edge, so `current_monitor()` may pick
        // the neighbouring monitor; use the one recorded at dock time.
        let monitor = docked.monitor;
        let edge = docked.edge;
        // Only a drag that started on the ball may pull it out. After the bar
        // docks, the OS keeps moving the window from the original grab point,
        // which can be hundreds of pixels away; pinning those moves keeps the
        // ball on the edge and makes mouse-up keep it there.
        let pulling = state.is_dock_armed() && is_primary_button_down();
        if pulling {
            let margin = physical(dock::UNDOCK_MARGIN, scale);
            let origin = state
                .ball_origin_cursor
                .lock()
                .ok()
                .and_then(|guard| *guard);
            let pulled = origin
                .and_then(|origin| cursor_pulled_out(edge, origin, ball, margin))
                .unwrap_or_else(|| dock::pulled_out(edge, bar, monitor, ball, margin));
            if pulled {
                schedule_undock(app);
            } else {
                let origin_y = state
                    .ball_origin_y
                    .lock()
                    .ok()
                    .and_then(|guard| *guard)
                    .unwrap_or(position.y);
                pin_ball_to(window, position, monitor, ball, edge, origin_y);
            }
        } else {
            pin_ball(window, position, monitor, ball, edge);
        }
        return;
    }

    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let monitor = monitor_rect(&monitor);
    // Pass every monitor so the seam between two displays is not treated as
    // a screen edge. If enumeration fails, fall back to the current monitor
    // alone, which keeps the previous single-monitor behaviour.
    let monitors = app
        .available_monitors()
        .map(|list| list.iter().map(monitor_rect).collect::<Vec<_>>())
        .unwrap_or_else(|_| vec![monitor]);
    if let Some(edge) = dock::dock_edge(&monitors, monitor, bar, physical(dock::DOCK_MARGIN, scale))
    {
        dock_window(app, edge);
    }
}

/// Called on mouse-down on the ball. Arms a pull-out and watches for a click.
/// Any release that still leaves the ball docked is a click: pulling far
/// enough already undocks it, and tiny pointer jitter must not eat the click.
pub(crate) fn arm_ball_pull(app: &AppHandle, state: &AppState) {
    if !state.is_compact() || !state.is_docked() {
        return;
    }
    state.set_dock_armed(true);
    if state.ball_click_pending.swap(true, Ordering::SeqCst) {
        return;
    }
    if let Some(y) = app
        .get_webview_window("main")
        .and_then(|window| window.outer_position().ok())
        .map(|position| position.y)
    {
        if let Ok(mut origin) = state.ball_origin_y.lock() {
            *origin = Some(y);
        }
    }
    if let Some(cursor) = screen_cursor_position() {
        if let Ok(mut origin) = state.ball_origin_cursor.lock() {
            *origin = Some(cursor);
        }
    }

    let app = app.clone();
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_millis(40));
            let state = app.state::<AppState>();
            if !state.is_compact() || !state.is_docked() {
                break;
            }
            if !is_primary_button_down() {
                if !state.undock_pending.load(Ordering::SeqCst) {
                    // A click expands the ball back into the compact bar just
                    // inside the edge. Rust resizes before the event, and the
                    // view keeps its minimized state, so the full panel is not
                    // involved.
                    let handle = app.clone();
                    let _ = app.run_on_main_thread(move || restore_bar_from_click(&handle));
                }
                break;
            }
        }
        app.state::<AppState>()
            .ball_click_pending
            .store(false, Ordering::SeqCst);
    });
}

/// A resize is ignored while the native drag loop is active. Wait for the
/// mouse-up, then hand the resize to the main thread.
fn schedule_undock(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.undock_pending.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_millis(40));
            let state = app.state::<AppState>();
            if !state.is_compact() || !state.is_docked() {
                break;
            }
            if !is_primary_button_down() {
                let handle = app.clone();
                let _ =
                    app.run_on_main_thread(move || undock_window(&handle, dock::DOCK_CLEARANCE));
                break;
            }
        }
        app.state::<AppState>()
            .undock_pending
            .store(false, Ordering::SeqCst);
    });
}

fn dock_window(app: &AppHandle, edge: DockEdge) {
    let state = app.state::<AppState>();
    if !state.is_compact() || state.is_docked() {
        return;
    }
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(position), Ok(size), Ok(Some(monitor))) = (
        window.outer_position(),
        window.outer_size(),
        window.current_monitor(),
    ) else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let monitor = monitor_rect(&monitor);
    let (x, y) = dock::ball_position(
        monitor,
        edge,
        window_rect(position, size),
        physical(dock::BALL_WINDOW, scale),
    );

    {
        let Ok(mut dock) = state.dock.lock() else {
            return;
        };
        if dock.is_some() {
            return;
        }
        // Record the bar and its monitor before moving: the ball will
        // straddle the screen edge, so a later undock or expand cannot rely
        // on the window's current monitor.
        *dock = Some(DockedBar {
            edge,
            bar_width: size.width as f64 / scale,
            bar_height: size.height as f64 / scale,
            monitor,
        });
    }

    state.set_dock_armed(false);
    let _ = app.emit("compact-docked", edge.as_str());
    // Lower the min width before shrinking, then move the ball half offscreen.
    let _ = window.set_min_size(Some(LogicalSize::new(
        dock::BALL_WINDOW,
        dock::COMPACT_HEIGHT,
    )));
    let _ = window.set_size(LogicalSize::new(dock::BALL_WINDOW, dock::BALL_WINDOW));
    let _ = window.set_position(PhysicalPosition::new(x, y));
    schedule_dock_finalize(app);
}

/// The native move loop restores the window size it started with, so the ball
/// resize above may be undone until the drag ends. Re-apply it on mouse-up.
fn schedule_dock_finalize(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.dock_finalize_pending.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_millis(40));
            let state = app.state::<AppState>();
            if !state.is_compact() || !state.is_docked() {
                break;
            }
            if !is_primary_button_down() {
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || finalize_dock(&handle));
                break;
            }
        }
        app.state::<AppState>()
            .dock_finalize_pending
            .store(false, Ordering::SeqCst);
    });
}

fn finalize_dock(app: &AppHandle) {
    let state = app.state::<AppState>();
    if !state.is_compact() {
        return;
    }
    let Some(docked) = state.docked_bar() else {
        return;
    };
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(position), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let (x, y) = dock::ball_position(
        docked.monitor,
        docked.edge,
        window_rect(position, size),
        physical(dock::BALL_WINDOW, scale),
    );
    let _ = window.set_min_size(Some(LogicalSize::new(
        dock::BALL_WINDOW,
        dock::COMPACT_HEIGHT,
    )));
    let _ = window.set_size(LogicalSize::new(dock::BALL_WINDOW, dock::BALL_WINDOW));
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

pub(crate) fn undock_window(app: &AppHandle, clearance: f64) {
    let state = app.state::<AppState>();
    // Resolve everything fallible before clearing the dock: if a lookup fails
    // the ball must stay docked, otherwise the frontend keeps rendering a ball
    // that no longer accepts clicks.
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(scale), Ok(position), Ok(size)) = (
        window.scale_factor(),
        window.outer_position(),
        window.outer_size(),
    ) else {
        return;
    };
    let Some(docked) = state.take_dock() else {
        return;
    };
    state.set_dock_armed(false);
    let (x, y) = dock::undock_position(
        docked.monitor,
        window_rect(position, size),
        PixelRect::new(
            0,
            0,
            physical(docked.bar_width, scale),
            physical(docked.bar_height, scale),
        ),
        physical(clearance, scale),
    );
    place_bar(app, &window, docked, x, y);
}

/// A click restores the bar just inside the docked edge, vertically where the
/// ball was pressed. The window's live position is ignored because Windows can
/// apply a large transient move when the native drag loop ends.
pub(crate) fn restore_bar_from_click(app: &AppHandle) {
    let state = app.state::<AppState>();
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let Ok(scale) = window.scale_factor() else {
        return;
    };
    let live_y = window.outer_position().ok().map(|position| position.y);
    let origin_y = state
        .ball_origin_y
        .lock()
        .ok()
        .and_then(|guard| *guard)
        .or(live_y);
    let Some(docked) = state.take_dock() else {
        return;
    };
    state.set_dock_armed(false);
    let y = origin_y.unwrap_or(docked.monitor.top());
    let (x, y) = dock::click_restore_position(
        docked.monitor,
        docked.edge,
        PixelRect::new(
            0,
            0,
            physical(docked.bar_width, scale),
            physical(docked.bar_height, scale),
        ),
        physical(dock::CLICK_CLEARANCE, scale),
        y,
    );
    place_bar(app, &window, docked, x, y);
}

fn place_bar(app: &AppHandle, window: &WebviewWindow, bar: DockedBar, x: i32, y: i32) {
    // Keep the low min width until the bar is back, then restore it.
    let _ = window.set_min_size(Some(LogicalSize::new(
        dock::BALL_WINDOW,
        dock::COMPACT_HEIGHT,
    )));
    let _ = window.set_size(LogicalSize::new(bar.bar_width, bar.bar_height));
    let _ = window.set_position(PhysicalPosition::new(x, y));
    let _ = window.set_min_size(Some(LogicalSize::new(
        dock::COMPACT_MIN_WIDTH,
        dock::COMPACT_HEIGHT,
    )));
    let _ = app.emit("compact-undocked", ());
}

fn schedule_geometry_save(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.geometry_save_scheduled.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(400));
        persist_geometry_now(&app);
        app.state::<AppState>()
            .geometry_save_scheduled
            .store(false, Ordering::SeqCst);
    });
}

/// Reads the live window and stores its geometry. Height is only stored while
/// auto height is off; otherwise the next fit would overwrite the user's height.
///
/// Compact and docked windows are session-only: a fitted bar's position and
/// width must never describe the full panel on the next launch. Compact mode
/// flushes the panel geometry before it starts, so the saved values stay
/// consistent while the bar is alive.
pub(crate) fn persist_geometry_now(app: &AppHandle) {
    let state = app.state::<AppState>();
    if state.is_compact() || state.is_docked() {
        return;
    }
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let (Ok(position), Ok(size)) = (window.outer_position(), window.inner_size()) else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let width = size.width as f64 / scale;
    let height = size.height as f64 / scale;
    let auto_height = state.is_auto_height();
    if let Ok(conn) = state.conn.lock() {
        let _ = db::set_setting(&conn, "win_x", &position.x.to_string());
        let _ = db::set_setting(&conn, "win_y", &position.y.to_string());
        let _ = db::set_setting(&conn, "win_w", &format!("{width:.1}"));
        if !auto_height {
            let _ = db::set_setting(&conn, "win_h", &format!("{height:.1}"));
        }
    };
}
