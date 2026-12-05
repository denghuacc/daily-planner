import { invoke } from "@tauri-apps/api/core";
import type { NewTask, Settings, Task, Theme } from "../types";

export const tasksApi = {
  list(date: string): Promise<Task[]> {
    return invoke("list_tasks", { date });
  },
  create(input: NewTask): Promise<Task> {
    return invoke("create_task", { input });
  },
  update(
    id: number,
    title: string,
    scheduledTime: string | null,
    reminderEnabled: boolean,
  ): Promise<Task> {
    return invoke("update_task", { id, title, scheduledTime, reminderEnabled });
  },
  setCompleted(id: number, completed: boolean): Promise<Task> {
    return invoke("toggle_task", { id, completed });
  },
  remove(id: number): Promise<void> {
    return invoke("delete_task", { id });
  },
  reorder(date: string, ids: number[]): Promise<void> {
    return invoke("reorder_tasks", { date, ids });
  },
  snooze(id: number, minutes: number): Promise<Task> {
    return invoke("snooze_reminder", { id, minutes });
  },
};

export const settingsApi = {
  get(): Promise<Settings> {
    return invoke("get_settings");
  },
  setTheme(theme: Theme): Promise<Settings> {
    return invoke("set_theme", { theme });
  },
  setOpacity(opacity: number): Promise<Settings> {
    return invoke("set_opacity", { opacity });
  },
  setAutoHeight(enabled: boolean): Promise<Settings> {
    return invoke("set_auto_height", { enabled });
  },
  setAutostart(enabled: boolean): Promise<Settings> {
    return invoke("set_autostart", { enabled });
  },
};

export const windowApi = {
  setHeight(height: number): Promise<void> {
    return invoke("set_window_height", { height });
  },
  setWidth(width: number): Promise<void> {
    return invoke("set_window_width", { width });
  },
  setCompact(compact: boolean): Promise<void> {
    return invoke("set_window_compact", { compact });
  },
  getWindowState(): Promise<{
    compact: boolean;
    dockEdge: "left" | "right" | null;
  }> {
    return invoke("get_window_state");
  },
  beginBallPull(): Promise<void> {
    return invoke("begin_ball_pull");
  },
  restoreDockedBar(): Promise<void> {
    return invoke("restore_docked_bar");
  },
  hideToTray(): Promise<void> {
    return invoke("hide_to_tray");
  },
  quit(): Promise<void> {
    return invoke("quit_app");
  },
};
