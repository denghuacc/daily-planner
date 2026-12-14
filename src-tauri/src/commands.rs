use crate::db;
use crate::dock::{COMPACT_HEIGHT, COMPACT_MIN_WIDTH, DOCK_CLEARANCE, MIN_WIDTH};
use crate::model::{NewTask, Settings, Task};
use crate::reminders::{local_date_key, now_ms};
use crate::state::{AppState, ExpectedHeight};
use chrono::{NaiveDate, NaiveTime};
use serde::Serialize;
use std::time::Instant;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_autostart::ManagerExt as AutostartExt;

const NORMAL_MIN_HEIGHT: f64 = 180.0;

fn db_err(err: impl std::fmt::Display) -> String {
    format!("数据库错误: {err}")
}

fn lock_err<T>(_: T) -> String {
    "内部状态锁不可用".to_string()
}

fn record_expected_height(state: &AppState, logical: f64) -> Result<(), String> {
    let mut expected = state.expected_height.lock().map_err(lock_err)?;
    *expected = Some(ExpectedHeight {
        logical,
        at: Instant::now(),
    });
    Ok(())
}

fn validate_date(value: &str) -> Result<String, String> {
    let trimmed = value.trim();
    NaiveDate::parse_from_str(trimmed, "%Y-%m-%d")
        .map_err(|_| "日期格式应为 YYYY-MM-DD".to_string())?;
    Ok(trimmed.to_string())
}

fn validate_time(value: &str) -> Result<String, String> {
    let trimmed = value.trim();
    let parsed = NaiveTime::parse_from_str(trimmed, "%H:%M")
        .map_err(|_| "时间格式应为 HH:MM".to_string())?;
    Ok(parsed.format("%H:%M").to_string())
}

fn validate_title(value: &str) -> Result<String, String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err("任务名称不能为空".to_string());
    }
    if trimmed.chars().count() > 200 {
        return Err("任务名称不能超过 200 个字符".to_string());
    }
    Ok(trimmed.to_string())
}

fn normalize_time(value: Option<String>) -> Result<Option<String>, String> {
    match value {
        Some(raw) if !raw.trim().is_empty() => Ok(Some(validate_time(&raw)?)),
        _ => Ok(None),
    }
}

fn read_settings(app: &AppHandle, state: &AppState) -> Result<Settings, String> {
    let (theme, opacity, auto_height) = {
        let conn = state.conn.lock().map_err(lock_err)?;
        (
            db::get_setting(&conn, "theme", "light"),
            db::get_setting(&conn, "opacity", "0.92")
                .parse::<f64>()
                .unwrap_or(0.92),
            db::get_setting(&conn, "auto_height", "1") != "0",
        )
    };
    let autostart = app.autolaunch().is_enabled().unwrap_or(false);
    Ok(Settings {
        theme,
        opacity,
        auto_height,
        autostart,
    })
}

#[tauri::command]
pub fn list_tasks(state: State<'_, AppState>, date: String) -> Result<Vec<Task>, String> {
    let date = validate_date(&date)?;
    let now = now_ms();
    let conn = state.conn.lock().map_err(lock_err)?;
    // Opening the current day first carries open untimed tasks onto it. The
    // panel and the mini bar both read through here, so neither can show a day
    // that lost its backlog while the app was closed.
    if local_date_key(now).as_deref() == Some(date.as_str()) {
        db::carry_over_untimed_tasks(&conn, &date, now).map_err(db_err)?;
    }
    db::list_tasks(&conn, &date).map_err(db_err)
}

#[tauri::command]
pub fn create_task(state: State<'_, AppState>, input: NewTask) -> Result<Task, String> {
    let date = validate_date(&input.task_date)?;
    let title = validate_title(&input.title)?;
    let time = normalize_time(input.scheduled_time)?;
    let conn = state.conn.lock().map_err(lock_err)?;
    db::insert_task(
        &conn,
        &date,
        &title,
        &time,
        input.reminder_enabled,
        now_ms(),
    )
    .map_err(db_err)
}

