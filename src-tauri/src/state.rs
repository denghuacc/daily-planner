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
    /// Compact (one-row ticker) mode. Session only, never written to settings.
    pub compact: AtomicBool,
    /// Window height to restore when leaving compact mode.
    pub restore_height: Mutex<Option<f64>>,
}

impl AppState {
    pub fn is_auto_height(&self) -> bool {
        self.auto_height.load(Ordering::SeqCst)
    }

    pub fn set_auto_height(&self, value: bool) {
        self.auto_height.store(value, Ordering::SeqCst);
    }

    pub fn is_compact(&self) -> bool {
        self.compact.load(Ordering::SeqCst)
    }

    pub fn set_compact(&self, value: bool) {
        self.compact.store(value, Ordering::SeqCst);
    }
}
