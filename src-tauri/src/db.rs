use crate::model::Task;
use rusqlite::{params, Connection, OptionalExtension, Row};
use std::path::Path;
use std::time::Duration;

pub const TASK_COLUMNS: &str = "id, title, task_date, scheduled_time, completed, reminder_enabled, \
    notified, snoozed_until, sort_order, created_at, updated_at, completed_at";

pub fn open(path: &Path) -> Result<Connection, rusqlite::Error> {
    let conn = Connection::open(path)?;
    conn.busy_timeout(Duration::from_secs(3))?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA foreign_keys = ON;",
    )?;
    migrate(&conn)?;
    Ok(conn)
}

/// Schema changes are keyed by PRAGMA user_version so an existing database is
/// upgraded exactly once, in order, without a migration dependency.
fn migrate(conn: &Connection) -> Result<(), rusqlite::Error> {
    let version: i64 = conn.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if version < 1 {
        let tx = conn.unchecked_transaction()?;
        tx.execute_batch(
            "CREATE TABLE tasks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                task_date TEXT NOT NULL,
                scheduled_time TEXT,
                completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
                reminder_enabled INTEGER NOT NULL DEFAULT 0 CHECK (reminder_enabled IN (0, 1)),
                notified INTEGER NOT NULL DEFAULT 0 CHECK (notified IN (0, 1)),
                snoozed_until INTEGER,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                completed_at INTEGER
             );
             CREATE INDEX idx_tasks_date ON tasks(task_date, scheduled_time);
             CREATE INDEX idx_tasks_reminders ON tasks(completed, reminder_enabled, notified);
             CREATE TABLE settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
             );",
        )?;
        tx.pragma_update(None, "user_version", 1)?;
        tx.commit()?;
    }
    Ok(())
}

fn row_to_task(row: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        task_date: row.get(2)?,
        scheduled_time: row.get(3)?,
        completed: row.get::<_, i64>(4)? != 0,
        reminder_enabled: row.get::<_, i64>(5)? != 0,
        notified: row.get::<_, i64>(6)? != 0,
        snoozed_until: row.get(7)?,
        sort_order: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
        completed_at: row.get(11)?,
    })
}

pub fn get_task(conn: &Connection, id: i64) -> Result<Option<Task>, rusqlite::Error> {
    conn.query_row(
        &format!("SELECT {TASK_COLUMNS} FROM tasks WHERE id = ?1"),
        params![id],
        row_to_task,
    )
    .optional()
}

pub fn list_tasks(conn: &Connection, date: &str) -> Result<Vec<Task>, rusqlite::Error> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {TASK_COLUMNS} FROM tasks
         WHERE task_date = ?1
         ORDER BY scheduled_time IS NOT NULL, scheduled_time, sort_order, id"
    ))?;
    let rows = stmt.query_map(params![date], row_to_task)?;
    rows.collect()
}

/// Moves open tasks without a plan time onto `today`. An untimed task can never
/// remind the user that it still exists, so it stays on the current day until
/// it is completed. Completed tasks keep their date and drop out of view on the
/// next day.
pub fn carry_over_untimed_tasks(
    conn: &Connection,
    today: &str,
    now: i64,
) -> Result<usize, rusqlite::Error> {
    conn.execute(
        "UPDATE tasks SET task_date = ?1, updated_at = ?2
         WHERE task_date < ?1
           AND scheduled_time IS NULL
           AND completed = 0",
        params![today, now],
    )
}

pub fn insert_task(
    conn: &Connection,
    date: &str,
    title: &str,
    scheduled_time: &Option<String>,
    reminder_enabled: bool,
    now: i64,
) -> Result<Task, rusqlite::Error> {
    let sort_order: i64 = conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM tasks
         WHERE task_date = ?1 AND scheduled_time IS ?2",
        params![date, scheduled_time],
        |row| row.get(0),
    )?;
    let reminder_enabled = reminder_enabled && scheduled_time.is_some();
    conn.execute(
        "INSERT INTO tasks
            (title, task_date, scheduled_time, reminder_enabled, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
        params![title, date, scheduled_time, reminder_enabled, sort_order, now],
    )?;
    let id = conn.last_insert_rowid();
    get_task(conn, id)?.ok_or(rusqlite::Error::QueryReturnedNoRows)
}

pub fn update_task(
    conn: &Connection,
    id: i64,
    title: &str,
    scheduled_time: &Option<String>,
    reminder_enabled: bool,
    now: i64,
) -> Result<Option<Task>, rusqlite::Error> {
    let Some(old) = get_task(conn, id)? else {
        return Ok(None);
    };
    let reminder_enabled = reminder_enabled && scheduled_time.is_some();
    // A new time or a disabled reminder starts the reminder cycle over.
    let reset_reminder = old.scheduled_time != *scheduled_time || !reminder_enabled;
    conn.execute(
        "UPDATE tasks SET
            title = ?1,
            scheduled_time = ?2,
            reminder_enabled = ?3,
            updated_at = ?4,
            notified = CASE WHEN ?5 THEN 0 ELSE notified END,
            snoozed_until = CASE WHEN ?5 THEN NULL ELSE snoozed_until END
         WHERE id = ?6",
        params![title, scheduled_time, reminder_enabled, now, reset_reminder, id],
    )?;
    get_task(conn, id)
}

