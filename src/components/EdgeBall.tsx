import { windowApi } from "../lib/api";
import { logError } from "../lib/errors";
import styles from "./EdgeBall.module.css";
import { IconChevronLeft, IconChevronRight } from "./Icons";

export type DockEdge = "left" | "right";

interface EdgeBallProps {
  edge: DockEdge;
}

/**
 * The half-hidden ball shown after the compact bar is docked. The whole
 * window is the drag region and the press target: the circle is smaller than
 * its 48px window, and a click in the transparent margin should still work.
 * A click restores the compact bar near the edge; dragging moves it farther.
 * Enter and Space do the same as a click for keyboard users.
 */
export function EdgeBall({ edge }: EdgeBallProps) {
  return (
    <div
      className={`${styles.ballApp} ${styles[edge]}`}
      data-tauri-drag-region="deep"
      role="button"
      tabIndex={0}
      title="点击展开任务条，拖出可移动"
      aria-label="展开任务条"
      onMouseDown={(event) => {
        // Only the primary button starts a pull. Right-clicks have no primary
        // button held, so the Rust click watcher would restore the bar.
        if (event.button !== 0) {
          return;
        }
        void windowApi.beginBallPull().catch(logError);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") {
          return;
        }
        event.preventDefault();
        void windowApi.restoreDockedBar().catch(logError);
      }}
    >
      <div className={styles.edgeBall}>
        {edge === "right" ? (
          <IconChevronLeft size={14} className={styles.edgeBallHint} />
        ) : (
          <IconChevronRight size={14} className={styles.edgeBallHint} />
        )}
      </div>
    </div>
  );
}
