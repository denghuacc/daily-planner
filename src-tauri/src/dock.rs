//! Pure geometry for docking the compact bar to a screen edge.
//!
//! Window geometry and the dock state live in Rust; the frontend only renders
//! the ball or the bar. Keeping this math pure lets it be tested without a
//! live window.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum DockEdge {
    Left,
    Right,
}

impl DockEdge {
    pub fn as_str(self) -> &'static str {
        match self {
            DockEdge::Left => "left",
            DockEdge::Right => "right",
        }
    }
}

/// The compact bar's logical size and monitor when it was docked, used to
/// restore it. The ball window straddles the screen edge, so asking the window
/// for its current monitor can return the neighbouring monitor; every later
/// dock calculation uses the monitor recorded here instead.
#[derive(Clone, Copy, Debug)]
pub struct DockedBar {
    pub edge: DockEdge,
    pub bar_width: f64,
    pub bar_height: f64,
    pub monitor: PixelRect,
}

/// A physical-pixel rectangle. Monitor and window coordinates share the same
/// virtual-screen space, so this is enough for all dock math.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PixelRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

impl PixelRect {
    pub const fn new(x: i32, y: i32, width: i32, height: i32) -> Self {
        Self {
            x,
            y,
            width,
            height,
        }
    }

    pub const fn left(self) -> i32 {
        self.x
    }

    pub const fn right(self) -> i32 {
        self.x + self.width
    }

    pub const fn top(self) -> i32 {
        self.y
    }

    pub const fn bottom(self) -> i32 {
        self.y + self.height
    }
}

/// Logical side of the square window that holds the edge ball.
pub const BALL_WINDOW: f64 = 48.0;
/// How close the bar must be to an edge to count as docked. Kept below
/// `CLICK_CLEARANCE` so the bar a click restores does not re-dock on the
/// move event that placed it.
pub const DOCK_MARGIN: f64 = 8.0;
/// Extra travel past half the ball before a drag counts as pulling out.
pub const UNDOCK_MARGIN: f64 = 8.0;
/// Space kept between the restored bar and the screen edges.
pub const DOCK_CLEARANCE: f64 = 24.0;
/// Gap between the docked edge and the bar restored by clicking the ball.
pub const CLICK_CLEARANCE: f64 = 10.0;
/// One task row, plus the app padding and panel border.
pub const COMPACT_HEIGHT: f64 = 46.0;
/// The narrowest the compact bar may be once it fits its task text. The value
/// covers the empty-day message plus the drag grip and expand icon.
pub const COMPACT_MIN_WIDTH: f64 = 176.0;
/// The narrowest the full panel may be. The compact bar may go below this
/// while it fits a short task.
pub const MIN_WIDTH: f64 = 280.0;

/// Picks the screen edge the window's left or right side is sitting on. A gap
/// at or past the edge counts: users often push the bar until it is partly
/// offscreen. When both sides qualify, the smaller gap wins and a tie prefers
/// the left edge.
pub fn edge_for_bar(monitor: PixelRect, window: PixelRect, margin: i32) -> Option<DockEdge> {
    let left_gap = window.left() - monitor.left();
    let right_gap = monitor.right() - window.right();
    let on_left = left_gap <= margin;
    let on_right = right_gap <= margin;
    match (on_left, on_right) {
        (true, true) => Some(if right_gap < left_gap {
            DockEdge::Right
        } else {
            DockEdge::Left
        }),
        (true, false) => Some(DockEdge::Left),
        (false, true) => Some(DockEdge::Right),
        (false, false) => None,
    }
}

/// Clamps a content-fit width to the compact bar's allowed range. The upper
/// bound is the panel width captured when compact mode started, so a long
/// title keeps ellipsizing at the width the user already chose instead of
/// growing the window past the panel.
pub fn compact_width(requested: f64, panel_width: f64) -> f64 {
    requested.clamp(COMPACT_MIN_WIDTH, panel_width.max(COMPACT_MIN_WIDTH))
}

