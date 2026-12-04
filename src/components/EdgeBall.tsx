import { windowApi } from "../lib/api";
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
 */
export function EdgeBall({ edge }: EdgeBallProps) {
  return (
    <div
      className={`${styles.ballApp} ${styles[edge]}`}
      data-tauri-drag-region="deep"
      title="点击展开任务条，拖出可移动"
      onMouseDown={() => {
        void windowApi.beginBallPull().catch(() => {});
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
