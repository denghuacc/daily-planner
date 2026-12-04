mod commands;
mod db;
mod model;
mod reminders;
mod state;

use state::AppState;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewWindow, Window, WindowEvent,
};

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
            commands::set_window_compact,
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
                WindowEvent::Moved(_) => schedule_geometry_save(app),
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
pub(crate) fn persist_geometry_now(app: &AppHandle) {
    let state = app.state::<AppState>();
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
    let compact = state.is_compact();
    if let Ok(conn) = state.conn.lock() {
        let _ = db::set_setting(&conn, "win_x", &position.x.to_string());
        let _ = db::set_setting(&conn, "win_y", &position.y.to_string());
        let _ = db::set_setting(&conn, "win_w", &format!("{width:.1}"));
        if !auto_height && !compact {
            let _ = db::set_setting(&conn, "win_h", &format!("{height:.1}"));
        }
    };
}
