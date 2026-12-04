import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Task } from "../../types";
import { TaskList } from "./TaskList";
import rowStyles from "./TaskRow.module.css";

const now = new Date(2026, 11, 4, 12, 0);

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: "开会",
    taskDate: "2026-12-04",
    scheduledTime: "09:00",
    completed: false,
    reminderEnabled: true,
    notified: false,
    snoozedUntil: null,
    sortOrder: 0,
    createdAt: 1,
    updatedAt: 1,
    completedAt: null,
    ...overrides,
  };
}

const first = makeTask({ id: 1, title: "第一项", scheduledTime: "09:00" });
const second = makeTask({ id: 2, title: "第二项", scheduledTime: "09:00" });
const untimed = makeTask({ id: 3, title: "无时间", scheduledTime: null });

function setup(tasks: Task[], overrides: Record<string, unknown> = {}) {
  const props = {
    tasks,
    displayDate: "2026-12-04",
    todayKey: "2026-12-04",
    now,
    loading: false,
    onToggle: vi.fn(),
    onUpdate: vi.fn().mockResolvedValue(true),
    onDelete: vi.fn().mockResolvedValue(true),
    onSnooze: vi.fn().mockResolvedValue(undefined),
    onReorder: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  const utils = render(<TaskList {...props} />);
  return {
    ...utils,
    props,
    rows: () =>
      utils.container.querySelectorAll<HTMLLIElement>(`li.${rowStyles.taskRow}`),
  };
}

describe("TaskList", () => {
  it("shows a loading state before the first page arrives", () => {
    setup([], { loading: true });
    expect(screen.getByText("载入中…")).not.toBeNull();
  });

  it("shows an empty state for today and for other days", () => {
    const today = setup([]);
    expect(screen.getByText("今天还没有任务")).not.toBeNull();
    expect(screen.getByText("在上方输入，例如 09:30 整理需求")).not.toBeNull();
    today.unmount();

    setup([], { displayDate: "2026-12-03" });
    expect(screen.getByText("这一天没有任务")).not.toBeNull();
  });

  it("only allows dragging within the same time group", () => {
    const { rows } = setup([first, second, untimed]);
    const [rowA, rowB, rowC] = rows();

    expect(rowA.getAttribute("draggable")).toBe("true");
    expect(rowB.getAttribute("draggable")).toBe("true");
    expect(rowC.getAttribute("draggable")).toBe("false");
  });

  it("opens the editor and forwards save, delete and snooze", async () => {
    const { props, rows } = setup([first]);

    fireEvent.click(screen.getByTitle("编辑任务"));
    expect((screen.getByLabelText("任务名称") as HTMLInputElement).value).toBe(
      "第一项",
    );
    expect(rows()[0].getAttribute("draggable")).toBe("false");

    fireEvent.change(screen.getByLabelText("任务名称"), {
      target: { value: "改名" },
    });
    await act(async () => {
      fireEvent.submit(rows()[0].querySelector("form")!);
    });
    expect(props.onUpdate).toHaveBeenCalledWith(1, "改名", "09:00", true);

    // Saving closes the editor, so reopen it for the remaining actions.
    fireEvent.click(screen.getByTitle("编辑任务"));
    await act(async () => {
      fireEvent.click(screen.getByText("5 分钟"));
    });
    expect(props.onSnooze).toHaveBeenCalledWith(1, 5);

    fireEvent.click(screen.getByText("删除"));
    await act(async () => {
      fireEvent.click(screen.getByText("确认删除"));
    });
    expect(props.onDelete).toHaveBeenCalledWith(1);
  });

  it("closes the editor from its cancel button", () => {
    setup([first]);
    fireEvent.click(screen.getByTitle("编辑任务"));
    expect(screen.queryByLabelText("任务名称")).not.toBeNull();

    fireEvent.click(screen.getByText("取消"));
    expect(screen.queryByLabelText("任务名称")).toBeNull();
  });

  it("reorders a task within its time group", () => {
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn(),
    };
    const { props, rows } = setup([first, second, untimed]);
    const [rowA, rowB, rowC] = rows();

    fireEvent.dragStart(rowB, { dataTransfer });
    expect(rowB.className).toContain(rowStyles.dragging);

    fireEvent.dragOver(rowA, { dataTransfer });
    expect(rowA.className).toContain(rowStyles.dropTarget);
    expect(dataTransfer.dropEffect).toBe("move");

    fireEvent.drop(rowA, { dataTransfer });
    expect(props.onReorder).toHaveBeenCalledWith([2, 1]);

    expect(rows()[0].className).not.toContain(rowStyles.dragging);
    expect(rows()[0].className).not.toContain(rowStyles.dropTarget);
    expect(rowC.className).not.toContain(rowStyles.dropTarget);
  });

  it("ignores drags without a source, onto itself, or across time groups", () => {
    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      setData: vi.fn(),
    };
    const { props, rows } = setup([first, second, untimed]);
    const [rowA, , rowC] = rows();

    fireEvent.dragOver(rowA, { dataTransfer });
    fireEvent.drop(rowA, { dataTransfer });
    expect(props.onReorder).not.toHaveBeenCalled();

    fireEvent.dragStart(rowA, { dataTransfer });
    fireEvent.drop(rowA, { dataTransfer });
    expect(props.onReorder).not.toHaveBeenCalled();

    fireEvent.dragStart(rowA, { dataTransfer });
    fireEvent.dragOver(rowC, { dataTransfer });
    expect(rowC.className).not.toContain(rowStyles.dropTarget);
    fireEvent.drop(rowC, { dataTransfer });
    expect(props.onReorder).not.toHaveBeenCalled();

    fireEvent.dragEnd(rowA, { dataTransfer });
    expect(rowA.className).not.toContain(rowStyles.dragging);
  });

  it("toggles completion through the row check button", () => {
    const { props } = setup([first]);
    fireEvent.click(screen.getByLabelText("标记为完成"));
    expect(props.onToggle).toHaveBeenCalledWith(1, true);
  });
});
