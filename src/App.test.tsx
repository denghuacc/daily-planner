import { listen } from "@tauri-apps/api/event";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import styles from "./App.module.css";
import edgeBallStyles from "./components/EdgeBall.module.css";
import { settingsApi, tasksApi, windowApi } from "./lib/api";
import type { Settings, Task } from "./types";

vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));

const listenMock = vi.mocked(listen);
const handlers = new Map<string, (event: { payload: unknown }) => void>();
const unlisten = vi.fn();

const api = {
  list: vi.spyOn(tasksApi, "list"),
  create: vi.spyOn(tasksApi, "create"),
  update: vi.spyOn(tasksApi, "update"),
  setCompleted: vi.spyOn(tasksApi, "setCompleted"),
  remove: vi.spyOn(tasksApi, "remove"),
  reorder: vi.spyOn(tasksApi, "reorder"),
  snooze: vi.spyOn(tasksApi, "snooze"),
  getSettings: vi.spyOn(settingsApi, "get"),
  setTheme: vi.spyOn(settingsApi, "setTheme"),
  setOpacity: vi.spyOn(settingsApi, "setOpacity"),
  setAutoHeight: vi.spyOn(settingsApi, "setAutoHeight"),
  setAutostart: vi.spyOn(settingsApi, "setAutostart"),
  setHeight: vi.spyOn(windowApi, "setHeight"),
  setWidth: vi.spyOn(windowApi, "setWidth"),
  setCompact: vi.spyOn(windowApi, "setCompact"),
  getWindowState: vi.spyOn(windowApi, "getWindowState"),
  hideToTray: vi.spyOn(windowApi, "hideToTray"),
  quit: vi.spyOn(windowApi, "quit"),
};

let observers: ResizeObserverMock[] = [];

class ResizeObserverMock {
  disconnect = vi.fn();

  constructor(public callback: ResizeObserverCallback) {
    observers.push(this);
  }

  observe() {}

  unobserve() {}
}

