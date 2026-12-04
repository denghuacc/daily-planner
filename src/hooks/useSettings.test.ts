import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Settings } from "../types";
import { settingsApi } from "../lib/api";
import { useSettings } from "./useSettings";

// Spy on the exported API object: the hook looks methods up at call time, so
// spies replace the Tauri commands without mocking module resolution.
const api = {
  get: vi.spyOn(settingsApi, "get"),
  setTheme: vi.spyOn(settingsApi, "setTheme"),
  setOpacity: vi.spyOn(settingsApi, "setOpacity"),
  setAutoHeight: vi.spyOn(settingsApi, "setAutoHeight"),
  setAutostart: vi.spyOn(settingsApi, "setAutostart"),
};

const settings: Settings = {
  theme: "light",
  opacity: 0.92,
  autoHeight: true,
  autostart: false,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

beforeEach(() => {
  api.get.mockReset().mockResolvedValue(settings);
  api.setTheme.mockReset().mockResolvedValue(settings);
  api.setOpacity.mockReset().mockResolvedValue(settings);
  api.setAutoHeight.mockReset().mockResolvedValue(settings);
  api.setAutostart.mockReset().mockResolvedValue(settings);
});

describe("useSettings", () => {
  it("loads settings on mount", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.settings).toEqual(settings));
    expect(result.current.error).toBeNull();
  });

  it("reports load failures", async () => {
    api.get.mockRejectedValue(new Error("数据库错误"));
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.error).toBe("数据库错误"));
    expect(result.current.settings).toBeNull();
  });

  it("applies the theme from the backend response", async () => {
    const dark = { ...settings, theme: "dark" as const };
    api.setTheme.mockResolvedValue(dark);
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.settings).toEqual(settings));

    await act(async () => {
      await result.current.setTheme("dark");
    });
    expect(api.setTheme).toHaveBeenCalledWith("dark");
    expect(result.current.settings).toEqual(dark);
    expect(result.current.error).toBeNull();
  });

  it("reports theme failures without reloading", async () => {
    api.setTheme.mockRejectedValue(new Error("主题保存失败"));
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.settings).toEqual(settings));
    const getCalls = api.get.mock.calls.length;

    await act(async () => {
      await result.current.setTheme("dark");
    });
    expect(result.current.error).toBe("主题保存失败");
    expect(api.get).toHaveBeenCalledTimes(getCalls);
  });

  it("keeps the local opacity because the response is ignored", async () => {
    api.setOpacity.mockResolvedValue(settings);
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.settings).toEqual(settings));

    await act(async () => {
      await result.current.setOpacity(0.75);
    });
    expect(api.setOpacity).toHaveBeenCalledWith(0.75);
    expect(result.current.settings?.opacity).toBe(0.75);
    expect(result.current.error).toBeNull();
  });

  it("applies auto-height and autostart from the backend", async () => {
    api.setAutoHeight.mockResolvedValue({ ...settings, autoHeight: false });
    api.setAutostart.mockResolvedValue({ ...settings, autostart: true });
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.settings).toEqual(settings));

    await act(async () => {
      await result.current.setAutoHeight(false);
    });
    expect(result.current.settings?.autoHeight).toBe(false);

    await act(async () => {
      await result.current.setAutostart(true);
    });
    expect(result.current.settings?.autostart).toBe(true);
  });

  it("reloads after a failed opacity save", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.settings).toEqual(settings));

    api.setOpacity.mockRejectedValue(new Error("透明度保存失败"));
    api.get.mockRejectedValue(new Error("重新载入失败"));
    await act(async () => {
      await result.current.setOpacity(0.75);
    });
    await waitFor(() => expect(result.current.error).toBe("重新载入失败"));
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("reloads after failed auto-height and autostart saves", async () => {
    const { result } = renderHook(() => useSettings());
    await waitFor(() => expect(result.current.settings).toEqual(settings));

    api.setAutoHeight.mockRejectedValue(new Error("高度保存失败"));
    api.get.mockRejectedValue(new Error("重新载入失败"));
    await act(async () => {
      await result.current.setAutoHeight(false);
    });
    await waitFor(() => expect(result.current.error).toBe("重新载入失败"));

    api.setAutostart.mockRejectedValue(new Error("启动项保存失败"));
    await act(async () => {
      await result.current.setAutostart(true);
    });
    await waitFor(() => expect(result.current.error).toBe("重新载入失败"));
  });

  it("handles setters called before the initial load finishes", async () => {
    const pending = deferred<Settings>();
    api.get.mockReturnValue(pending.promise);
    api.setTheme.mockResolvedValue({ ...settings, theme: "dark" });
    api.setOpacity.mockResolvedValue(settings);
    api.setAutoHeight.mockResolvedValue({ ...settings, autoHeight: false });
    api.setAutostart.mockResolvedValue({ ...settings, autostart: true });

    const { result } = renderHook(() => useSettings());
    await act(async () => {
      await Promise.all([
        result.current.setTheme("dark"),
        result.current.setOpacity(0.5),
        result.current.setAutoHeight(false),
        result.current.setAutostart(true),
      ]);
      pending.resolve(settings);
    });

    await waitFor(() => expect(result.current.settings).toEqual(settings));
    expect(result.current.error).toBeNull();
  });
});
