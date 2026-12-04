import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddTaskInput } from "./AddTaskInput";

type AddInput = {
  title: string;
  scheduledTime: string | null;
  reminderEnabled: boolean;
};

function setup(dateKey = "2026-12-04", todayKey = "2026-12-04") {
  const onAdd = vi.fn<(input: AddInput) => Promise<boolean>>();
  onAdd.mockResolvedValue(true);
  const utils = render(
    <AddTaskInput dateKey={dateKey} todayKey={todayKey} onAdd={onAdd} />,
  );
  const input = screen.getByLabelText("快速添加任务") as HTMLInputElement;
  const addButton = screen.getByLabelText("添加任务") as HTMLButtonElement;
  const bell = screen.getByLabelText("切换提醒") as HTMLButtonElement;
  return { ...utils, onAdd, input, addButton, bell };
}

async function submitWithEnter(input: HTMLInputElement) {
  await act(async () => {
    fireEvent.keyDown(input, { key: "Enter" });
  });
}

describe("AddTaskInput", () => {
  it("starts empty, with reminders disabled until a time exists", () => {
    const { addButton, bell, input } = setup();

    expect(input.value).toBe("");
    expect(addButton.disabled).toBe(true);
    expect(bell.disabled).toBe(true);
    expect(bell.getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText(/计划/)).toBeNull();
  });

  it("previews the parsed time and toggles the reminder", () => {
    const { bell, input } = setup();

    fireEvent.change(input, { target: { value: "09:30 开会" } });
    expect(screen.getByText("计划 09:30 · 会提醒")).not.toBeNull();
    expect(bell.disabled).toBe(false);
    expect(bell.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(bell);
    expect(screen.getByText("计划 09:30 · 不提醒")).not.toBeNull();
    expect(bell.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(bell);
    expect(bell.getAttribute("aria-pressed")).toBe("true");
  });

  it("adds a timed task on Enter and clears the field", async () => {
    const { input, onAdd } = setup();
    fireEvent.change(input, { target: { value: "09:30 开会" } });

    await submitWithEnter(input);

    expect(onAdd).toHaveBeenCalledWith({
      title: "开会",
      scheduledTime: "09:30",
      reminderEnabled: true,
    });
    await waitFor(() => expect(input.value).toBe(""));
    expect(document.activeElement).toBe(input);
  });

  it("adds an untimed task with reminders off", async () => {
    const { input, onAdd } = setup();
    fireEvent.change(input, { target: { value: "整理桌面" } });
    expect(screen.getByText("无计划时间")).not.toBeNull();

    await submitWithEnter(input);

    expect(onAdd).toHaveBeenCalledWith({
      title: "整理桌面",
      scheduledTime: null,
      reminderEnabled: false,
    });
  });

  it("does nothing when Enter is pressed with an empty title", async () => {
    const { input, onAdd } = setup();

    await submitWithEnter(input);

    expect(onAdd).not.toHaveBeenCalled();
  });

  it("does not submit while an IME composition is active", async () => {
    const { input, onAdd } = setup();
    fireEvent.change(input, { target: { value: "09:30 开会" } });

    fireEvent.keyDown(input, { key: "Enter", isComposing: true });

    await waitFor(() => expect(onAdd).not.toHaveBeenCalled());
  });

  it("clears the input on Escape", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "09:30 开会" } });

    fireEvent.keyDown(input, { key: "Escape" });

    expect(input.value).toBe("");
    expect(screen.queryByText(/计划/)).toBeNull();
  });

  it("submits from the add button and disables it while busy", async () => {
    const { addButton, input, onAdd } = setup();
    fireEvent.change(input, { target: { value: "09:30 开会" } });
    expect(addButton.disabled).toBe(false);

    let finish!: (value: boolean) => void;
    onAdd.mockReturnValue(
      new Promise<boolean>((resolve) => {
        finish = resolve;
      }),
    );
    fireEvent.click(addButton);
    expect(addButton.disabled).toBe(true);

    await act(async () => {
      finish(true);
    });
    await waitFor(() => expect(input.value).toBe(""));
  });

  it("keeps the text when the add is rejected", async () => {
    const { input, onAdd } = setup();
    onAdd.mockResolvedValue(false);
    fireEvent.change(input, { target: { value: "09:30 开会" } });

    await submitWithEnter(input);

    expect(input.value).toBe("09:30 开会");
    expect(screen.queryByText("操作失败，请稍后重试")).toBeNull();
  });

  it("shows an error and keeps the text when adding fails", async () => {
    const { input, onAdd } = setup();
    onAdd.mockRejectedValue(new Error("保存失败"));
    fireEvent.change(input, { target: { value: "09:30 开会" } });

    await submitWithEnter(input);

    expect(await screen.findByText("保存失败")).not.toBeNull();
    expect(input.value).toBe("09:30 开会");
  });

  it("asks for a name when only a time is typed", () => {
    const { addButton, input } = setup();
    fireEvent.change(input, { target: { value: "09:30" } });

    expect(screen.getByText("请输入任务名称")).not.toBeNull();
    expect(addButton.disabled).toBe(true);
  });

  it("shows the target date when adding to another day", () => {
    const { input } = setup("2026-12-03", "2026-12-04");
    fireEvent.change(input, { target: { value: "整理桌面" } });

    expect(screen.getByText("添加到 12月3日")).not.toBeNull();
  });

  it("resets the reminder toggle after a successful add", async () => {
    const { bell, input } = setup();
    fireEvent.change(input, { target: { value: "09:30 开会" } });
    fireEvent.click(bell);
    expect(bell.getAttribute("aria-pressed")).toBe("false");

    await submitWithEnter(input);

    await waitFor(() => expect(input.value).toBe(""));
    fireEvent.change(input, { target: { value: "10:00 复盘" } });
    expect(bell.getAttribute("aria-pressed")).toBe("true");
  });
});