pub fn set_completed(
    conn: &Connection,
    id: i64,
    completed: bool,
    now: i64,
) -> Result<Option<Task>, rusqlite::Error> {
    if completed {
        // Completing cancels any pending reminder so a later uncheck does not
        // fire a stale notification.
        conn.execute(
            "UPDATE tasks SET completed = 1, completed_at = ?2, updated_at = ?2,
                notified = 1, snoozed_until = NULL
             WHERE id = ?1",
            params![id, now],
        )?;
    } else {
        conn.execute(
            "UPDATE tasks SET completed = 0, completed_at = NULL, updated_at = ?2 WHERE id = ?1",
            params![id, now],
        )?;
    }
    get_task(conn, id)
}

pub fn delete_task(conn: &Connection, id: i64) -> Result<bool, rusqlite::Error> {
    let changed = conn.execute("DELETE FROM tasks WHERE id = ?1", params![id])?;
    Ok(changed > 0)
}

pub fn task_time_bucket(
    conn: &Connection,
    id: i64,
    date: &str,
) -> Result<Option<Option<String>>, rusqlite::Error> {
    conn.query_row(
        "SELECT scheduled_time FROM tasks WHERE id = ?1 AND task_date = ?2",
        params![id, date],
        |row| row.get(0),
    )
    .optional()
}

/// Writes sort_order from the given display order. The caller checks that every
/// id is on the same date and in the same time bucket.
pub fn reorder_tasks(conn: &Connection, ids: &[i64]) -> Result<(), rusqlite::Error> {
    let tx = conn.unchecked_transaction()?;
    for (index, id) in ids.iter().enumerate() {
        tx.execute(
            "UPDATE tasks SET sort_order = ?1 WHERE id = ?2",
            params![index as i64, id],
        )?;
    }
    tx.commit()
}

pub fn snooze_reminder(
    conn: &Connection,
    id: i64,
    snoozed_until: i64,
    now: i64,
) -> Result<Option<Task>, rusqlite::Error> {
    conn.execute(
        "UPDATE tasks SET notified = 0, snoozed_until = ?2, updated_at = ?3, reminder_enabled = 1
         WHERE id = ?1",
        params![id, snoozed_until, now],
    )?;
    get_task(conn, id)
}

pub struct ReminderCandidate {
    pub id: i64,
    pub title: String,
    pub task_date: String,
    pub scheduled_time: String,
    pub snoozed_until: Option<i64>,
}

pub fn list_reminder_candidates(
    conn: &Connection,
) -> Result<Vec<ReminderCandidate>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT id, title, task_date, scheduled_time, snoozed_until FROM tasks
         WHERE completed = 0
           AND reminder_enabled = 1
           AND notified = 0
           AND scheduled_time IS NOT NULL
         ORDER BY task_date, scheduled_time, id",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(ReminderCandidate {
            id: row.get(0)?,
            title: row.get(1)?,
            task_date: row.get(2)?,
            scheduled_time: row.get(3)?,
            snoozed_until: row.get(4)?,
        })
    })?;
    rows.collect()
}

/// Marks reminders as sent before the notification is shown. A lost
/// notification is preferable to a duplicate one after a crash.
pub fn mark_reminders_handled(
    conn: &Connection,
    ids: &[i64],
    now: i64,
) -> Result<(), rusqlite::Error> {
    let tx = conn.unchecked_transaction()?;
    for id in ids {
        tx.execute(
            "UPDATE tasks SET notified = 1, snoozed_until = NULL, updated_at = ?1 WHERE id = ?2",
            params![now, id],
        )?;
    }
    tx.commit()
}

