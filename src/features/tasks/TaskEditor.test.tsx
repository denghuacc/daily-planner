import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Task } from "../../types";
import { TaskEditor } from "./TaskEditor";

const now = new Date(2026, 11, 4, 12, 0);

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: "开会",
    taskDate: "2026-12-04",
    scheduledTime: "09:30",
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

function renderEditor(task: Task = makeTask()) {
  const props = {
    task,
    now,
    onSave: vi.fn().mockResolvedValue(true),
    onDelete: vi.fn().mockResolvedValue(true),
    onSnooze: vi.fn().mockResolvedValue(undefined),
    onClose: vi.fn(),
  };
  const utils = render(<TaskEditor {...props} />);
  return {
    ...utils,
    props,
    form: utils.container.querySelector("form")!,
    title: screen.getByLabelText("任务名称") as HTMLInputElement,
    time: screen.getByLabelText("时间") as HTMLInputElement,
    reminder: screen.getByLabelText("提醒") as HTMLInputElement,
  };
}

describe("TaskEditor", () => {
  it.each<[Task, string]>([
    [makeTask({ completed: true }), "已完成的任务不会再提醒"],
    [makeTask({ scheduledTime: null }), "设置计划时间后可开启提醒"],
    [makeTask({ reminderEnabled: false }), "提醒已关闭"],
    [makeTask({ notified: true }), "提醒已发送"],
    [makeTask(), "将在 09:30 提醒"],
  ])("describes the reminder status (%#)", (task, status) => {
    const { getByText } = renderEditor(task);
    expect(getByText(status)).not.toBeNull();
  });

  it("shows the snooze time when a reminder was postponed", () => {
    const { getByText } = renderEditor(
      makeTask({ snoozedUntil: now.getTime() + 5 * 60_000 }),
    );
    expect(getByText("已延后至 12:05")).not.toBeNull();
  });

  it("saves a trimmed title and closes on success", async () => {
    const { form, title, props } = renderEditor();
    fireEvent.change(title, { target: { value: "  新标题 " } });

    await act(async () => {
      fireEvent.submit(form);
    });

    expect(props.onSave).toHaveBeenCalledWith("新标题", "09:30", true);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("rejects an empty title without saving", async () => {
    const { form, title, props } = renderEditor();
    fireEvent.change(title, { target: { value: "   " } });

    await act(async () => {
      fireEvent.submit(form);
    });

    expect(screen.getByText("任务名称不能为空")).not.toBeNull();
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it("shows a save error and stays open when saving fails", async () => {
    const { form, props } = renderEditor();
    props.onSave.mockResolvedValue(false);

    await act(async () => {
      fireEvent.submit(form);
    });

    expect(screen.getByText("保存失败，请重试")).not.toBeNull();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("clears the time and reminder when the time is removed", async () => {
    const { form, time, reminder, props } = renderEditor();

    fireEvent.change(time, { target: { value: "" } });
    expect(time.value).toBe("");
    expect(reminder.disabled).toBe(true);
    expect(reminder.checked).toBe(false);

    await act(async () => {
      fireEvent.submit(form);
    });
    expect(props.onSave).toHaveBeenCalledWith("开会", null, false);
  });

  it("enables the reminder when a time is added", async () => {
    const { form, time, reminder, props } = renderEditor(
      makeTask({ scheduledTime: null, reminderEnabled: false }),
    );

    fireEvent.change(time, { target: { value: "14:30" } });
    expect(reminder.disabled).toBe(false);
    fireEvent.click(reminder);
    expect(reminder.checked).toBe(true);

    await act(async () => {
      fireEvent.submit(form);
    });
    expect(props.onSave).toHaveBeenCalledWith("开会", "14:30", true);
  });

  it("snoozes by five or ten minutes", async () => {
    const { props } = renderEditor();

    await act(async () => {
      fireEvent.click(screen.getByText("5 分钟"));
    });
    expect(props.onSnooze).toHaveBeenCalledWith(5);

    await act(async () => {
      fireEvent.click(screen.getByText("10 分钟"));
    });
    expect(props.onSnooze).toHaveBeenCalledWith(10);
  });

  it("hides snooze for completed, reminder-off or past-day tasks", () => {
    const completed = renderEditor(makeTask({ completed: true }));
    expect(screen.queryByText("5 分钟")).toBeNull();
    completed.unmount();

    const muted = renderEditor(makeTask({ reminderEnabled: false }));
    expect(screen.queryByText("5 分钟")).toBeNull();
    muted.unmount();

    renderEditor(makeTask({ taskDate: "2026-12-03" }));
    expect(screen.queryByText("5 分钟")).toBeNull();
  });

  it("requires a second click to delete", async () => {
    const { props } = renderEditor();

    fireEvent.click(screen.getByText("删除"));
    expect(screen.getByText("确认删除")).not.toBeNull();
    expect(props.onDelete).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByText("确认删除"));
    });
    expect(props.onDelete).toHaveBeenCalledTimes(1);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it("reports a failed delete and resets the confirmation", async () => {
    const { props } = renderEditor();
    props.onDelete.mockResolvedValue(false);

    fireEvent.click(screen.getByText("删除"));
    await act(async () => {
      fireEvent.click(screen.getByText("确认删除"));
    });

    expect(screen.getByText("删除失败，请重试")).not.toBeNull();
    expect(screen.getByText("删除")).not.toBeNull();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it("closes on cancel and Escape, but not while composing", () => {
    const { form, props } = renderEditor();

    fireEvent.click(screen.getByText("取消"));
    expect(props.onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(form, { key: "Escape", isComposing: true });
    expect(props.onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(form, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("resets fields only when a different task opens", () => {
    const first = makeTask();
    const { rerender, title, props } = renderEditor(first);
    fireEvent.change(title, { target: { value: "编辑中" } });

    rerender(<TaskEditor {...props} task={makeTask({ id: 2, title: "第二个" })} />);
    expect((screen.getByLabelText("任务名称") as HTMLInputElement).value).toBe(
      "第二个",
    );

    rerender(
      <TaskEditor
        {...props}
        task={makeTask({ id: 2, title: "后台刷新" })}
      />,
    );
    expect((screen.getByLabelText("任务名称") as HTMLInputElement).value).toBe(
      "第二个",
    );
  });
});