/// X after `new_width` replaces `old_width`. The side of the window nearer
/// its screen edge stays fixed, so a right-aligned bar keeps its right margin
/// while it grows or shrinks instead of snapping to the screen edge. The
/// result is kept on the monitor when the window fits there.
pub fn anchored_x(monitor: PixelRect, x: i32, old_width: i32, new_width: i32) -> i32 {
    let left_gap = x - monitor.left();
    let right_gap = monitor.right() - (x + old_width);
    let anchored = if right_gap < left_gap {
        x + old_width - new_width
    } else {
        x
    };
    let max_x = (monitor.right() - new_width).max(monitor.left());
    anchored.clamp(monitor.left(), max_x)
}

/// Which sides of a monitor are the outer boundary of the desktop. A side
/// that another monitor continues past is a seam between displays, not a
/// screen edge: docking there would trap the compact bar on one monitor and
/// stop the user from dragging it onto the neighbouring screen.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct DockEdges {
    pub left: bool,
    pub right: bool,
}

impl DockEdges {
    fn allows(self, edge: DockEdge) -> bool {
        match edge {
            DockEdge::Left => self.left,
            DockEdge::Right => self.right,
        }
    }
}

/// Mark the sides of `monitor` that can host the edge ball for a window in
/// `band`'s vertical range. A side is dockable only when no other monitor lies
/// beyond it within that band, so a drag can always continue across a seam.
pub fn dockable_edges(monitors: &[PixelRect], monitor: PixelRect, band: PixelRect) -> DockEdges {
    let overlaps = |other: PixelRect| other.top() < band.bottom() && other.bottom() > band.top();
    let has_left_neighbour = monitors
        .iter()
        .any(|other| overlaps(*other) && other.right() <= monitor.left());
    let has_right_neighbour = monitors
        .iter()
        .any(|other| overlaps(*other) && other.left() >= monitor.right());
    DockEdges {
        left: !has_left_neighbour,
        right: !has_right_neighbour,
    }
}

/// The edge the bar should dock to, ignoring seams between monitors. Kept
/// separate from `edge_for_bar` so the bare edge detection stays a pure
/// single-monitor calculation.
pub fn dock_edge(
    monitors: &[PixelRect],
    monitor: PixelRect,
    window: PixelRect,
    margin: i32,
) -> Option<DockEdge> {
    let edge = edge_for_bar(monitor, window, margin)?;
    dockable_edges(monitors, monitor, window)
        .allows(edge)
        .then_some(edge)
}

/// X of a docked ball window. The ball is centered in the window, so this
/// puts the circle's center exactly on the screen edge: its diameter lies on
/// the edge and half the ball stays offscreen.
pub fn docked_x(edge: DockEdge, monitor: PixelRect, ball: i32) -> i32 {
    let half = ball / 2;
    match edge {
        DockEdge::Left => monitor.left() - half,
        DockEdge::Right => monitor.right() - half,
    }
}

/// Places the ball half outside the docked edge and centered on the bar,
/// clamped vertically so it stays on the monitor.
pub fn ball_position(
    monitor: PixelRect,
    edge: DockEdge,
    window: PixelRect,
    ball: i32,
) -> (i32, i32) {
    let half = ball / 2;
    let centered = window.top() + window.height / 2 - half;
    let min_y = monitor.top();
    let max_y = (monitor.bottom() - ball).max(min_y);
    (docked_x(edge, monitor, ball), centered.clamp(min_y, max_y))
}

/// True once the window has been pulled inward, away from the docked edge, by
/// more than half a ball plus `margin`. Outward movement never undocks.
pub fn pulled_out(
    edge: DockEdge,
    window: PixelRect,
    monitor: PixelRect,
    ball: i32,
    margin: i32,
) -> bool {
    let docked_x = docked_x(edge, monitor, ball);
    let inward = match edge {
        DockEdge::Left => window.left() - docked_x,
        DockEdge::Right => docked_x - window.left(),
    };
    inward > ball / 2 + margin
}

