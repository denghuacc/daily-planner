import { useEffect, useState } from "react";
import { useTasks } from "../features/tasks/useTasks";
import { isTaskOverdue } from "../lib/datetime";
import shared from "../styles/shared.module.css";
import { IconCheck, IconGrip, IconPlus } from "./Icons";
import styles from "./MiniBar.module.css";

const CYCLE_MS = 4000;

interface MiniBarProps {
  todayKey: string;
  now: Date;
  onExpand: () => void;
}

/**
 * One-row ticker shown while the panel is compact. It owns its task query so
 * the full panel does not need to keep a second copy of the list mounted.
 */
export function MiniBar({ todayKey, now, onExpand }: MiniBarProps) {
  const { tasks, loading, error } = useTasks(todayKey);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (tasks.length <= 1 || paused) {
      return;
    }
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % tasks.length);
    }, CYCLE_MS);
    return () => window.clearInterval(timer);
  }, [tasks.length, paused]);

  // The list can shrink between ticks; modulo keeps the index in range.
  const currentIndex = tasks.length === 0 ? 0 : index % tasks.length;
  const task = tasks[currentIndex];
  const overdue = tasks.length > 0 && isTaskOverdue(task, todayKey, now);

  return (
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
            <span
              key={task.id}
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
  );
}
