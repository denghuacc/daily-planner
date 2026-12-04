import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { formatClockFromMs, toDateKey } from "../../lib/datetime";
import type { Task } from "../../types";

interface TaskEditorProps {
  task: Task;
  now: Date;
  onSave: (
    title: string,
    scheduledTime: string | null,
    reminderEnabled: boolean,
  ) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
  onSnooze: (minutes: number) => Promise<void>;
  onClose: () => void;
}

export function TaskEditor({
  task,
  now,
  onSave,
  onDelete,
  onSnooze,
  onClose,
}: TaskEditorProps) {
  const [title, setTitle] = useState(task.title);
  const [time, setTime] = useState(task.scheduledTime ?? "");
  const [reminder, setReminder] = useState(task.reminderEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Reset only when a different task is opened, so a background reload does
  // not overwrite what the user is typing.
  useEffect(() => {
    setTitle(task.title);
    setTime(task.scheduledTime ?? "");
    setReminder(task.reminderEnabled);
    setBusy(false);
    setError(null);
    setConfirmDelete(false);
    // Intentionally keyed on identity only; see the comment above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  const canSnooze =
    Boolean(task.scheduledTime) &&
    !task.completed &&
    task.reminderEnabled &&
    task.taskDate === toDateKey(now);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      setError("任务名称不能为空");
      return;
    }
    setBusy(true);
    setError(null);
    const ok = await onSave(trimmed, time === "" ? null : time, time === "" ? false : reminder);
    setBusy(false);
    if (ok) {
      onClose();
    } else {
      setError("保存失败，请重试");
    }
  }

  async function handleDelete() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    const ok = await onDelete();
    setBusy(false);
    if (ok) {
      onClose();
    } else {
      setError("删除失败，请重试");
      setConfirmDelete(false);
    }
  }

  async function handleSnooze(minutes: number) {
    setBusy(true);
    await onSnooze(minutes);
    setBusy(false);
  }

  const snoozed = task.snoozedUntil !== null && task.snoozedUntil > now.getTime();
  let status: string;
  if (task.completed) {
    status = "已完成的任务不会再提醒";
  } else if (!task.scheduledTime) {
    status = "设置计划时间后可开启提醒";
  } else if (!task.reminderEnabled) {
    status = "提醒已关闭";
  } else if (snoozed) {
    status = `已延后至 ${formatClockFromMs(task.snoozedUntil!)}`;
  } else if (task.notified) {
    status = "提醒已发送";
  } else {
    status = `将在 ${task.scheduledTime} 提醒`;
  }

  return (
    <form
      className="editor"
      onSubmit={handleSave}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <input
        className="editor-title"
        value={title}
        autoFocus
        maxLength={200}
        onChange={(event) => setTitle(event.target.value)}
        aria-label="任务名称"
        placeholder="任务名称"
      />

      <div className="editor-row">
        <label className="field">
          <span>时间</span>
          <input
            type="time"
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
              if (!event.target.value) {
                setReminder(false);
              }
            }}
          />
        </label>
        <label className={time && !task.completed ? "toggle" : "toggle disabled"}>
          <input
            type="checkbox"
            checked={reminder && Boolean(time) && !task.completed}
            disabled={!time || task.completed}
            onChange={(event) => setReminder(event.target.checked)}
          />
          提醒
        </label>
      </div>

      <div className="reminder-status">{status}</div>

      {canSnooze && (
        <div className="snooze-row">
          <span>延后提醒</span>
          <button
            type="button"
            className="chip-btn"
            disabled={busy}
            onClick={() => void handleSnooze(5)}
          >
            5 分钟
          </button>
          <button
            type="button"
            className="chip-btn"
            disabled={busy}
            onClick={() => void handleSnooze(10)}
          >
            10 分钟
          </button>
        </div>
      )}

      {error && <div className="editor-error">{error}</div>}

      <div className="editor-actions">
        <button
          type="button"
          className="text-btn danger"
          onClick={() => void handleDelete()}
          disabled={busy}
        >
          {confirmDelete ? "确认删除" : "删除"}
        </button>
        <span className="spacer" />
        <button type="button" className="text-btn" onClick={onClose} disabled={busy}>
          取消
        </button>
        <button type="submit" className="btn primary" disabled={busy}>
          保存
        </button>
      </div>
    </form>
  );
}