#[tauri::command]
pub fn update_task(
    state: State<'_, AppState>,
    id: i64,
    title: String,
    scheduled_time: Option<String>,
    reminder_enabled: bool,
) -> Result<Task, String> {
    let title = validate_title(&title)?;
    let time = normalize_time(scheduled_time)?;
    let conn = state.conn.lock().map_err(lock_err)?;
    db::update_task(&conn, id, &title, &time, reminder_enabled, now_ms())
        .map_err(db_err)?
        .ok_or_else(|| "任务不存在".to_string())
}

#[tauri::command]
pub fn toggle_task(state: State<'_, AppState>, id: i64, completed: bool) -> Result<Task, String> {
    let conn = state.conn.lock().map_err(lock_err)?;
    db::set_completed(&conn, id, completed, now_ms())
        .map_err(db_err)?
        .ok_or_else(|| "任务不存在".to_string())
}

#[tauri::command]
pub fn delete_task(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    let conn = state.conn.lock().map_err(lock_err)?;
    let removed = db::delete_task(&conn, id).map_err(db_err)?;
    if removed {
        Ok(())
    } else {
        Err("任务不存在".to_string())
    }
}

#[tauri::command]
pub fn reorder_tasks(
    state: State<'_, AppState>,
    date: String,
    ids: Vec<i64>,
) -> Result<(), String> {
    let date = validate_date(&date)?;
    let conn = state.conn.lock().map_err(lock_err)?;

    let mut bucket: Option<Option<String>> = None;
    for id in &ids {
        let time = db::task_time_bucket(&conn, *id, &date)
            .map_err(db_err)?
            .ok_or_else(|| format!("任务 {id} 不存在或不属于所选日期"))?;
        match &bucket {
            None => bucket = Some(time),
            Some(first) if first != &time => {
                return Err("只能在相同计划时间的任务之间调整顺序".to_string());
            }
            _ => {}
        }
    }
    db::reorder_tasks(&conn, &ids).map_err(db_err)
}

#[tauri::command]
pub fn snooze_reminder(
    state: State<'_, AppState>,
    id: i64,
    minutes: u32,
) -> Result<Task, String> {
    if !(1..=120).contains(&minutes) {
        return Err("延后时间需在 1 到 120 分钟之间".to_string());
    }
    let conn = state.conn.lock().map_err(lock_err)?;
    let task = db::get_task(&conn, id)
        .map_err(db_err)?
        .ok_or_else(|| "任务不存在".to_string())?;
    if task.completed {
        return Err("已完成的任务不能延后提醒".to_string());
    }
    if task.scheduled_time.is_none() {
        return Err("没有计划时间的任务不能提醒".to_string());
    }
    let now = now_ms();
    let until = now + i64::from(minutes) * 60_000;
    db::snooze_reminder(&conn, id, until, now)
        .map_err(db_err)?
        .ok_or_else(|| "任务不存在".to_string())
}

#[tauri::command]
pub fn get_settings(app: AppHandle, state: State<'_, AppState>) -> Result<Settings, String> {
    read_settings(&app, &state)
}

#[tauri::command]
pub fn set_theme(
    app: AppHandle,
    state: State<'_, AppState>,
    theme: String,
) -> Result<Settings, String> {
    if theme != "light" && theme != "dark" {
        return Err("主题只能是 light 或 dark".to_string());
    }
    {
        let conn = state.conn.lock().map_err(lock_err)?;
        db::set_setting(&conn, "theme", &theme).map_err(db_err)?;
    }
    read_settings(&app, &state)
}

#[tauri::command]
pub fn set_opacity(
    app: AppHandle,
    state: State<'_, AppState>,
    opacity: f64,
) -> Result<Settings, String> {
    if !opacity.is_finite() || !(0.4..=1.0).contains(&opacity) {
        return Err("透明度需在 40% 到 100% 之间".to_string());
    }
    {
        let conn = state.conn.lock().map_err(lock_err)?;
        db::set_setting(&conn, "opacity", &format!("{opacity:.3}")).map_err(db_err)?;
    }
    read_settings(&app, &state)
}

