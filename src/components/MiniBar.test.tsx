import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tasksApi, windowApi } from "../lib/api";
import shared from "../styles/shared.module.css";
import type { Task } from "../types";
import { MiniBar } from "./MiniBar";
import styles from "./MiniBar.module.css";

const api = {
  list: vi.spyOn(tasksApi, "list"),
  setWidth: vi.spyOn(windowApi, "setWidth"),
};
const todayKey = "2026-12-04";
const now = new Date(2026, 11, 4, 10, 0);

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: "写周报",
    taskDate: todayKey,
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

function renderMiniBar(overrides: Partial<Parameters<typeof MiniBar>[0]> = {}) {
  return render(
    <MiniBar todayKey={todayKey} now={now} onExpand={vi.fn()} {...overrides} />,
  );
}

async function flush() {
  await act(async () => {});
}

/** Text queries scoped to the visible bar: the hidden measuring rows repeat
 * the same task text. */
function visibleBar() {
  const bar = document.querySelector<HTMLElement>(
    `.${styles.miniBar}:not(.${styles.measureBar})`,
  );
  if (!bar) {
    throw new Error("visible mini bar not rendered");
  }
  return within(bar);
}

let rectSpy: { mockRestore: () => void } | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  api.list.mockReset().mockResolvedValue([]);
  api.setWidth.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  rectSpy?.mockRestore();
  rectSpy = undefined;
});