/// Position of the bar restored by clicking the ball. The x comes from the
/// docked edge, not from the live window, so the result is deterministic even
/// if Windows moves the window while the drag loop ends.
pub fn click_restore_position(
    monitor: PixelRect,
    edge: DockEdge,
    bar: PixelRect,
    margin: i32,
    y: i32,
) -> (i32, i32) {
    let min_x = monitor.left() + margin;
    let x = match edge {
        DockEdge::Left => min_x,
        DockEdge::Right => (monitor.right() - bar.width - margin).max(min_x),
    };
    let min_y = monitor.top();
    let max_y = (monitor.bottom() - bar.height).max(min_y);
    (x, y.clamp(min_y, max_y))
}

/// Clamps the window's top-left so the restored bar keeps `clearance` from the
/// monitor's left and right edges and stays entirely on screen vertically.
pub fn undock_position(
    monitor: PixelRect,
    window: PixelRect,
    bar: PixelRect,
    clearance: i32,
) -> (i32, i32) {
    let min_x = monitor.left() + clearance;
    let max_x = (monitor.right() - bar.width - clearance).max(min_x);
    let min_y = monitor.top();
    let max_y = (monitor.bottom() - bar.height).max(min_y);
    (
        window.left().clamp(min_x, max_x),
        window.top().clamp(min_y, max_y),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn monitor() -> PixelRect {
        PixelRect::new(0, 0, 1920, 1080)
    }

    #[test]
    fn dock_edge_names_match_the_event_payload() {
        assert_eq!(DockEdge::Left.as_str(), "left");
        assert_eq!(DockEdge::Right.as_str(), "right");
    }

    #[test]
    fn edge_for_bar_detects_each_side() {
        assert_eq!(
            edge_for_bar(monitor(), PixelRect::new(0, 400, 320, 46), 8),
            Some(DockEdge::Left)
        );
        assert_eq!(
            edge_for_bar(monitor(), PixelRect::new(1600, 400, 320, 46), 8),
            Some(DockEdge::Right)
        );
    }

    #[test]
    fn edge_for_bar_respects_the_margin() {
        assert_eq!(
            edge_for_bar(monitor(), PixelRect::new(9, 400, 320, 46), 8),
            None
        );
        assert_eq!(
            edge_for_bar(monitor(), PixelRect::new(8, 400, 320, 46), 8),
            Some(DockEdge::Left)
        );
    }

    #[test]
    fn edge_for_bar_accepts_a_window_pushed_past_the_edge() {
        // Right edge 10px beyond the monitor, left edge 10px beyond it.
        assert_eq!(
            edge_for_bar(monitor(), PixelRect::new(1610, 400, 320, 46), 8),
            Some(DockEdge::Right)
        );
        assert_eq!(
            edge_for_bar(monitor(), PixelRect::new(-10, 400, 320, 46), 8),
            Some(DockEdge::Left)
        );
    }

    #[test]
    fn edge_for_bar_ignores_a_centered_window() {
        assert_eq!(
            edge_for_bar(monitor(), PixelRect::new(800, 400, 320, 46), 8),
            None
        );
    }

    #[test]
    fn compact_width_clamps_to_the_minimum_and_the_panel_width() {
        assert_eq!(compact_width(120.0, 320.0), COMPACT_MIN_WIDTH);
        assert_eq!(compact_width(240.0, 320.0), 240.0);
        assert_eq!(compact_width(400.0, 320.0), 320.0);
        // A panel narrower than the compact minimum cannot invert the range.
        assert_eq!(compact_width(120.0, 100.0), COMPACT_MIN_WIDTH);
    }

    #[test]
    fn anchored_x_keeps_the_nearer_window_edge() {
        // Right side: shrinking from 320 to 200 keeps the right edge at 1896,
        // including the panel's 24px margin from the screen.
        assert_eq!(anchored_x(monitor(), 1576, 320, 200), 1696);
        // Growing back restores the panel's left edge.
        assert_eq!(anchored_x(monitor(), 1696, 200, 320), 1576);
        // Left side: the left edge stays put.
        assert_eq!(anchored_x(monitor(), 24, 200, 320), 24);
        // Centered windows tie and keep the left edge.
        assert_eq!(anchored_x(monitor(), 860, 200, 320), 860);
    }

    #[test]
    fn anchored_x_keeps_the_default_right_margin_when_fitting() {
        // A panel placed 24px from the right becomes a 176px bar at 24px
        // from the right, not flush with the screen edge.
        assert_eq!(anchored_x(monitor(), 1576, 320, 176), 1720);
        assert_eq!(1720 + 176, monitor().right() - 24);
    }

    #[test]
    fn anchored_x_clamps_a_growing_window_onto_the_monitor() {
        // Keeping the left edge would put 20px of the window offscreen.
        assert_eq!(anchored_x(monitor(), 24, 1800, 1900), 20);
        // A right edge already past the screen is pulled back onscreen.
        assert_eq!(anchored_x(monitor(), 1000, 1000, 300), 1620);
    }

    #[test]
    fn edge_for_bar_prefers_the_smaller_gap_when_both_qualify() {
        let narrow = PixelRect::new(0, 0, 300, 600);
        assert_eq!(
            edge_for_bar(narrow, PixelRect::new(5, 200, 280, 46), 16),
            Some(DockEdge::Left)
        );
        assert_eq!(
            edge_for_bar(narrow, PixelRect::new(15, 200, 280, 46), 16),
            Some(DockEdge::Right)
        );
    }

    fn two_adjacent_monitors() -> [PixelRect; 2] {
        [
            PixelRect::new(0, 0, 1920, 1080),
            PixelRect::new(1920, 0, 1920, 1080),
        ]
    }

    #[test]
    fn dockable_edges_skips_the_seam_between_adjacent_monitors() {
        let monitors = two_adjacent_monitors();
        assert_eq!(
            dockable_edges(&monitors, monitors[0], PixelRect::new(1600, 400, 320, 46)),
            DockEdges {
                left: true,
                right: false
            }
        );
        assert_eq!(
            dockable_edges(&monitors, monitors[1], PixelRect::new(2000, 400, 320, 46)),
            DockEdges {
                left: false,
                right: true
            }
        );
    }

    #[test]
    fn dockable_edges_keeps_both_sides_of_a_single_monitor() {
        assert_eq!(
            dockable_edges(&[monitor()], monitor(), PixelRect::new(800, 400, 320, 46)),
            DockEdges {
                left: true,
                right: true
            }
        );
    }

    #[test]
    fn dockable_edges_ignores_a_monitor_outside_the_bar_band() {
        // The second monitor sits below the bar, so the bar cannot cross at
        // this height and the right side stays a dockable edge.
        let monitors = [
            PixelRect::new(0, 0, 1920, 1080),
            PixelRect::new(1920, 1080, 1920, 1080),
        ];
        assert_eq!(
            dockable_edges(&monitors, monitors[0], PixelRect::new(1600, 400, 320, 46)),
            DockEdges {
                left: true,
                right: true
            }
        );
    }

    #[test]
    fn dock_edge_does_not_dock_on_a_seam_between_monitors() {
        let monitors = two_adjacent_monitors();
        // Bar reaching the shared edge from either side.
        assert_eq!(
            dock_edge(
                &monitors,
                monitors[0],
                PixelRect::new(1608, 400, 320, 46),
                8
            ),
            None
        );
        assert_eq!(
            dock_edge(
                &monitors,
                monitors[1],
                PixelRect::new(1904, 400, 320, 46),
                8
            ),
            None
        );
    }

    #[test]
    fn dock_edge_still_docks_on_the_outer_edges() {
        let monitors = two_adjacent_monitors();
        assert_eq!(
            dock_edge(&monitors, monitors[0], PixelRect::new(0, 400, 320, 46), 8),
            Some(DockEdge::Left)
        );
        assert_eq!(
            dock_edge(
                &monitors,
                monitors[1],
                PixelRect::new(3520, 400, 320, 46),
                8
            ),
            Some(DockEdge::Right)
        );
    }

    #[test]
    fn ball_position_straddles_the_docked_edge() {
        let window = PixelRect::new(0, 400, 320, 46);
        assert_eq!(
            ball_position(monitor(), DockEdge::Left, window, 48),
            (-24, 399)
        );

        let window = PixelRect::new(1600, 400, 320, 46);
        assert_eq!(
            ball_position(monitor(), DockEdge::Right, window, 48),
            (1896, 399)
        );
    }

    #[test]
    fn ball_position_keeps_the_ball_on_the_monitor_vertically() {
        let at_top = PixelRect::new(1600, 0, 320, 46);
        assert_eq!(ball_position(monitor(), DockEdge::Right, at_top, 48).1, 0);

        let at_bottom = PixelRect::new(1600, 1070, 320, 46);
        assert_eq!(
            ball_position(monitor(), DockEdge::Right, at_bottom, 48).1,
            1032
        );
    }

    #[test]
    fn docked_x_puts_the_ball_center_on_the_edge() {
        assert_eq!(docked_x(DockEdge::Left, monitor(), 48) + 24, 0);
        assert_eq!(docked_x(DockEdge::Right, monitor(), 48) + 24, 1920);
    }

    #[test]
    fn pulled_out_needs_an_inward_move_past_half_a_ball_plus_the_margin() {
        // Docked at x = 1896 for the right edge; inward means moving left.
        let stable = PixelRect::new(1896, 400, 48, 48);
        assert!(!pulled_out(DockEdge::Right, stable, monitor(), 48, 8));

        let inward_limit = PixelRect::new(1896 - 32, 400, 48, 48);
        assert!(!pulled_out(DockEdge::Right, inward_limit, monitor(), 48, 8));

        let moved = PixelRect::new(1896 - 33, 400, 48, 48);
        assert!(pulled_out(DockEdge::Right, moved, monitor(), 48, 8));

        // Pushing outward must never undock.
        let outward = PixelRect::new(1896 + 40, 400, 48, 48);
        assert!(!pulled_out(DockEdge::Right, outward, monitor(), 48, 8));

        // Left dock x = -24; inward means moving right.
        let left_stable = PixelRect::new(-24, 400, 48, 48);
        assert!(!pulled_out(DockEdge::Left, left_stable, monitor(), 48, 8));
        let left_moved = PixelRect::new(-24 + 33, 400, 48, 48);
        assert!(pulled_out(DockEdge::Left, left_moved, monitor(), 48, 8));
    }

    #[test]
    fn undock_position_restores_clearance_from_both_edges() {
        let bar = PixelRect::new(0, 0, 320, 46);
        assert_eq!(
            undock_position(monitor(), PixelRect::new(-24, 500, 48, 48), bar, 24),
            (24, 500)
        );
        assert_eq!(
            undock_position(monitor(), PixelRect::new(1896, 500, 48, 48), bar, 24),
            (1576, 500)
        );
    }

    #[test]
    fn undock_position_clamps_vertically_and_on_narrow_monitors() {
        let bar = PixelRect::new(0, 0, 320, 46);
        assert_eq!(
            undock_position(monitor(), PixelRect::new(24, 1070, 48, 48), bar, 24),
            (24, 1034)
        );

        let narrow = PixelRect::new(0, 0, 300, 600);
        assert_eq!(
            undock_position(narrow, PixelRect::new(-24, 100, 48, 48), bar, 24),
            (24, 100)
        );
    }

    #[test]
    fn click_restore_leaves_the_margin_from_the_docked_edge() {
        let bar = PixelRect::new(0, 0, 320, 46);
        assert_eq!(
            click_restore_position(monitor(), DockEdge::Right, bar, 10, 400),
            (1590, 400)
        );
        assert_eq!(
            click_restore_position(monitor(), DockEdge::Left, bar, 10, 400),
            (10, 400)
        );
    }

    #[test]
    fn click_restore_clamps_the_bar_vertically() {
        let bar = PixelRect::new(0, 0, 320, 46);
        assert_eq!(
            click_restore_position(monitor(), DockEdge::Right, bar, 10, 1200),
            (1590, 1034)
        );
    }
}