#[tauri::command]
pub fn set_auto_height(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<Settings, String> {
    state.set_auto_height(enabled);
    {
        let conn = state.conn.lock().map_err(lock_err)?;
        db::set_setting(&conn, "auto_height", if enabled { "1" } else { "0" })
            .map_err(db_err)?;
    }
    let _ = app.emit("settings-changed", ());
    read_settings(&app, &state)
}

#[tauri::command]
pub fn set_autostart(
    app: AppHandle,
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<Settings, String> {
    let result = if enabled {
        app.autolaunch().enable()
    } else {
        app.autolaunch().disable()
    };
    result.map_err(|err| format!("设置开机启动失败: {err}"))?;
    read_settings(&app, &state)
}

#[tauri::command]
pub fn set_window_height(
    app: AppHandle,
    state: State<'_, AppState>,
    height: f64,
) -> Result<(), String> {
    if !height.is_finite() {
        return Err("窗口高度无效".to_string());
    }
    let height = height.clamp(160.0, 1000.0);
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "主窗口不存在".to_string())?;
    let scale = window.scale_factor().map_err(|err| err.to_string())?;
    let size = window.inner_size().map_err(|err| err.to_string())?;
    let width = size.width as f64 / scale;

    record_expected_height(&state, height)?;
    window
        .set_size(tauri::LogicalSize::new(width, height))
        .map_err(|err| err.to_string())
}

/// Fits the compact bar to its measured content width. The frontend measures
/// the widest task; this clamps to the compact range so a long title cannot
/// outgrow the panel width captured when compact mode started.
#[tauri::command]
pub fn set_window_width(
    app: AppHandle,
    state: State<'_, AppState>,
    width: f64,
) -> Result<(), String> {
    if !width.is_finite() {
        return Err("窗口宽度无效".to_string());
    }
    // A queued fit can arrive after the user expanded or docked. Both own the
    // window size then; resizing here would break the panel or the ball.
    if !state.is_compact() || state.is_docked() {
        return Ok(());
    }
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };
    let scale = window.scale_factor().map_err(|err| err.to_string())?;
    let size = window.inner_size().map_err(|err| err.to_string())?;
    let panel_width = state
        .restore_width
        .lock()
        .map_err(lock_err)?
        .unwrap_or(size.width as f64 / scale);
    let width = crate::dock::compact_width(width, panel_width);
    let width_px = crate::physical(width, scale);
    if width_px == size.width as i32 {
        return Ok(());
    }

    // Shrink or grow around the screen edge the bar is closer to, so a
    // right-aligned bar does not appear to drift away from the edge.
    let anchor = match (window.outer_position(), window.current_monitor()) {
        (Ok(position), Ok(Some(monitor))) => {
            let x = crate::dock::anchored_x(
                crate::monitor_rect(&monitor),
                position.x,
                size.width as i32,
                width_px,
            );
            (x != position.x).then_some((x, position.y))
        }
        _ => None,
    };

    window
        .set_size(tauri::LogicalSize::new(width, COMPACT_HEIGHT))
        .map_err(|err| err.to_string())?;
    if let Some((x, y)) = anchor {
        // Mark the move before applying it: the event may be dispatched
        // before this command returns.
        state.record_expected_move(x, y);
        window
            .set_position(tauri::PhysicalPosition::new(x, y))
            .map_err(|err| err.to_string())?;
    }
    Ok(())
}

