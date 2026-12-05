use crate::dock::{DockEdge, DockedBar};
use rusqlite::Connection;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// A height that the window itself requested, used to tell a user resize apart
/// from an auto-height fit.
pub struct ExpectedHeight {
    pub logical: f64,
    pub at: Instant,
}

/// A position the compact width fit applied itself. Docking is skipped for
/// this move: shrinking the bar around its near screen edge must not count as
/// the user dragging it against that edge. Coordinates are compared with a
/// small tolerance because the delivered move can differ by a pixel after
/// DPI or monitor adjustments.
pub struct ExpectedMove {
    pub x: i32,
    pub y: i32,
    pub at: Instant,
}

/// How long a width-fit move stays eligible for suppression, and how far the
/// delivered coordinates may drift from the requested target.
const EXPECTED_MOVE_TTL: Duration = Duration::from_millis(2000);
const EXPECTED_MOVE_TOLERANCE: i32 = 2;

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
    /// Panel width to restore when leaving compact mode. The compact bar fits
    /// its task text, so expanding must put the user's width back.
    pub restore_width: Mutex<Option<f64>>,
    /// Width-fit moves that may still be in flight. A short list keeps two
    /// rapid fits from overwriting each other before their events arrive.
    pub expected_moves: Mutex<Vec<ExpectedMove>>,
    /// The edge the compact bar is currently docked to, if any. Session only.
    pub dock: Mutex<Option<DockedBar>>,
    /// Set when the pointer goes down on the ball. Only an armed pull may
    /// undock, so the original bar drag's final position adjustment is ignored.
    pub dock_armed: AtomicBool,
    /// A pull-out crossed the threshold; restore the bar on mouse-up. Resizing
    /// while the OS drag loop is active is ignored, so this cannot be immediate.
    pub undock_pending: AtomicBool,
    /// The dock resize is retried on mouse-up; Windows restores the drag-start
    /// window size during the native move loop.
    pub dock_finalize_pending: AtomicBool,
    /// A ball press is being watched for a click: press and release with
    /// almost no movement expands the ball back into the compact bar.
    pub ball_click_pending: AtomicBool,
    /// The ball window's top at the last press. A click restores the bar at
    /// this height without trusting the transient position Windows may apply
    /// while the native drag loop ends.
    pub ball_origin_y: Mutex<Option<i32>>,
    /// The screen cursor position at the last press. Pull-out is measured on
    /// the cursor, not the window: Windows can move the window on mouse-up
    /// even when the pointer never moved.
    pub ball_origin_cursor: Mutex<Option<(i32, i32)>>,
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

    pub fn is_docked(&self) -> bool {
        self.dock
            .lock()
            .map(|guard| guard.is_some())
            .unwrap_or(false)
    }

    pub fn dock_edge(&self) -> Option<DockEdge> {
        self.docked_bar().map(|bar| bar.edge)
    }

    /// A copy of the dock record. The ball window straddles the screen edge,
    /// so callers must use the recorded monitor instead of `current_monitor`.
    pub fn docked_bar(&self) -> Option<DockedBar> {
        self.dock.lock().ok().and_then(|guard| *guard)
    }

    pub fn take_dock(&self) -> Option<DockedBar> {
        self.dock.lock().ok().and_then(|mut guard| guard.take())
    }

    pub fn is_dock_armed(&self) -> bool {
        self.dock_armed.load(Ordering::SeqCst)
    }

    pub fn set_dock_armed(&self, value: bool) {
        self.dock_armed.store(value, Ordering::SeqCst);
    }

    pub fn record_expected_move(&self, x: i32, y: i32) {
        if let Ok(mut moves) = self.expected_moves.lock() {
            moves.retain(|move_| move_.at.elapsed() < EXPECTED_MOVE_TTL);
            moves.push(ExpectedMove {
                x,
                y,
                at: Instant::now(),
            });
        }
    }

    /// True when this move is one the width fit just applied. A stale record
    /// is ignored, so a later user drag to the same point still docks.
    pub fn take_expected_move(&self, x: i32, y: i32) -> bool {
        let Ok(mut moves) = self.expected_moves.lock() else {
            return false;
        };
        moves.retain(|move_| move_.at.elapsed() < EXPECTED_MOVE_TTL);
        let index = moves.iter().position(|move_| {
            (move_.x - x).abs() <= EXPECTED_MOVE_TOLERANCE
                && (move_.y - y).abs() <= EXPECTED_MOVE_TOLERANCE
        });
        match index {
            Some(index) => {
                moves.remove(index);
                true
            }
            None => false,
        }
    }
}
