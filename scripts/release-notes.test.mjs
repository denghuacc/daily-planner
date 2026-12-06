import { describe, expect, it } from "vitest";
import {
  formatBilingualReleaseNotes,
  formatReleaseNotes,
  parseCommit,
} from "./release-notes.mjs";

describe("parseCommit", () => {
  it("parses a feature with a scope", () => {
    expect(parseCommit("feat(ui): add compact bar")).toEqual({
      type: "feat",
      scope: "ui",
      breaking: false,
      subject: "add compact bar",
      subjectZh: null,
    });
  });

  it("parses a fix without a scope", () => {
    expect(parseCommit("fix: preserve the edge margin")).toEqual({
      type: "fix",
      scope: null,
      breaking: false,
      subject: "preserve the edge margin",
      subjectZh: null,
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

  it("reads the Chinese line from the body", () => {
    expect(
      parseCommit(
        "feat: add reminder snooze",
        "Explain why.\n\n中文：新增提醒推迟功能",
      ),
    ).toMatchObject({ subjectZh: "新增提醒推迟功能" });
  });

  it("accepts a half-width colon in the Chinese line", () => {
    expect(
      parseCommit("fix: stop the crash", "中文: 修复崩溃"),
    ).toMatchObject({ subjectZh: "修复崩溃" });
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

  it("writes English headings and subjects for the English version", () => {
    const notes = formatReleaseNotes(
      [parseCommit("feat: add reminder snooze", "中文：新增提醒推迟功能")],
      { language: "en" },
    );

    expect(notes).toBe(["## Features", "", "- add reminder snooze"].join("\n"));
    expect(notes).toContain("- add reminder snooze");
    expect(notes).not.toContain("新增提醒推迟功能");
  });

  it("prefers the Chinese line over the legacy translation table", () => {
    const notes = formatReleaseNotes(
      [
        parseCommit(
          "feat: fit the compact bar to its widest task",
          "中文：本次自定义译文",
        ),
      ],
      { language: "zh" },
    );

    expect(notes).toContain("- 本次自定义译文");
    expect(notes).not.toContain("让紧凑栏按最宽任务自适应宽度");
  });

  it("translates legacy commits from the built-in table", () => {
    const notes = formatReleaseNotes(
      [
        {
          type: "feat",
          scope: null,
          breaking: false,
          subject: "fit the compact bar to its widest task",
          subjectZh: null,
        },
      ],
      { language: "zh" },
    );

    expect(notes).toContain("- 让紧凑栏按最宽任务自适应宽度");
  });

  it("falls back to the English subject when no translation exists", () => {
    const notes = formatReleaseNotes([parseCommit("feat: add reminder snooze")], {
      language: "zh",
    });

    expect(notes).toContain("- add reminder snooze");
  });
});

describe("formatBilingualReleaseNotes", () => {
  it("puts the English and Chinese versions in one body", () => {
    const notes = formatBilingualReleaseNotes([
      parseCommit("feat: add reminder snooze", "中文：新增提醒推迟功能"),
      parseCommit("fix: stop the crash", "中文：修复崩溃"),
    ]);

    expect(notes).toContain("## English");
    expect(notes).toContain("### Features");
    expect(notes).toContain("- add reminder snooze");
    expect(notes).toContain("## 中文");
    expect(notes).toContain("### 新功能");
    expect(notes).toContain("- 新增提醒推迟功能");
    expect(notes).toContain("- 修复崩溃");
    expect(notes.indexOf("## English")).toBeLessThan(notes.indexOf("## 中文"));
  });

  it("renders the compare link once at the end", () => {
    const notes = formatBilingualReleaseNotes(
      [parseCommit("fix: a bug", "中文：修复缺陷")],
      { compareUrl: "https://github.com/owner/repo/compare/v0.1.1...v0.1.2" },
    );

    expect(notes.match(/compare\/v0\.1\.1\.\.\.v0\.1\.2/g)).toHaveLength(1);
    expect(notes).toContain("**完整变更 / Full changelog**");
  });
});
