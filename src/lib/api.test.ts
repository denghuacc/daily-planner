import { invoke } from "@tauri-apps/api/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { settingsApi, tasksApi, windowApi } from "./api";
import type { Settings, Task } from "../types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

const invokeMock = vi.mocked(invoke);

function respondWith<T>(value: T): void {
  invokeMock.mockResolvedValueOnce(value as never);
}

const task: Task = {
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
};

const settings: Settings = {
  theme: "light",
  opacity: 0.92,
  autoHeight: true,
  autostart: false,
};

beforeEach(() => {
  invokeMock.mockReset();
});

describe("tasksApi", () => {
  it("forwards every task command", async () => {
    respondWith([task]);
    await expect(tasksApi.list("2026-12-04")).resolves.toEqual([task]);
    expect(invokeMock).toHaveBeenLastCalledWith("list_tasks", { date: "2026-12-04" });

    respondWith(task);
    await tasksApi.create({
      taskDate: "2026-12-04",
      title: "开会",
      scheduledTime: "09:30",
      reminderEnabled: true,
    });
    expect(invokeMock).toHaveBeenLastCalledWith("create_task", {
      input: {
        taskDate: "2026-12-04",
        title: "开会",
        scheduledTime: "09:30",
        reminderEnabled: true,
      },
    });

    respondWith(task);
    await tasksApi.update(1, "改名", null, false);
    expect(invokeMock).toHaveBeenLastCalledWith("update_task", {
      id: 1,
      title: "改名",
      scheduledTime: null,
      reminderEnabled: false,
    });

    respondWith(task);
    await tasksApi.setCompleted(1, true);
    expect(invokeMock).toHaveBeenLastCalledWith("toggle_task", {
      id: 1,
      completed: true,
    });

    respondWith(undefined);
    await tasksApi.remove(1);
    expect(invokeMock).toHaveBeenLastCalledWith("delete_task", { id: 1 });

    respondWith(undefined);
    await tasksApi.reorder("2026-12-04", [2, 1]);
    expect(invokeMock).toHaveBeenLastCalledWith("reorder_tasks", {
      date: "2026-12-04",
      ids: [2, 1],
    });

    respondWith(task);
    await tasksApi.snooze(1, 5);
    expect(invokeMock).toHaveBeenLastCalledWith("snooze_reminder", {
      id: 1,
      minutes: 5,
    });
  });
});

describe("settingsApi", () => {
  it("forwards every settings command", async () => {
    respondWith(settings);
    await expect(settingsApi.get()).resolves.toEqual(settings);
    expect(invokeMock).toHaveBeenLastCalledWith("get_settings");

    respondWith({ ...settings, theme: "dark" });
    await settingsApi.setTheme("dark");
    expect(invokeMock).toHaveBeenLastCalledWith("set_theme", { theme: "dark" });

    respondWith({ ...settings, opacity: 0.8 });
    await settingsApi.setOpacity(0.8);
    expect(invokeMock).toHaveBeenLastCalledWith("set_opacity", { opacity: 0.8 });

    respondWith({ ...settings, autoHeight: false });
    await settingsApi.setAutoHeight(false);
    expect(invokeMock).toHaveBeenLastCalledWith("set_auto_height", {
      enabled: false,
    });

    respondWith({ ...settings, autostart: true });
    await settingsApi.setAutostart(true);
    expect(invokeMock).toHaveBeenLastCalledWith("set_autostart", {
      enabled: true,
    });
  });
});

describe("windowApi", () => {
  it("forwards every window command", async () => {
    respondWith(undefined);
    await windowApi.setHeight(420);
    expect(invokeMock).toHaveBeenLastCalledWith("set_window_height", {
      height: 420,
    });

    respondWith(undefined);
    await windowApi.setWidth(214);
    expect(invokeMock).toHaveBeenLastCalledWith("set_window_width", {
      width: 214,
    });

    respondWith(undefined);
    await windowApi.setCompact(true);
    expect(invokeMock).toHaveBeenLastCalledWith("set_window_compact", {
      compact: true,
    });

    respondWith({ compact: true, dockEdge: "right" });
    await expect(windowApi.getWindowState()).resolves.toEqual({
      compact: true,
      dockEdge: "right",
    });
    expect(invokeMock).toHaveBeenLastCalledWith("get_window_state");

    respondWith(undefined);
    await windowApi.beginBallPull();
    expect(invokeMock).toHaveBeenLastCalledWith("begin_ball_pull");

    respondWith(undefined);
    await windowApi.restoreDockedBar();
    expect(invokeMock).toHaveBeenLastCalledWith("restore_docked_bar");

    respondWith(undefined);
    await windowApi.hideToTray();
    expect(invokeMock).toHaveBeenLastCalledWith("hide_to_tray");

    respondWith(undefined);
    await windowApi.quit();
    expect(invokeMock).toHaveBeenLastCalledWith("quit_app");
  });
});
