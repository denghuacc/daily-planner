import { describe, expect, it, vi } from "vitest";
import { logError, toMessage } from "./errors";

describe("logError", () => {
  it("reports the failure to the console", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    logError(new Error("boom"));
    expect(spy).toHaveBeenCalledWith(expect.any(Error));
    spy.mockRestore();
  });
});

describe("toMessage", () => {
  it("returns a non-empty string as-is", () => {
    expect(toMessage("保存失败")).toBe("保存失败");
  });

  it("returns the message of an error", () => {
    expect(toMessage(new Error("数据库错误"))).toBe("数据库错误");
  });

  it("falls back for empty or unknown values", () => {
    expect(toMessage("   ")).toBe("操作失败，请稍后重试");
    expect(toMessage(new Error(""))).toBe("操作失败，请稍后重试");
    expect(toMessage(42)).toBe("操作失败，请稍后重试");
    expect(toMessage(null)).toBe("操作失败，请稍后重试");
  });
});
