import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTasks } from "../features/tasks/useTasks";
import { windowApi } from "../lib/api";
import { isTaskOverdue } from "../lib/datetime";
import { logError } from "../lib/errors";
import shared from "../styles/shared.module.css";
import type { Task } from "../types";
import { IconCheck, IconGrip, IconPlus } from "./Icons";
import styles from "./MiniBar.module.css";

const CYCLE_MS = 4000;
/** 6px app padding and the 1px panel border, on both sides. */
const WINDOW_CHROME = 14;

interface MiniBarProps {
  todayKey: string;
  now: Date;
  onExpand: () => void;
}

/** One task in the ticker. Shared by the live bar and the hidden measuring
 * rows so the fitted width comes from the same markup that is displayed. */
function TaskLine({ task, overdue }: { task: Task; overdue: boolean }) {
  return (
    <span
      className={[
        styles.miniTask,
        task.completed ? styles.completed : "",
        overdue ? styles.overdue : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span
        className={[
          shared.check,
          styles.miniCheck,
          task.completed ? shared.checkChecked : "",
        ]
          .filter(Boolean)
          .join(" ")}
        aria-hidden="true"
      >
        {task.completed && <IconCheck size={10} />}
      </span>
      {task.scheduledTime && (
        <span className={styles.miniTime}>{task.scheduledTime}</span>
      )}
      <span className={styles.miniTitle} title={task.title}>
        {task.title}
      </span>
    </span>
  );
}

/** The fixed parts around the task line, mirrored for measurement. */
function MeasureBar({
  count,
  children,
}: {
  count?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.miniBar} ${styles.measureBar}`}>
      <span className={styles.miniDrag}>
        <IconGrip size={11} />
      </span>
      <span className={styles.miniStage}>
        <span className={styles.miniBody}>{children}</span>
        {count && <span className={styles.miniCount}>{count}</span>}
        <IconPlus size={14} className={styles.miniExpand} />
      </span>
    </div>
  );
}

/**
 * One-row ticker shown while the panel is compact. It owns its task query so
 * the full panel does not need to keep a second copy of the list mounted.
 *
 * The window is fitted to the widest task rather than the cycle's current
 * task: measuring the whole day keeps the width stable while the ticker
 * rotates. The hidden rows below the visible bar are the measurement source.
 */
export function MiniBar({ todayKey, now, onExpand }: MiniBarProps) {
  const { tasks, loading, error } = useTasks(todayKey);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const measureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tasks.length <= 1 || paused) {
      return;
    }
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % tasks.length);
    }, CYCLE_MS);
    return () => window.clearInterval(timer);
  }, [tasks.length, paused]);

  useLayoutEffect(() => {
    // Keep the loading message from shrinking the window before the real
    // list arrives; the error message still gets measured.
    if (loading && tasks.length === 0 && !error) {
      return;
    }
    const container = measureRef.current;
    if (!container) {
      return;
    }
    let widest = 0;
    for (const row of Array.from(container.children)) {
      widest = Math.max(widest, row.getBoundingClientRect().width);
    }
    if (widest > 0) {
      void windowApi
        .setWidth(Math.ceil(widest) + WINDOW_CHROME)
        .catch(logError);
    }
  }, [tasks, loading, error]);

  // The list can shrink between ticks; modulo keeps the index in range.
  const currentIndex = tasks.length === 0 ? 0 : index % tasks.length;
  const task = tasks[currentIndex];
  const overdue = tasks.length > 0 && isTaskOverdue(task, todayKey, now);
  const showMessage = error !== null || tasks.length === 0;

  return (
    <>
      <div className={styles.miniBar}>
        <span
          className={styles.miniDrag}
          data-tauri-drag-region="deep"
          title="拖动窗口"
          aria-hidden="true"
        >
          <IconGrip size={11} />
        </span>
        <button
          type="button"
          className={styles.miniStage}
          onClick={onExpand}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          title="展开面板"
          aria-label="展开面板"
        >
          <span className={styles.miniBody}>
            {error ? (
              <span className={`${styles.miniMessage} ${styles.miniError}`}>
                {error}
              </span>
            ) : loading && tasks.length === 0 ? (
              <span className={styles.miniMessage}>载入中…</span>
            ) : tasks.length === 0 ? (
              <span className={styles.miniMessage}>今天没有任务</span>
            ) : (
              <TaskLine key={task.id} task={task} overdue={overdue} />
            )}
          </span>
          {tasks.length > 1 && !error && (
            <span className={styles.miniCount}>
              {currentIndex + 1}/{tasks.length}
            </span>
          )}
          <IconPlus size={14} className={styles.miniExpand} />
        </button>
      </div>

      <div className={styles.measure} aria-hidden="true" ref={measureRef}>
        {showMessage ? (
          <MeasureBar>
            {error ? (
              <span className={`${styles.miniMessage} ${styles.miniError}`}>
                {error}
              </span>
            ) : loading && tasks.length === 0 ? (
              <span className={styles.miniMessage}>载入中…</span>
            ) : (
              <span className={styles.miniMessage}>今天没有任务</span>
            )}
          </MeasureBar>
        ) : (
          tasks.map((measureTask) => (
            <MeasureBar
              key={measureTask.id}
              // The longest position is the widest count text for this day.
              count={
                tasks.length > 1
                  ? `${tasks.length}/${tasks.length}`
                  : undefined
              }
            >
              {/* Measure the overdue (bold time) variant so the fit still
                  holds when a scheduled time passes while the bar is open. */}
              <TaskLine task={measureTask} overdue />
            </MeasureBar>
          ))
        )}
      </div>
    </>
  );
}