pub fn get_setting(conn: &Connection, key: &str, default: &str) -> String {
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        params![key],
        |row| row.get(0),
    )
    .optional()
    .ok()
    .flatten()
    .unwrap_or_else(|| default.to_string())
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<(), rusqlite::Error> {
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_conn() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        conn
    }

    #[test]
    fn migration_sets_user_version_and_creates_tables() {
        let conn = test_conn();
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 1);
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('tasks', 'settings')",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(count, 2);
    }

    #[test]
    fn migration_is_idempotent() {
        let conn = test_conn();
        migrate(&conn).unwrap();
        let version: i64 = conn
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .unwrap();
        assert_eq!(version, 1);
    }

    #[test]
    fn list_orders_untimed_tasks_first() {
        let conn = test_conn();
        insert_task(&conn, "2026-12-04", "无时间", &None, false, 1).unwrap();
        insert_task(&conn, "2026-12-04", "下午", &Some("14:00".into()), false, 2).unwrap();
        insert_task(&conn, "2026-12-04", "上午", &Some("09:30".into()), false, 3).unwrap();

        let tasks = list_tasks(&conn, "2026-12-04").unwrap();
        let titles: Vec<&str> = tasks.iter().map(|task| task.title.as_str()).collect();
        assert_eq!(titles, vec!["无时间", "上午", "下午"]);
    }

    #[test]
    fn untimed_tasks_carry_into_the_next_day_until_completed() {
        let conn = test_conn();
        let open = insert_task(&conn, "2026-12-03", "一直挂着", &None, false, 1).unwrap();
        let nine_am = Some("09:00".to_string());
        let timed = insert_task(&conn, "2026-12-03", "昨天的会", &nine_am, false, 1).unwrap();
        let done = insert_task(&conn, "2026-12-03", "已完成", &None, false, 1).unwrap();
        set_completed(&conn, done.id, true, 2).unwrap();

        assert_eq!(carry_over_untimed_tasks(&conn, "2026-12-04", 3).unwrap(), 1);
        // The next read has nothing left to move.
        assert_eq!(carry_over_untimed_tasks(&conn, "2026-12-04", 4).unwrap(), 0);

        let today = list_tasks(&conn, "2026-12-04").unwrap();
        assert_eq!(today.len(), 1);
        assert_eq!(today[0].id, open.id);

        let yesterday = list_tasks(&conn, "2026-12-03").unwrap();
        let remaining: Vec<i64> = yesterday.iter().map(|task| task.id).collect();
        assert!(remaining.contains(&timed.id));
        assert!(remaining.contains(&done.id));
    }

    #[test]
    fn carry_leaves_completed_and_future_tasks_alone() {
        let conn = test_conn();
        let done = insert_task(&conn, "2026-12-03", "完成", &None, false, 1).unwrap();
        set_completed(&conn, done.id, true, 2).unwrap();
        let future = insert_task(&conn, "2026-12-05", "以后", &None, false, 1).unwrap();

        assert_eq!(carry_over_untimed_tasks(&conn, "2026-12-04", 3).unwrap(), 0);
        assert_eq!(list_tasks(&conn, "2026-12-03").unwrap()[0].id, done.id);
        assert_eq!(list_tasks(&conn, "2026-12-05").unwrap()[0].id, future.id);
    }

    #[test]
    fn untimed_tasks_keep_append_order() {
        let conn = test_conn();
        let first = insert_task(&conn, "2026-12-04", "一", &None, false, 1).unwrap();
        let second = insert_task(&conn, "2026-12-04", "二", &None, false, 2).unwrap();

        let tasks = list_tasks(&conn, "2026-12-04").unwrap();
        assert_eq!(tasks[0].id, first.id);
        assert_eq!(tasks[1].id, second.id);
    }

    #[test]
    fn completion_marks_reminder_as_handled() {
        let conn = test_conn();
        let task = insert_task(
            &conn,
            "2026-12-04",
            "写周报",
            &Some("10:00".into()),
            true,
            1,
        )
        .unwrap();
        assert!(!task.notified);

        let done = set_completed(&conn, task.id, true, 2).unwrap().unwrap();
        assert!(done.completed);
        assert!(done.notified);
        assert!(done.completed_at.is_some());
    }

    #[test]
    fn changing_time_resets_reminder_state() {
        let conn = test_conn();
        let task = insert_task(
            &conn,
            "2026-12-04",
            "开会",
            &Some("10:00".into()),
            true,
            1,
        )
        .unwrap();
        mark_reminders_handled(&conn, &[task.id], 2).unwrap();

        let updated = update_task(
            &conn,
            task.id,
            "开会",
            &Some("11:00".into()),
            true,
            3,
        )
        .unwrap()
        .unwrap();
        assert!(!updated.notified);
        assert_eq!(updated.scheduled_time.as_deref(), Some("11:00"));
    }

    #[test]
    fn clearing_time_disables_reminder() {
        let conn = test_conn();
        let task = insert_task(
            &conn,
            "2026-12-04",
            "开会",
            &Some("10:00".into()),
            true,
            1,
        )
        .unwrap();
        let updated = update_task(&conn, task.id, "开会", &None, true, 2)
            .unwrap()
            .unwrap();
        assert!(!updated.reminder_enabled);
        assert!(updated.scheduled_time.is_none());
    }

    #[test]
    fn settings_upsert_round_trips() {
        let conn = test_conn();
        assert_eq!(get_setting(&conn, "theme", "light"), "light");
        set_setting(&conn, "theme", "dark").unwrap();
        set_setting(&conn, "theme", "light").unwrap();
        assert_eq!(get_setting(&conn, "theme", "dark"), "light");
    }

    #[test]
    fn reminder_candidates_skip_completed_and_disabled() {
        let conn = test_conn();
        insert_task(&conn, "2026-12-04", "提醒", &Some("09:00".into()), true, 1).unwrap();
        insert_task(&conn, "2026-12-04", "不提醒", &Some("09:00".into()), false, 2).unwrap();
        let completed =
            insert_task(&conn, "2026-12-04", "已完成", &Some("09:00".into()), true, 3).unwrap();
        set_completed(&conn, completed.id, true, 4).unwrap();

        let candidates = list_reminder_candidates(&conn).unwrap();
        assert_eq!(candidates.len(), 1);
        assert_eq!(candidates[0].title, "提醒");
    }
}
