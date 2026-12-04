import type { Task } from "../types";

const pad = (value: number) => String(value).padStart(2, "0");

/** Local calendar date as YYYY-MM-DD. Never use toISOString here: it is UTC. */
export function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(key: string, delta: number): string {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + delta);
  return toDateKey(date);
}

const headingFormat = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "long",
  day: "numeric",
  weekday: "long",
});

export function formatDateHeading(key: string): string {
  return headingFormat.format(parseDateKey(key)).replace("日星期", "日 星期");
}

const shortDateFormat = new Intl.DateTimeFormat("zh-CN", {
  month: "long",
  day: "numeric",
});

export function formatShortDate(key: string): string {
  return shortDateFormat.format(parseDateKey(key));
}

export function formatClock(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatClockFromMs(ms: number): string {
  return formatClock(new Date(ms));
}

export function formatTimeLabel(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return time;
  }
  return `${pad(hour)}:${pad(minute)}`;
}

/**
 * Overdue means: still open, has a plan time, and that moment is in the past
 * for the date being displayed. Past days are entirely in the past.
 */
export function isTaskOverdue(
  task: Pick<Task, "completed" | "scheduledTime">,
  displayDate: string,
  now: Date,
): boolean {
  if (task.completed || !task.scheduledTime) {
    return false;
  }
  const today = toDateKey(now);
  if (displayDate < today) {
    return true;
  }
  if (displayDate > today) {
    return false;
  }
  return task.scheduledTime < formatClock(now);
}