describe("MiniBar", () => {
  it("shows a loading message before any task arrives", () => {
    api.list.mockReturnValue(new Promise<Task[]>(() => {}));
    renderMiniBar();
    expect(visibleBar().getByText("载入中…")).not.toBeNull();
  });

  it("shows load errors", async () => {
    api.list.mockRejectedValue(new Error("任务加载失败"));
    renderMiniBar();
    await flush();
    expect(visibleBar().getByText("任务加载失败")).not.toBeNull();
  });

  it("shows an empty day with a drag handle", async () => {
    renderMiniBar();
    await flush();
    expect(visibleBar().getByText("今天没有任务")).not.toBeNull();
    expect(
      screen.getByTitle("拖动窗口").getAttribute("data-tauri-drag-region"),
    ).toBe("deep");
  });

  it("renders the current task with its time and no count", async () => {
    api.list.mockResolvedValue([makeTask()]);
    const { container } = renderMiniBar();
    await flush();

    expect(visibleBar().getByText("写周报")).not.toBeNull();
    expect(visibleBar().getByText("13:00")).not.toBeNull();
    expect(container.querySelector(`.${styles.miniCount}`)).toBeNull();
    expect(
      container.querySelector(`.${styles.miniTask}`)?.className,
    ).not.toContain(styles.completed);
  });

  it("omits the time when the task has none", async () => {
    api.list.mockResolvedValue([makeTask({ scheduledTime: null })]);
    const { container } = renderMiniBar();
    await flush();
    expect(container.querySelector(`.${styles.miniTime}`)).toBeNull();
  });

  it("marks completed tasks with a filled check", async () => {
    api.list.mockResolvedValue([makeTask({ completed: true })]);
    const { container } = renderMiniBar();
    await flush();

    expect(container.querySelector(`.${styles.miniTask}`)?.className).toContain(
      styles.completed,
    );
    const check = container.querySelector(`.${styles.miniCheck}`)!;
    expect(check.classList.contains(shared.checkChecked)).toBe(true);
    expect(check.querySelector("svg")).not.toBeNull();
  });

  it("marks overdue times as danger", async () => {
    api.list.mockResolvedValue([
      makeTask({ scheduledTime: "09:00", title: "晨会" }),
    ]);
    const { container } = renderMiniBar();
    await flush();
    expect(container.querySelector(`.${styles.miniTask}`)?.className).toContain(
      styles.overdue,
    );
  });

  it("shows the position while there is more than one task", async () => {
    api.list.mockResolvedValue([
      makeTask({ id: 1, title: "任务一" }),
      makeTask({ id: 2, title: "任务二" }),
      makeTask({ id: 3, title: "任务三" }),
    ]);
    renderMiniBar();
    await flush();
    expect(screen.getByText("1/3")).not.toBeNull();
  });

  it("cycles through tasks every four seconds and wraps", async () => {
    api.list.mockResolvedValue([
      makeTask({ id: 1, title: "任务一" }),
      makeTask({ id: 2, title: "任务二" }),
      makeTask({ id: 3, title: "任务三" }),
    ]);
    renderMiniBar();
    await flush();

    expect(visibleBar().getByText("任务一")).not.toBeNull();
    act(() => vi.advanceTimersByTime(4000));
    expect(visibleBar().getByText("任务二")).not.toBeNull();
    expect(screen.getByText("2/3")).not.toBeNull();
    act(() => vi.advanceTimersByTime(4000));
    expect(visibleBar().getByText("任务三")).not.toBeNull();
    act(() => vi.advanceTimersByTime(4000));
    expect(visibleBar().getByText("任务一")).not.toBeNull();
    expect(screen.getByText("1/3")).not.toBeNull();
  });

  it("pauses on hover and resumes when the pointer leaves", async () => {
    api.list.mockResolvedValue([
      makeTask({ id: 1, title: "任务一" }),
      makeTask({ id: 2, title: "任务二" }),
    ]);
    renderMiniBar();
    await flush();
    const stage = screen.getByLabelText("展开面板");

    fireEvent.mouseEnter(stage);
    act(() => vi.advanceTimersByTime(4000));
    expect(visibleBar().getByText("任务一")).not.toBeNull();

    fireEvent.mouseLeave(stage);
    act(() => vi.advanceTimersByTime(4000));
    expect(visibleBar().getByText("任务二")).not.toBeNull();
  });

  it("keeps the index safe when the task list shrinks", async () => {
    api.list.mockImplementation(async (date) =>
      date === "2026-12-05"
        ? [makeTask({ id: 9, title: "新的一天" })]
        : [
            makeTask({ id: 1, title: "任务一" }),
            makeTask({ id: 2, title: "任务二" }),
            makeTask({ id: 3, title: "任务三" }),
          ],
    );
    const onExpand = vi.fn();
    const { rerender } = render(
      <MiniBar todayKey={todayKey} now={now} onExpand={onExpand} />,
    );
    await flush();

    act(() => vi.advanceTimersByTime(8000));
    expect(visibleBar().getByText("任务三")).not.toBeNull();

    rerender(
      <MiniBar todayKey="2026-12-05" now={now} onExpand={onExpand} />,
    );
    await flush();
    expect(visibleBar().getByText("新的一天")).not.toBeNull();
    expect(visibleBar().queryByText("任务三")).toBeNull();
  });

  it("expands when the stage is clicked", async () => {
    const onExpand = vi.fn();
    renderMiniBar({ onExpand });
    await flush();

    fireEvent.click(screen.getByLabelText("展开面板"));
    expect(onExpand).toHaveBeenCalledTimes(1);
  });

  it("fits the window to the widest task", async () => {
    api.list.mockResolvedValue([
      makeTask({ id: 1, title: "短" }),
      makeTask({ id: 2, title: "更长的任务" }),
    ]);
    // Approximate text width; the mirror rows differ by title length.
    rectSpy = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        return { width: (this.textContent?.length ?? 0) * 10 } as DOMRect;
      });

    renderMiniBar();
    await flush();

    // "13:00" + "更长的任务" + "2/2" = 13 characters, plus the 14px chrome.
    expect(api.setWidth).toHaveBeenCalledWith(13 * 10 + 14);
  });

  it("keeps the fitted width while the ticker rotates", async () => {
    api.list.mockResolvedValue([
      makeTask({ id: 1, title: "任务一" }),
      makeTask({ id: 2, title: "任务二" }),
    ]);
    rectSpy = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockReturnValue({ width: 200 } as DOMRect);

    renderMiniBar();
    await flush();
    expect(api.setWidth).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(4000));
    expect(api.setWidth).toHaveBeenCalledTimes(1);
  });

  it("waits for the task list before fitting the window", () => {
    api.list.mockReturnValue(new Promise<Task[]>(() => {}));
    rectSpy = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockReturnValue({ width: 200 } as DOMRect);

    renderMiniBar();
    expect(api.setWidth).not.toHaveBeenCalled();
  });
});
