import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useNow } from "./useNow";

describe("useNow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 4, 10, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the current time and ticks on the interval", () => {
    const { result } = renderHook(() => useNow(1000));
    expect(result.current.getHours()).toBe(10);
    expect(result.current.getSeconds()).toBe(0);

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(result.current.getSeconds()).toBe(1);
  });

  it("uses a one-second interval by default", () => {
    const { result } = renderHook(() => useNow());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.getSeconds()).toBe(1);
  });

  it("clears the interval on unmount", () => {
    const clearInterval = vi.spyOn(window, "clearInterval");
    const { unmount } = renderHook(() => useNow(500));
    unmount();
    expect(clearInterval).toHaveBeenCalledTimes(1);
  });
});