/// Shrinks the window to a single ticker row, or restores the previous height.
/// Both resizes are programmatic, so they are recorded as expected heights to
/// keep `handle_resize` from treating them as a manual resize.
#[tauri::command]
pub fn set_window_compact(
    app: AppHandle,
    state: State<'_, AppState>,
    compact: bool,
) -> Result<(), String> {
    // Leaving compact must always end a dock. A missed `compact-docked` event
    // can leave `dock` set while the frontend already believes it is expanded;
    // the early return would then keep a 48px window pinned to the edge.
    let stale_dock = !compact && !state.is_compact() && state.is_docked();
    if state.is_compact() == compact && !stale_dock {
        return Ok(());
    }
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "主窗口不存在".to_string())?;
    if !compact && state.is_docked() {
        // Restore the bar-sized window and emit `compact-undocked` before the
        // panel sizing below, which needs the real bar width.
        crate::undock_window(&app, DOCK_CLEARANCE);
    }
    let scale = window.scale_factor().map_err(|err| err.to_string())?;
    let size = window.inner_size().map_err(|err| err.to_string())?;
    let width = size.width as f64 / scale;
    let current_height = size.height as f64 / scale;

    if compact {
        // Flush the panel geometry first. The 400ms save may still be pending,
        // and compact mode no longer persists geometry, so without this a
        // width the user just changed would be lost on the next launch.
        crate::persist_geometry_now(&app);
        {
            let mut restore = state.restore_height.lock().map_err(lock_err)?;
            *restore = Some(current_height);
        }
        {
            let mut restore = state.restore_width.lock().map_err(lock_err)?;
            *restore = Some(width);
        }
        state.set_compact(true);
        record_expected_height(&state, COMPACT_HEIGHT)?;
        // Lower the minimum first: the bar fits its task text and may be
        // narrower than the full panel's minimum.
        window
            .set_min_size(Some(tauri::LogicalSize::new(
                COMPACT_MIN_WIDTH,
                COMPACT_HEIGHT,
            )))
            .map_err(|err| err.to_string())?;
        window.set_resizable(false).map_err(|err| err.to_string())?;
        window
            .set_size(tauri::LogicalSize::new(width, COMPACT_HEIGHT))
            .map_err(|err| err.to_string())
    } else {
        let height = {
            let mut restore = state.restore_height.lock().map_err(lock_err)?;
            restore
                .take()
                .unwrap_or(current_height)
                .max(NORMAL_MIN_HEIGHT)
        };
        let width = {
            let mut restore = state.restore_width.lock().map_err(lock_err)?;
            restore.take().unwrap_or(width).max(MIN_WIDTH)
        };
        state.set_compact(false);
        record_expected_height(&state, height)?;
        window.set_resizable(true).map_err(|err| err.to_string())?;
        // The compact bar may have been narrower and pinned to the right
        // screen edge. Move before growing so restoring the panel width does
        // not push it past that edge.
        if let (Ok(position), Ok(Some(monitor))) =
            (window.outer_position(), window.current_monitor())
        {
            let x = crate::dock::anchored_x(
                crate::monitor_rect(&monitor),
                position.x,
                size.width as i32,
                crate::physical(width, scale),
            );
            if x != position.x {
                window
                    .set_position(tauri::PhysicalPosition::new(x, position.y))
                    .map_err(|err| err.to_string())?;
            }
        }
        // Grow first: raising the minimum while the window is still 46px tall
        // would clamp it to 180px and emit an unexpected resize.
        window
            .set_size(tauri::LogicalSize::new(width, height))
            .map_err(|err| err.to_string())?;
        window
            .set_min_size(Some(tauri::LogicalSize::new(MIN_WIDTH, NORMAL_MIN_HEIGHT)))
            .map_err(|err| err.to_string())?;
        Ok(())
    }
}

/// Window mode as the frontend needs it after a webview reload. Compact mode
/// and docking live in Rust, so a reloaded view would otherwise start from the
/// expanded panel while the window is still a 48px ball.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowState {
    pub compact: bool,
    pub dock_edge: Option<&'static str>,
}

#[tauri::command]
pub fn get_window_state(state: State<'_, AppState>) -> WindowState {
    WindowState {
        compact: state.is_compact(),
        dock_edge: state.dock_edge().map(|edge| edge.as_str()),
    }
}

/// Handles a press on the docked ball: arms a pull-out and watches for a click.
/// Without the arming, the original compact drag's final position adjustment
/// would look like a pull-out.
#[tauri::command]
pub fn begin_ball_pull(app: AppHandle, state: State<'_, AppState>) {
    crate::arm_ball_pull(&app, state.inner());
}

/// Restores the compact bar from the docked ball. Keyboard activation has no
/// mouse press for the Win32 watcher to observe, so it calls this directly.
#[tauri::command]
pub fn restore_docked_bar(app: AppHandle) {
    crate::restore_bar_from_click(&app);
}

#[tauri::command]
pub fn hide_to_tray(app: AppHandle) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "主窗口不存在".to_string())?;
    window.hide().map_err(|err| err.to_string())
}

#[tauri::command]
pub fn quit_app(app: AppHandle, state: State<'_, AppState>) {
    crate::persist_geometry_now(&app);
    state.quitting.store(true, std::sync::atomic::Ordering::SeqCst);
    app.exit(0);
}
