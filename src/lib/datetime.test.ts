import { describe, expect, it } from "vitest";
import {
  addDays,
  formatClock,
  isTaskOverdue,
  toDateKey,
} from "./datetime";

describe("datetime", () => {
  it("builds local date keys", () => {
    expect(toDateKey(new Date(2026, 11, 4, 23, 59))).toBe("2026-12-04");
  });

  it("crosses month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("formats the clock in 24 hours", () => {
    expect(formatClock(new Date(2026, 11, 4, 0, 5))).toBe("00:05");
    expect(formatClock(new Date(2026, 11, 4, 14, 32))).toBe("14:32");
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
