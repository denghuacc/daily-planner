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
    expect(parseTaskInput("9点 喝水")).toEqual({ title: "喝水", time: "09:00" });
  });

  it("shifts every afternoon and evening period", () => {
    expect(parseTaskInput("傍晚6点 散步")).toEqual({ title: "散步", time: "18:00" });
    expect(parseTaskInput("夜里 11点 读书")).toEqual({
      title: "读书",
      time: "23:00",
    });
    expect(parseTaskInput("下午 15:00 复盘")).toEqual({
      title: "复盘",
      time: "15:00",
    });
  });

  it("shifts 中午 only up to six o'clock", () => {
    expect(parseTaskInput("中午 5点 午休")).toEqual({ title: "午休", time: "17:00" });
    expect(parseTaskInput("中午 8点 开会")).toEqual({ title: "开会", time: "08:00" });
  });

  it("maps 凌晨 midnight to zero and keeps other hours", () => {
    expect(parseTaskInput("凌晨 12点 睡觉")).toEqual({
      title: "睡觉",
      time: "00:00",
    });
    expect(parseTaskInput("凌晨 3点 赶飞机")).toEqual({
      title: "赶飞机",
      time: "03:00",
    });
  });

  it("keeps 上午 and 早上 as-is", () => {
    expect(parseTaskInput("上午 9:00 站会")).toEqual({
      title: "站会",
      time: "09:00",
    });
    expect(parseTaskInput("早上7点 跑步")).toEqual({ title: "跑步", time: "07:00" });
  });

  it("treats text without a time as the title", () => {
    expect(parseTaskInput("整理桌面文件")).toEqual({
      title: "整理桌面文件",
      time: null,
    });
  });

  it("returns an empty title when only a time is entered", () => {
    expect(parseTaskInput("09:30")).toEqual({ title: "", time: "09:30" });
    expect(parseTaskInput("09:30，")).toEqual({ title: "", time: "09:30" });
  });

  it("rejects out-of-range clock values", () => {
    expect(parseTaskInput("25:00 测试")).toEqual({
      title: "25:00 测试",
      time: null,
    });
    expect(parseTaskInput("10:99 测试")).toEqual({
      title: "10:99 测试",
      time: null,
    });
    expect(parseTaskInput("9点99分 测试")).toEqual({
      title: "9点99分 测试",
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
    expect(parseTaskInput("14:00 、; 写周报")).toEqual({
      title: "写周报",
      time: "14:00",
    });
  });

  it("accepts leading whitespace", () => {
    expect(parseTaskInput("  09:30 开会")).toEqual({ title: "开会", time: "09:30" });
  });
});
