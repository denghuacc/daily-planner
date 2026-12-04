import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../types";
import { tasksApi } from "../../lib/api";
import { useTasks } from "./useTasks";

// Spy on the exported API object: the hook looks methods up at call time, so
// spies replace the Tauri commands without mocking module resolution.
const api = {
  list: vi.spyOn(tasksApi, "list"),
  create: vi.spyOn(tasksApi, "create"),
  update: vi.spyOn(tasksApi, "update"),
  setCompleted: vi.spyOn(tasksApi, "setCompleted"),
  remove: vi.spyOn(tasksApi, "remove"),
  reorder: vi.spyOn(tasksApi, "reorder"),
  snooze: vi.spyOn(tasksApi, "snooze"),
};
const date = "2026-12-04";

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 1,
    title: "开会",
    taskDate: date,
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

beforeEach(() => {
  const task = makeTask();
  api.list.mockReset().mockResolvedValue([]);
  api.create.mockReset().mockResolvedValue(task);
  api.update.mockReset().mockResolvedValue(task);
  api.setCompleted.mockReset().mockResolvedValue(task);
  api.remove.mockReset().mockResolvedValue(undefined);
  api.reorder.mockReset().mockResolvedValue(undefined);
  api.snooze.mockReset().mockResolvedValue(task);
});

describe("useTasks", () => {
  it("loads tasks for the selected date", async () => {
    const task = makeTask();
    api.list.mockResolvedValue([task]);
    const { result } = renderHook(() => useTasks(date));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tasks).toEqual([task]);
    expect(result.current.error).toBeNull();
    expect(api.list).toHaveBeenCalledWith(date);
  });

  it("reports load failures and stops loading", async () => {
    api.list.mockRejectedValue(new Error("数据库错误"));
    const { result } = renderHook(() => useTasks(date));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("数据库错误");
    expect(result.current.tasks).toEqual([]);
  });

  it("ignores a stale response that resolves after a newer reload", async () => {
    const first = deferred<Task[]>();
    const second = deferred<Task[]>();
    api.list
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => useTasks(date));
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(1));

    let reloaded!: Promise<void>;
    act(() => {
      reloaded = result.current.reload();
    });
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(result.current.loading).toBe(true);

    const newer = makeTask({ id: 2, title: "新数据" });
    await act(async () => {
      second.resolve([newer]);
      await reloaded;
    });
    expect(result.current.tasks).toEqual([newer]);

    const older = makeTask({ id: 3, title: "旧数据" });
    await act(async () => {
      first.resolve([older]);
      await Promise.resolve();
    });
    expect(result.current.tasks).toEqual([newer]);
  });

  it("creates, updates, toggles, removes, reorders and snoozes", async () => {
    const task = makeTask();
    api.list.mockResolvedValue([task]);
    api.create.mockResolvedValue(task);
    api.update.mockResolvedValue(task);
    api.setCompleted.mockResolvedValue(task);
    api.remove.mockResolvedValue(undefined);
    api.reorder.mockResolvedValue(undefined);
    api.snooze.mockResolvedValue(task);

    const { result } = renderHook(() => useTasks(date));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let created = false;
    await act(async () => {
      created = await result.current.create({
        title: "写周报",
        scheduledTime: "10:00",
        reminderEnabled: true,
      });
    });
    expect(created).toBe(true);
    expect(api.create).toHaveBeenCalledWith({
      title: "写周报",
      scheduledTime: "10:00",
      reminderEnabled: true,
      taskDate: date,
    });

    let updated = false;
    await act(async () => {
      updated = await result.current.update(1, "改名", null, false);
    });
    expect(updated).toBe(true);
    expect(api.update).toHaveBeenCalledWith(1, "改名", null, false);

    await act(async () => {
      await result.current.toggle(1, true);
    });
    expect(api.setCompleted).toHaveBeenCalledWith(1, true);

    let removed = false;
    await act(async () => {
      removed = await result.current.remove(1);
    });
    expect(removed).toBe(true);
    expect(api.remove).toHaveBeenCalledWith(1);

    await act(async () => {
      await result.current.reorder([2, 1]);
    });
    expect(api.reorder).toHaveBeenCalledWith(date, [2, 1]);

    await act(async () => {
      await result.current.snooze(1, 5);
    });
    expect(api.snooze).toHaveBeenCalledWith(1, 5);
    expect(result.current.error).toBeNull();
  });

  it("returns false and records failures for each mutation", async () => {
    api.list.mockResolvedValue([]);
    api.create.mockRejectedValue(new Error("新增失败"));
    api.update.mockRejectedValue(new Error("更新失败"));
    api.setCompleted.mockRejectedValue(new Error("完成失败"));
    api.remove.mockRejectedValue(new Error("删除失败"));
    api.reorder.mockRejectedValue(new Error("排序失败"));
    api.snooze.mockRejectedValue(new Error("延后失败"));

    const { result } = renderHook(() => useTasks(date));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let created = true;
    await act(async () => {
      created = await result.current.create({
        title: "写周报",
        scheduledTime: null,
        reminderEnabled: false,
      });
    });
    expect(created).toBe(false);
    await waitFor(() => expect(result.current.error).toBe("新增失败"));

    let updated = true;
    await act(async () => {
      updated = await result.current.update(1, "改名", null, false);
    });
    expect(updated).toBe(false);
    await waitFor(() => expect(result.current.error).toBe("更新失败"));

    await act(async () => {
      await result.current.toggle(1, true);
    });
    await waitFor(() => expect(result.current.error).toBe("完成失败"));

    let removed = true;
    await act(async () => {
      removed = await result.current.remove(1);
    });
    expect(removed).toBe(false);
    await waitFor(() => expect(result.current.error).toBe("删除失败"));

    await act(async () => {
      await result.current.reorder([1]);
    });
    await waitFor(() => expect(result.current.error).toBe("排序失败"));

    await act(async () => {
      await result.current.snooze(1, 5);
    });
    await waitFor(() => expect(result.current.error).toBe("延后失败"));
  });
});
