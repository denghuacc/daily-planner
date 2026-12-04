import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Task } from "../../types";
import { TaskRow } from "./TaskRow";
import styles from "./TaskRow.module.css";

const now = new Date(2026, 11, 4, 12, 0);

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: "开会",
    taskDate: "2026-12-04",
    scheduledTime: "13:00",
    completed: false,
    reminderEnabled: false,
    notified: false,
    snoozedUntil: null,
    sortOrder: 0,
    createdAt: 1,
    updatedAt: 1,
    completedAt: null,
    ...overrides,
  };
}

function renderRow(task: Partial<Task> = {}, overrides: Record<string, unknown> = {}) {
  const props = {
    task: makeTask(task),
    displayDate: "2026-12-04",
    now,
    editing: false,
    canDrag: false,
    dragging: false,
    dropTarget: false,
    onToggle: vi.fn(),
    onOpen: vi.fn(),
    onDragStart: vi.fn(),
    onDragEnd: vi.fn(),
    onDragOver: vi.fn(),
    onDrop: vi.fn(),
    ...overrides,
  };
  const utils = render(
    <ul>
      <TaskRow {...props} />
    </ul>,
  );
  return { ...utils, props, row: utils.container.querySelector("li")! };
}

describe("TaskRow", () => {
  it("renders an open task and forwards clicks", () => {
    const { row, props, getByRole, getByTitle } = renderRow();

    expect(row.className).toBe(styles.taskRow);
    expect(row.getAttribute("draggable")).toBe("false");
    expect(getByTitle("13:00").textContent).toBe("13:00");
    expect(getByTitle("编辑任务").textContent).toBe("开会");

    fireEvent.click(getByRole("button", { name: "标记为完成" }));
    fireEvent.click(getByTitle("编辑任务"));
    expect(props.onToggle).toHaveBeenCalledTimes(1);
    expect(props.onOpen).toHaveBeenCalledTimes(1);
  });

  it("marks completed tasks", () => {
    const { row, getByRole } = renderRow({ completed: true });

    expect(row.className).toContain(styles.completed);
    expect(getByRole("button", { name: "标记为未完成" })).not.toBeNull();
  });

  it("shows a dot once a reminder was sent", () => {
    const { getByTitle, queryByTitle } = renderRow({ notified: true });
    expect(getByTitle("提醒已发送")).not.toBeNull();
    expect(queryByTitle("提醒已开启")).toBeNull();
  });

  it("marks past scheduled times as overdue", () => {
    const { row } = renderRow({ scheduledTime: "11:59" });
    expect(row.className).toContain(styles.overdue);
  });

  it("shows the reminder mark while a reminder is pending", () => {
    const { getByTitle } = renderRow({ reminderEnabled: true });
    expect(getByTitle("提醒已开启")).not.toBeNull();
  });

  it("shows the snooze chip instead of reminder marks", () => {
    const { getByText, queryByTitle } = renderRow({
      reminderEnabled: true,
      snoozedUntil: now.getTime() + 30 * 60_000,
    });

    expect(getByText("延后 12:30")).not.toBeNull();
    expect(queryByTitle("提醒已开启")).toBeNull();
    expect(queryByTitle("提醒已发送")).toBeNull();
  });

  it("applies editing, dragging and drop-target state", () => {
    const { row, props } = renderRow(
      {},
      { editing: true, canDrag: true, dragging: true, dropTarget: true },
    );

    expect(row.className).toContain(styles.editing);
    expect(row.className).toContain(styles.dragging);
    expect(row.className).toContain(styles.dropTarget);
    expect(row.getAttribute("draggable")).toBe("true");

    fireEvent.dragStart(row);
    fireEvent.dragEnd(row);
    fireEvent.dragOver(row);
    fireEvent.drop(row);
    expect(props.onDragStart).toHaveBeenCalledTimes(1);
    expect(props.onDragEnd).toHaveBeenCalledTimes(1);
    expect(props.onDragOver).toHaveBeenCalledTimes(1);
    expect(props.onDrop).toHaveBeenCalledTimes(1);
  });

  it("renders the editor slot as children", () => {
    const { getByText } = renderRow({}, { children: <span>编辑器</span> });
    expect(getByText("编辑器")).not.toBeNull();
  });
});
