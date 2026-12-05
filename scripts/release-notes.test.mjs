import { describe, expect, it } from "vitest";
import { formatReleaseNotes, parseCommit } from "./release-notes.mjs";

describe("parseCommit", () => {
  it("parses a feature with a scope", () => {
    expect(parseCommit("feat(ui): add compact bar")).toEqual({
      type: "feat",
      scope: "ui",
      breaking: false,
      subject: "add compact bar",
    });
  });

  it("parses a fix without a scope", () => {
    expect(parseCommit("fix: preserve the edge margin")).toEqual({
      type: "fix",
      scope: null,
      breaking: false,
      subject: "preserve the edge margin",
    });
  });

  it("marks an exclamation mark as breaking", () => {
    expect(parseCommit("feat(api)!: drop the v1 endpoint")).toMatchObject({
      type: "feat",
      scope: "api",
      breaking: true,
    });
  });

  it("marks a BREAKING CHANGE footer as breaking", () => {
    expect(
      parseCommit("refactor: rework settings", "BREAKING CHANGE: keys moved"),
    ).toMatchObject({ breaking: true });
  });

  it("ignores commit headers that are not conventional", () => {
    expect(parseCommit("Merge pull request #12 from main")).toBeNull();
    expect(parseCommit("update readme")).toBeNull();
  });
});

describe("formatReleaseNotes", () => {
  it("groups entries by type and skips tooling commits", () => {
    const notes = formatReleaseNotes([
      parseCommit("chore: bump version to 0.1.3"),
      parseCommit("fix(ui): keep the bar visible"),
      parseCommit("feat: add reminder snooze"),
      parseCommit("docs: update readme"),
    ]);

    expect(notes).toBe(
      [
        "## 新功能",
        "",
        "- add reminder snooze",
        "",
        "## 修复",
        "",
        "- **ui**: keep the bar visible",
      ].join("\n"),
    );
  });

  it("lists breaking changes before regular sections", () => {
    const notes = formatReleaseNotes([
      parseCommit("feat!: change the settings file"),
      parseCommit("fix: stop the crash"),
    ]);

    expect(notes.indexOf("## 破坏性变更")).toBeLessThan(
      notes.indexOf("## 修复"),
    );
    expect(notes).toContain("- change the settings file");
    expect(notes).toContain("- stop the crash");
  });

  it("falls back to a neutral sentence when nothing is user visible", () => {
    const notes = formatReleaseNotes([
      parseCommit("chore: bump version"),
      parseCommit("ci: cache cargo"),
    ]);

    expect(notes).toBe("本次发布没有用户可见的改动。");
  });

  it("appends a compare link when one is provided", () => {
    const notes = formatReleaseNotes([parseCommit("fix: a bug")], {
      compareUrl: "https://github.com/owner/repo/compare/v0.1.1...v0.1.2",
    });

    expect(notes).toContain(
      "**完整变更**：[查看全部提交](https://github.com/owner/repo/compare/v0.1.1...v0.1.2)",
    );
  });
});
