use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: i64,
    pub title: String,
    pub task_date: String,
    pub scheduled_time: Option<String>,
    pub completed: bool,
    pub reminder_enabled: bool,
    pub notified: bool,
    pub snoozed_until: Option<i64>,
    pub sort_order: i64,
    pub created_at: i64,
    pub updated_at: i64,
    pub completed_at: Option<i64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTask {
    pub task_date: String,
    pub title: String,
    pub scheduled_time: Option<String>,
    pub reminder_enabled: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub theme: String,
    pub opacity: f64,
    pub auto_height: bool,
    pub autostart: bool,
}
