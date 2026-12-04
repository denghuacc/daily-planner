import { describe, expect, it } from "vitest";
import {
  addDays,
  formatClock,
  formatClockFromMs,
  formatDateHeading,
  formatShortDate,
  formatTimeLabel,
  isTaskOverdue,
  parseDateKey,
  toDateKey,
} from "./datetime";

describe("datetime", () => {
  it("builds local date keys", () => {
    expect(toDateKey(new Date(2026, 11, 4, 23, 59))).toBe("2026-12-04");
    expect(toDateKey(new Date(2026, 0, 9, 0, 0))).toBe("2026-01-09");
  });

  it("parses a date key into a local date", () => {
    const date = parseDateKey("2026-12-04");
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11);
    expect(date.getDate()).toBe(4);
    expect(date.getHours()).toBe(0);
  });

  it("crosses month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2026-12-04", 0)).toBe("2026-12-04");
  });

  it("formats the heading and short date", () => {
    expect(formatDateHeading("2026-12-04")).toMatch(/2026年12月4日\s*星期五/);
    expect(formatShortDate("2026-12-04")).toBe("12月4日");
  });

  it("formats the clock in 24 hours", () => {
    expect(formatClock(new Date(2026, 11, 4, 0, 5))).toBe("00:05");
    expect(formatClock(new Date(2026, 11, 4, 14, 32))).toBe("14:32");
  });

  it("formats the clock from a timestamp", () => {
    const ms = new Date(2026, 11, 4, 8, 7).getTime();
    expect(formatClockFromMs(ms)).toBe("08:07");
  });

  it("pads valid time labels and keeps invalid input", () => {
    expect(formatTimeLabel("9:5")).toBe("09:05");
    expect(formatTimeLabel("09:30")).toBe("09:30");
    expect(formatTimeLabel("abc")).toBe("abc");
    expect(formatTimeLabel("12")).toBe("12");
  });

  it("marks open past-day tasks as overdue", () => {
    const now = new Date(2026, 11, 4, 12, 0);
    expect(
      isTaskOverdue(
        { completed: false, scheduledTime: "09:00" },
        "2026-12-03",
        now,
      ),
    ).toBe(true);
  });

  it("never marks future days or untimed tasks as overdue", () => {
    const now = new Date(2026, 11, 4, 12, 0);
    expect(
      isTaskOverdue(
        { completed: false, scheduledTime: "09:00" },
        "2026-12-05",
        now,
      ),
    ).toBe(false);
    expect(
      isTaskOverdue({ completed: false, scheduledTime: null }, "2026-12-03", now),
    ).toBe(false);
  });

  it("marks a task overdue only after its time today", () => {
    const now = new Date(2026, 11, 4, 12, 0);
    expect(
      isTaskOverdue(
        { completed: false, scheduledTime: "11:59" },
        "2026-12-04",
        now,
      ),
    ).toBe(true);
    expect(
      isTaskOverdue(
        { completed: false, scheduledTime: "12:00" },
        "2026-12-04",
        now,
      ),
    ).toBe(false);
    expect(
      isTaskOverdue(
        { completed: true, scheduledTime: "09:00" },
        "2026-12-04",
        now,
      ),
    ).toBe(false);
  });
});
