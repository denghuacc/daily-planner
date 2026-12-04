use rusqlite::Connection;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Instant;

/// A height that the window itself requested, used to tell a user resize apart
/// from an auto-height fit.
pub struct ExpectedHeight {
    pub logical: f64,
    pub at: Instant,
}

pub struct AppState {
    /// The single owner of the SQLite connection. All reads and writes go
    /// through this mutex so the scheduler and commands never race.
    pub conn: Mutex<Connection>,
    pub auto_height: AtomicBool,
    pub expected_height: Mutex<Option<ExpectedHeight>>,
    pub quitting: AtomicBool,
    /// Coalesces bursts of move/resize events into one geometry write.
    pub geometry_save_scheduled: AtomicBool,
}

impl AppState {
    pub fn is_auto_height(&self) -> bool {
        self.auto_height.load(Ordering::SeqCst)
    }

    pub fn set_auto_height(&self, value: bool) {
        self.auto_height.store(value, Ordering::SeqCst);
    }
}
