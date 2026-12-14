use crate::db;
use crate::state::AppState;
use chrono::{Local, NaiveDate, NaiveTime, TimeZone};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

/// Polling drives recovery from sleep and restarts. Every tick asks the
/// database what is due, so no notification is lost if a timer or the webview
/// was suspended.
const TICK: Duration = Duration::from_secs(10);
/// Reminders missed by more than this are marked handled silently. This keeps a
/// restart from firing a burst of stale toasts, while still catching up on a
/// short sleep.
const GRACE_MS: i64 = 60 * 60 * 1000;
const MAX_INDIVIDUAL: usize = 3;

#[derive(Debug, Clone)]
pub struct DueReminder {
    pub id: i64,
    pub title: String,
    pub scheduled_time: String,
    pub effective_due: i64,
}

pub fn spawn(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(TICK);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            interval.tick().await;
            if let Err(err) = run_once(&app) {
                eprintln!("[reminders] {err}");
            }
        }
    });
}

fn run_once(app: &AppHandle) -> Result<(), String> {
    let state = app.state::<AppState>();
    let now = now_ms();

    let due = {
        let conn = state
            .conn
            .lock()
            .map_err(|_| "数据库锁不可用".to_string())?;
        let candidates = db::list_reminder_candidates(&conn).map_err(|err| err.to_string())?;
        let due = select_due(&candidates, now);
        if due.is_empty() {
            return Ok(());
        }
        let ids: Vec<i64> = due.iter().map(|item| item.id).collect();
        db::mark_reminders_handled(&conn, &ids, now).map_err(|err| err.to_string())?;
        due
    };

    let _ = app.emit("tasks-changed", ());

    let notifications = plan_notifications(&due, now);
    if notifications.is_empty() {
        return Ok(());
    }

    let handle = app.clone();
    app.run_on_main_thread(move || {
        for (title, body) in notifications {
            eprintln!("[reminders] 发送通知: {title} | {body}");
            if let Err(err) = handle
                .notification()
                .builder()
                .title(&title)
                .body(&body)
                .show()
            {
                eprintln!("[reminders] 通知发送失败: {err}");
            }
        }
    })
    .map_err(|err| err.to_string())
}

/// Keeps only reminders whose effective due time has passed.
pub fn select_due(candidates: &[db::ReminderCandidate], now: i64) -> Vec<DueReminder> {
    let mut due = Vec::new();
    for candidate in candidates {
        let Some(base_due) = due_at_ms(&candidate.task_date, &candidate.scheduled_time) else {
            continue;
        };
        let effective_due = candidate.snoozed_until.unwrap_or(base_due);
        if effective_due > now {
            continue;
        }
        due.push(DueReminder {
            id: candidate.id,
            title: candidate.title.clone(),
            scheduled_time: candidate.scheduled_time.clone(),
            effective_due,
        });
    }
    due.sort_by_key(|item| item.effective_due);
    due
}

/// Decides what to show. Recent misses are delivered individually; older misses
/// are silent; a batch of recent misses collapses into one summary so the user
/// is not flooded.
pub fn plan_notifications(due: &[DueReminder], now: i64) -> Vec<(String, String)> {
    let fresh: Vec<&DueReminder> = due
        .iter()
        .filter(|item| item.effective_due >= now - GRACE_MS)
        .collect();

    if fresh.is_empty() {
        return Vec::new();
    }
    if fresh.len() <= MAX_INDIVIDUAL {
        return fresh
            .iter()
            .map(|item| {
                (
                    item.title.clone(),
                    format!("计划时间 {}", item.scheduled_time),
                )
            })
            .collect();
    }
    vec![(
        "daily-planner".to_string(),
        format!("{} 项任务已到计划时间", fresh.len()),
    )]
}

pub fn due_at_ms(task_date: &str, scheduled_time: &str) -> Option<i64> {
    let date = NaiveDate::parse_from_str(task_date, "%Y-%m-%d").ok()?;
    let time = NaiveTime::parse_from_str(scheduled_time, "%H:%M").ok()?;
    Local
        .from_local_datetime(&date.and_time(time))
        .earliest()
        .map(|value| value.timestamp_millis())
}

pub fn now_ms() -> i64 {
    Local::now().timestamp_millis()
}

/// Local calendar date for a timestamp, in the same `YYYY-MM-DD` form as the
/// frontend's date keys.
pub fn local_date_key(now: i64) -> Option<String> {
    Local
        .timestamp_millis_opt(now)
        .earliest()
        .map(|value| value.format("%Y-%m-%d").to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn candidate(
        id: i64,
        date: &str,
        time: &str,
        snoozed_until: Option<i64>,
    ) -> db::ReminderCandidate {
        db::ReminderCandidate {
            id,
            title: format!("任务 {id}"),
            task_date: date.to_string(),
            scheduled_time: time.to_string(),
            snoozed_until,
        }
    }

    fn at(hour: u32, minute: u32) -> i64 {
        let naive = NaiveDate::parse_from_str("2026-12-04", "%Y-%m-%d")
            .unwrap()
            .and_hms_opt(hour, minute, 0)
            .unwrap();
        Local
            .from_local_datetime(&naive)
            .earliest()
            .unwrap()
            .timestamp_millis()
    }

    #[test]
    fn future_tasks_are_not_due() {
        let now = at(10, 0);
        let candidates = vec![candidate(1, "2026-12-04", "11:00", None)];
        assert!(select_due(&candidates, now).is_empty());
    }

    #[test]
    fn snooze_overrides_scheduled_time() {
        let now = at(10, 0);
        let candidates = vec![candidate(1, "2026-12-04", "09:00", Some(now + 5 * 60_000))];
        assert!(select_due(&candidates, now).is_empty());

        let later = now + 6 * 60_000;
        assert_eq!(select_due(&candidates, later).len(), 1);
    }

    #[test]
    fn recent_miss_is_delivered() {
        let now = at(10, 0);
        let due = vec![DueReminder {
            id: 1,
            title: "开会".into(),
            scheduled_time: "09:55".into(),
            effective_due: now - 5 * 60_000,
        }];
        let plan = plan_notifications(&due, now);
        assert_eq!(plan.len(), 1);
        assert_eq!(plan[0].0, "开会");
        assert!(plan[0].1.contains("09:55"));
    }

    #[test]
    fn stale_miss_is_silent() {
        let now = at(10, 0);
        let due = vec![DueReminder {
            id: 1,
            title: "开会".into(),
            scheduled_time: "08:00".into(),
            effective_due: now - 2 * 60 * 60_000,
        }];
        assert!(plan_notifications(&due, now).is_empty());
    }

    #[test]
    fn many_fresh_misses_collapse_to_one_summary() {
        let now = at(10, 0);
        let due: Vec<DueReminder> = (0..5)
            .map(|index| DueReminder {
                id: index,
                title: format!("任务 {index}"),
                scheduled_time: "09:50".into(),
                effective_due: now - 60_000,
            })
            .collect();
        let plan = plan_notifications(&due, now);
        assert_eq!(plan.len(), 1);
        assert!(plan[0].1.contains('5'));
    }

    #[test]
    fn due_at_uses_local_wall_clock() {
        let due = due_at_ms("2026-12-04", "09:30").unwrap();
        let local = Local.timestamp_millis_opt(due).unwrap();
        assert_eq!(local.format("%H:%M").to_string(), "09:30");
    }
}
