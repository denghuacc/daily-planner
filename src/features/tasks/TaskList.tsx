import { useState } from "react";
import type { DragEvent } from "react";
import type { Task } from "../../types";
import styles from "./TaskList.module.css";
import { TaskEditor } from "./TaskEditor";
import { TaskRow } from "./TaskRow";

interface TaskListProps {
  tasks: Task[];
  displayDate: string;
  todayKey: string;
  now: Date;
  loading: boolean;
  onToggle: (id: number, completed: boolean) => void;
  onUpdate: (
    id: number,
    title: string,
    scheduledTime: string | null,
    reminderEnabled: boolean,
  ) => Promise<boolean>;
  onDelete: (id: number) => Promise<boolean>;
  onSnooze: (id: number, minutes: number) => Promise<void>;
  onReorder: (ids: number[]) => Promise<void>;
}

function groupOf(task: Task): string {
  return task.scheduledTime ?? "";
}

export function TaskList({
  tasks,
  displayDate,
  todayKey,
  now,
  loading,
  onToggle,
  onUpdate,
  onDelete,
  onSnooze,
  onReorder,
}: TaskListProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dropTargetId, setDropTargetId] = useState<number | null>(null);

  if (loading && tasks.length === 0) {
    return <div className={styles.listState}>载入中…</div>;
  }

  if (tasks.length === 0) {
    return (
      <div className={styles.listState}>
        <span className={styles.emptyTitle}>
          {displayDate === todayKey ? "今天还没有任务" : "这一天没有任务"}
        </span>
        <span className={styles.emptyHint}>在上方输入，例如 09:30 整理需求</span>
      </div>
    );
  }

  function groupSize(task: Task): number {
    const group = groupOf(task);
    return tasks.filter((item) => groupOf(item) === group).length;
  }

  function handleDragStart(event: DragEvent<HTMLLIElement>, task: Task) {
    setDraggingId(task.id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(task.id));
  }

  function handleDragOver(event: DragEvent<HTMLLIElement>, task: Task) {
    if (draggingId === null || task.id === draggingId) {
      return;
    }
    const source = tasks.find((item) => item.id === draggingId);
    if (!source || groupOf(source) !== groupOf(task)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTargetId(task.id);
  }

  function handleDrop(event: DragEvent<HTMLLIElement>, task: Task) {
    event.preventDefault();
    const sourceId = draggingId;
    setDraggingId(null);
    setDropTargetId(null);
    if (sourceId === null) {
      return;
    }
    const source = tasks.find((item) => item.id === sourceId);
    if (!source || source.id === task.id || groupOf(source) !== groupOf(task)) {
      return;
    }
    const group = tasks.filter((item) => groupOf(item) === groupOf(task));
    const next = group.filter((item) => item.id !== source.id);
    const targetIndex = next.findIndex((item) => item.id === task.id);
    if (targetIndex === -1) {
      return;
    }
    next.splice(targetIndex, 0, source);
    void onReorder(next.map((item) => item.id));
  }

  return (
    <ul className={styles.taskList}>
      {tasks.map((task) => {
        const editing = editingId === task.id;
        return (
          <TaskRow
            key={task.id}
            task={task}
            displayDate={displayDate}
            now={now}
            editing={editing}
            canDrag={!editing && groupSize(task) > 1}
            dragging={draggingId === task.id}
            dropTarget={dropTargetId === task.id && draggingId !== task.id}
            onToggle={() => onToggle(task.id, !task.completed)}
            onOpen={() =>
              setEditingId((current) => (current === task.id ? null : task.id))
            }
            onDragStart={(event) => handleDragStart(event, task)}
            onDragEnd={() => {
              setDraggingId(null);
              setDropTargetId(null);
            }}
            onDragOver={(event) => handleDragOver(event, task)}
            onDrop={(event) => handleDrop(event, task)}
          >
            {editing && (
              <TaskEditor
                task={task}
                now={now}
                onSave={(title, time, reminder) =>
                  onUpdate(task.id, title, time, reminder)
                }
                onDelete={() => onDelete(task.id)}
                onSnooze={(minutes) => onSnooze(task.id, minutes)}
                onClose={() => setEditingId(null)}
              />
            )}
          </TaskRow>
        );
      })}
    </ul>
  );
}