const settings: Settings = {
  theme: "light",
  opacity: 0.92,
  autoHeight: false,
  autostart: false,
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: "待办",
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

async function renderApp() {
  let utils: ReturnType<typeof render> | undefined;
  await act(async () => {
    utils = render(<App />);
  });
  return utils!;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 4, 10, 0, 0));
  handlers.clear();
  unlisten.mockClear();
  observers = [];
  vi.stubGlobal("ResizeObserver", ResizeObserverMock);

  api.list.mockReset().mockResolvedValue([]);
  api.create.mockReset().mockResolvedValue(makeTask());
  api.update.mockReset().mockResolvedValue(makeTask());
  api.setCompleted.mockReset().mockResolvedValue(makeTask());
  api.remove.mockReset().mockResolvedValue(undefined);
  api.reorder.mockReset().mockResolvedValue(undefined);
  api.snooze.mockReset().mockResolvedValue(makeTask());
  api.getSettings.mockReset().mockResolvedValue(settings);
  api.setTheme.mockReset().mockResolvedValue(settings);
  api.setOpacity.mockReset().mockResolvedValue(settings);
  api.setAutoHeight.mockReset().mockResolvedValue(settings);
  api.setAutostart.mockReset().mockResolvedValue(settings);
  api.setHeight.mockReset().mockResolvedValue(undefined);
  api.setWidth.mockReset().mockResolvedValue(undefined);
  api.setCompact.mockReset().mockResolvedValue(undefined);
  api.getWindowState
    .mockReset()
    .mockResolvedValue({ compact: false, dockEdge: null });
  api.hideToTray.mockReset().mockResolvedValue(undefined);
  api.quit.mockReset().mockResolvedValue(undefined);

  listenMock.mockReset();
  listenMock.mockImplementation(async (event, handler) => {
    handlers.set(
      event,
      handler as unknown as (event: { payload: unknown }) => void,
    );
    return unlisten;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("App", () => {
  it("renders the selected day, progress and tasks", async () => {
    api.list.mockResolvedValue([
      makeTask({ id: 1, title: "待办" }),
      makeTask({ id: 2, title: "已完成", completed: true }),
    ]);
    api.getSettings.mockResolvedValue({
      ...settings,
      theme: "dark",
      opacity: 0.8,
    });

    await renderApp();

    expect(screen.getByTitle("切换日期").textContent).toMatch(/2026年12月4日/);
    expect(screen.getByTitle("完成进度").textContent).toBe("1/2 完成");
    expect(screen.getByText("待办")).not.toBeNull();
    expect(screen.getByText("已完成")).not.toBeNull();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(
      document.documentElement.style.getPropertyValue("--window-alpha"),
    ).toBe("0.8");
  });

  it("switches between the date panel and settings panel", async () => {
    await renderApp();

    fireEvent.click(screen.getByTitle("切换日期"));
    expect(document.querySelector('input[type="date"]')).not.toBeNull();

    fireEvent.click(screen.getByLabelText("设置"));
    expect(screen.queryByText("退出应用")).not.toBeNull();
    expect(document.querySelector('input[type="date"]')).toBeNull();

    fireEvent.click(screen.getByText("深色"));
    expect(api.setTheme).toHaveBeenCalledWith("dark");

    fireEvent.change(screen.getByLabelText(/透明度/), {
      target: { value: "70" },
    });
    expect(api.setOpacity).toHaveBeenCalledWith(0.7);

    fireEvent.click(screen.getByLabelText("高度自适应"));
    expect(api.setAutoHeight).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByLabelText("开机启动"));
    expect(api.setAutostart).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByText("退出应用"));
    expect(api.quit).toHaveBeenCalledTimes(1);
  });

  it("closes the date panel when opening settings", async () => {
    await renderApp();

    fireEvent.click(screen.getByTitle("切换日期"));
    expect(document.querySelector('input[type="date"]')).not.toBeNull();

    fireEvent.click(screen.getByLabelText("设置"));
    expect(document.querySelector('input[type="date"]')).toBeNull();
  });

  it("hides to the tray from the right-click panel menu", async () => {
    await renderApp();

    fireEvent.contextMenu(document.querySelector(`.${styles.panel}`)!, {
      clientX: 40,
      clientY: 60,
    });
    expect(screen.getByRole("menu", { name: "面板菜单" })).not.toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "隐藏到系统托盘" }));
    expect(api.hideToTray).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens the panel menu from the compact bar", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("最小化面板"));
    await act(async () => {});

    // The compact bar has no panel element; its context menu bubbles to the
    // app root, which owns the handler in both window modes.
    fireEvent.contextMenu(screen.getByLabelText("展开面板"), {
      clientX: 40,
      clientY: 20,
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "隐藏到系统托盘" }));

    expect(api.hideToTray).toHaveBeenCalledTimes(1);
  });

  it("closes the panel menu on escape and outside pointer presses", async () => {
    const { unmount } = await renderApp();
    const panel = document.querySelector(`.${styles.panel}`)!;

    fireEvent.contextMenu(panel);
    fireEvent.contextMenu(screen.getByRole("menu"));
    expect(screen.getByRole("menu")).not.toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.contextMenu(panel);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).toBeNull();

    // Unmount with the menu open so its listeners are detached.
    fireEvent.contextMenu(panel);
    unmount();
  });

  it("leaves the native menu to text inputs", async () => {
    await renderApp();

    fireEvent.contextMenu(document.querySelector("input")!);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("minimizes to the ticker and expands back to the panel", async () => {
    api.list.mockResolvedValue([makeTask({ id: 5, title: "写周报" })]);
    await renderApp();
    expect(screen.getByTitle("切换日期")).not.toBeNull();

    fireEvent.click(screen.getByLabelText("最小化面板"));
    expect(api.setCompact).toHaveBeenCalledWith(true);
    expect(screen.queryByTitle("切换日期")).toBeNull();

    await act(async () => {});
    expect(screen.getByLabelText("展开面板")).not.toBeNull();
    // The hidden measuring row repeats the visible task's text.
    expect(screen.getAllByText("写周报")).not.toHaveLength(0);

    fireEvent.click(screen.getByLabelText("展开面板"));
    expect(api.setCompact).toHaveBeenCalledWith(false);
    expect(screen.queryByLabelText("展开面板")).toBeNull();
    expect(screen.getByTitle("切换日期")).not.toBeNull();
  });

  it("swaps the mini bar for the edge ball while docked", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("最小化面板"));
    await act(async () => {});
    expect(screen.getByLabelText("展开面板")).not.toBeNull();

    act(() => {
      handlers.get("compact-docked")!({ payload: "top" });
    });
    expect(screen.queryByTitle("点击展开任务条，拖出可移动")).toBeNull();
    expect(screen.getByLabelText("展开面板")).not.toBeNull();

    act(() => {
      handlers.get("compact-docked")!({ payload: "right" });
    });
    expect(screen.getByTitle("点击展开任务条，拖出可移动")).not.toBeNull();
    expect(screen.queryByLabelText("展开面板")).toBeNull();
    expect(
      document.querySelector(
        `.${edgeBallStyles.ballApp}.${edgeBallStyles.right}`,
      ),
    ).not.toBeNull();

    act(() => {
      handlers.get("compact-undocked")!({ payload: null });
    });
    expect(screen.queryByTitle("点击展开任务条，拖出可移动")).toBeNull();
    expect(screen.getByLabelText("展开面板")).not.toBeNull();
  });

  it("restores the docked ball after a webview reload", async () => {
    api.getWindowState.mockResolvedValue({ compact: true, dockEdge: "left" });
    await renderApp();

    expect(screen.getByLabelText("展开任务条")).not.toBeNull();
    expect(
      document.querySelector(
        `.${edgeBallStyles.ballApp}.${edgeBallStyles.left}`,
      ),
    ).not.toBeNull();
  });

  it("keeps the panel when the window state cannot be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    api.getWindowState.mockRejectedValue(new Error("no tauri"));
    await renderApp();

    expect(screen.getByTitle("切换日期")).not.toBeNull();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("closes the settings panel when minimizing", async () => {
    await renderApp();
    fireEvent.click(screen.getByLabelText("设置"));
    expect(screen.queryByText("退出应用")).not.toBeNull();

    fireEvent.click(screen.getByLabelText("最小化面板"));
    expect(screen.queryByText("退出应用")).toBeNull();
    expect(screen.getByLabelText("展开面板")).not.toBeNull();
    expect(api.setCompact).toHaveBeenCalledWith(true);

    await act(async () => {});
  });

  it("shows task errors first, then settings errors", async () => {
    api.list.mockRejectedValue(new Error("任务加载失败"));
    const app = await renderApp();
    expect(screen.getByText("任务加载失败")).not.toBeNull();
    app.unmount();

    api.list.mockResolvedValue([]);
    api.getSettings.mockRejectedValue(new Error("设置加载失败"));
    await renderApp();
    expect(screen.getByText("设置加载失败")).not.toBeNull();
  });

  it("keeps a browsed day selected when the date rolls over", async () => {
    await renderApp();
    fireEvent.click(screen.getByTitle("切换日期"));
    fireEvent.click(screen.getByLabelText("前一天"));
    expect(screen.getByText("历史")).not.toBeNull();

    await act(async () => {
      vi.setSystemTime(new Date(2026, 11, 5, 10, 0, 0));
      vi.advanceTimersByTime(1000);
    });
    await act(async () => {});

    expect(screen.getByText("历史")).not.toBeNull();
    expect(
      (document.querySelector('input[type="date"]') as HTMLInputElement).value,
    ).toBe("2026-12-03");
  });

  it("follows the new day when the user was viewing today", async () => {
    await renderApp();
    expect(screen.queryByText("历史")).toBeNull();

    await act(async () => {
      vi.setSystemTime(new Date(2026, 11, 5, 10, 30, 0));
      vi.advanceTimersByTime(1000);
    });
    await act(async () => {});

    expect(screen.getByTitle("当前时间").textContent).toBe("10:30");
    expect(screen.getByTitle("切换日期").textContent).toMatch(/2026年12月5日/);
    expect(screen.queryByText("历史")).toBeNull();
  });

  it("fits the window height while auto height is on", async () => {
    api.getSettings.mockResolvedValue({ ...settings, autoHeight: true });
    const { unmount } = await renderApp();

    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(api.setHeight).toHaveBeenCalledWith(14);

    const observer = observers.at(-1)!;
    act(() => {
      observer.callback([], observer as unknown as ResizeObserver);
    });
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(api.setHeight).toHaveBeenCalledTimes(2);

    unmount();
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(100);
    });
    expect(api.setHeight).toHaveBeenCalledTimes(2);
  });

  it("does not set the height while auto height is off", async () => {
    await renderApp();
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(api.setHeight).not.toHaveBeenCalled();
  });

  it("reloads when the backend emits change events", async () => {
    const { unmount } = await renderApp();
    expect(handlers.has("tasks-changed")).toBe(true);
    expect(handlers.has("settings-changed")).toBe(true);

    api.list.mockClear();
    api.getSettings.mockClear();
    act(() => {
      handlers.get("tasks-changed")!({ payload: undefined });
      handlers.get("settings-changed")!({ payload: undefined });
    });
    await act(async () => {});
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(api.getSettings).toHaveBeenCalledTimes(1);

    unmount();
    expect(unlisten).toHaveBeenCalledTimes(4);
  });

  it("ignores event bridge failures and late registrations", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    listenMock.mockRejectedValue(new Error("no tauri"));
    const failed = await renderApp();
    failed.unmount();

    const resolvers: Array<(fn: () => void) => void> = [];
    listenMock.mockImplementation(
      () =>
        new Promise<() => void>((resolve) => {
          resolvers.push(resolve);
        }),
    );
    const late = await renderApp();
    late.unmount();
    await act(async () => {
      resolvers.forEach((resolve) => resolve(unlisten));
    });
    expect(unlisten).toHaveBeenCalledTimes(4);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("hides the settings panel while settings are unavailable", async () => {
    api.getSettings.mockReturnValue(new Promise<Settings>(() => {}));
    await renderApp();

    fireEvent.click(screen.getByLabelText("设置"));
    expect(screen.queryByText("退出应用")).toBeNull();

    fireEvent.click(screen.getByLabelText("设置"));
    expect(screen.queryByText("高度自适应")).toBeNull();
  });
});
