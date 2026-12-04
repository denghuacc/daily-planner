import type { DragEvent, ReactNode } from "react";
import { IconBell, IconCheck } from "../../components/Icons";
import { formatClockFromMs, isTaskOverdue } from "../../lib/datetime";
import shared from "../../styles/shared.module.css";
import type { Task } from "../../types";
import styles from "./TaskRow.module.css";

interface TaskRowProps {
  task: Task;
  displayDate: string;
  now: Date;
  editing: boolean;
  canDrag: boolean;
  dragging: boolean;
  dropTarget: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onDragStart: (event: DragEvent<HTMLLIElement>) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent<HTMLLIElement>) => void;
  onDrop: (event: DragEvent<HTMLLIElement>) => void;
  children?: ReactNode;
}

export function TaskRow({
  task,
  displayDate,
  now,
  editing,
  canDrag,
  dragging,
  dropTarget,
  onToggle,
  onOpen,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  children,
}: TaskRowProps) {
  const overdue = isTaskOverdue(task, displayDate, now);
  const snoozed =
    task.snoozedUntil !== null && task.snoozedUntil > now.getTime();

  const classes = [styles.taskRow];
  if (task.completed) classes.push(styles.completed);
  if (overdue) classes.push(styles.overdue);
  if (editing) classes.push(styles.editing);
  if (dragging) classes.push(styles.dragging);
  if (dropTarget) classes.push(styles.dropTarget);

  return (
    <li
      className={classes.join(" ")}
      draggable={canDrag}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <button
        type="button"
        className={
          task.completed
            ? `${shared.check} ${shared.checkChecked}`
            : shared.check
        }
        onClick={onToggle}
        aria-label={task.completed ? "标记为未完成" : "标记为完成"}
        aria-pressed={task.completed}
        title={task.completed ? "标记为未完成" : "标记为完成"}
      >
        {task.completed && <IconCheck size={11} />}
      </button>

      <span className={styles.time} title={task.scheduledTime ?? "无计划时间"}>
        {task.scheduledTime ?? ""}
      </span>

      <button
        type="button"
        className={styles.titleBtn}
        onClick={onOpen}
        title="编辑任务"
      >
        <span className={styles.title}>{task.title}</span>
        {snoozed && (
          <span className={styles.snoozeChip}>
            延后 {formatClockFromMs(task.snoozedUntil!)}
          </span>
        )}
        {!snoozed && task.notified && !task.completed && (
          <span className={styles.reminderDot} title="提醒已发送" />
        )}
        {!snoozed && !task.notified && task.reminderEnabled && (
          <span className={styles.reminderMark} title="提醒已开启">
            <IconBell size={11} />
          </span>
        )}
      </button>

      {children}
    </li>
  );
}
