import { describe, expect, it } from "vitest";
import { parseTaskInput } from "./parseTaskInput";

describe("parseTaskInput", () => {
  it("parses a leading 24-hour time", () => {
    expect(parseTaskInput("09:30 整理项目需求")).toEqual({
      title: "整理项目需求",
      time: "09:30",
    });
  });

  it("works without a space after the time", () => {
    expect(parseTaskInput("18:00开会")).toEqual({ title: "开会", time: "18:00" });
  });

  it("accepts full-width digits and colon", () => {
    expect(parseTaskInput("０９：３０ 写代码")).toEqual({
      title: "写代码",
      time: "09:30",
    });
  });

  it("applies the 下午 period", () => {
    expect(parseTaskInput("下午3点 开发新功能")).toEqual({
      title: "开发新功能",
      time: "15:00",
    });
  });

  it("parses Chinese hours, half hours and minutes", () => {
    expect(parseTaskInput("9点半 晨会")).toEqual({ title: "晨会", time: "09:30" });
    expect(parseTaskInput("晚上 8 点 15 分 健身")).toEqual({
      title: "健身",
      time: "20:15",
    });
  });

  it("keeps 上午 as-is", () => {
    expect(parseTaskInput("上午 9:00 站会")).toEqual({
      title: "站会",
      time: "09:00",
    });
  });

  it("treats text without a time as the title", () => {
    expect(parseTaskInput("整理桌面文件")).toEqual({
      title: "整理桌面文件",
      time: null,
    });
  });

  it("returns an empty title when only a time is entered", () => {
    expect(parseTaskInput("09:30")).toEqual({ title: "", time: "09:30" });
  });

  it("rejects out-of-range clock values", () => {
    expect(parseTaskInput("25:00 测试")).toEqual({
      title: "25:00 测试",
      time: null,
    });
  });

  it("does not treat a number inside a sentence as a time", () => {
    expect(parseTaskInput("给 3 个客户打电话")).toEqual({
      title: "给 3 个客户打电话",
      time: null,
    });
  });

  it("trims separator characters after the time", () => {
    expect(parseTaskInput("14:00，写周报")).toEqual({
      title: "写周报",
      time: "14:00",
    });
  });
});
