import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Types that matter to people reading a release. Commit types such as chore,
// build, ci, test, and style are intentionally omitted so version bumps and
// tooling changes do not clutter the notes.
const SECTIONS = [
  { type: "feat", en: "Features", zh: "新功能" },
  { type: "fix", en: "Fixes", zh: "修复" },
  { type: "perf", en: "Performance", zh: "性能" },
  { type: "refactor", en: "Improvements", zh: "改进" },
  { type: "revert", en: "Reverts", zh: "回退" },
];

const BREAKING_TITLE = { en: "Breaking changes", zh: "破坏性变更" };
const EMPTY_MESSAGE = {
  en: "No user-visible changes in this release.",
  zh: "本次发布没有用户可见的改动。",
};
const COMPARE_LABEL = {
  en: "**Full changelog**: [View all commits]",
  zh: "**完整变更**：[查看全部提交]",
};

// Commits written before the bilingual convention existed have no Chinese
// line. These translations keep the Chinese section complete for them; a new
// commit carries its own `中文：...` line in the body instead.
export const LEGACY_ZH_SUBJECTS = new Map([
  ["preserve the compact bar's edge margin and geometry", "保留紧凑栏的边缘留白和几何位置"],
  ["fit the compact bar to its widest task", "让紧凑栏按最宽任务自适应宽度"],
  ["harden cargo discovery for tauri scripts", "加固 tauri 脚本中的 cargo 查找"],
  ["let tauri cli find cargo on a stale PATH", "让 tauri cli 在过期 PATH 上找到 cargo"],
  ["let the compact bar cross monitor seams", "让紧凑栏可以跨显示器接缝"],
  ["harden edge ball docking and input handling", "加固贴边球的停靠与输入处理"],
  ["move component styles to css modules", "把组件样式迁移到 CSS Modules"],
  ["move hide-to-tray into the panel context menu", "把隐藏到托盘移入面板右键菜单"],
  ["dock the compact bar as an edge ball", "把紧凑栏停靠为贴边球"],
  ["restore window drag over the grip icon", "恢复在握把图标上拖动窗口"],
  ["ignore src-tauri in Vite watcher", "让 Vite 监听忽略 src-tauri"],
  ["add compact task ticker mode", "新增紧凑任务滚动模式"],
  ["disable native window shadow to expose rounded corners", "关闭原生窗口阴影以显示圆角"],
  ["add daily-planner Windows desktop task panel", "新增 daily-planner Windows 桌面任务面板"],
]);

const HEADER_PATTERN =
  /^(?<type>[a-zA-Z]+)(?:\((?<scope>[^)]+)\))?(?<breaking>!)?:\s*(?<subject>.+)$/;
const BREAKING_FOOTER_PATTERN = /^BREAKING[ -]CHANGE:/m;
const CHINESE_LINE_PATTERN = /^\s*中文[：:]\s*(.+?)\s*$/m;

/**
 * Parses a Conventional Commit header and body into a release-note entry.
 * Returns null for commits that do not follow the convention. A `中文：...`
 * line in the body supplies the Chinese note; without it the English subject
 * is reused.
 */
export function parseCommit(header, body = "") {
  const match = HEADER_PATTERN.exec(header.trim());
  if (!match?.groups) {
    return null;
  }

  const chinese = CHINESE_LINE_PATTERN.exec(body);
  return {
    type: match.groups.type.toLowerCase(),
    scope: match.groups.scope ?? null,
    breaking:
      Boolean(match.groups.breaking) || BREAKING_FOOTER_PATTERN.test(body),
    subject: match.groups.subject.trim(),
    subjectZh: chinese ? chinese[1].trim() : null,
  };
}

function entrySubject(commit, language) {
  if (language === "zh") {
    return (
      commit.subjectZh ?? LEGACY_ZH_SUBJECTS.get(commit.subject) ?? commit.subject
    );
  }
  return commit.subject;
}

function formatEntry(commit, language) {
  const scope = commit.scope ? `**${commit.scope}**: ` : "";
  return `- ${scope}${entrySubject(commit, language)}`;
}

/**
 * Builds one language of the changelog, grouped by commit type, with breaking
 * changes listed first. `language` picks the headings and, for Chinese, the
 * translated subjects. `compareUrl` renders a link to the full commit range.
 */
export function formatReleaseNotes(
  commits,
  { language = "zh", compareUrl = null, headingLevel = 2 } = {},
) {
  const lang = language === "en" ? "en" : "zh";
  const level = Math.min(Math.max(headingLevel, 1), 6);
  const heading = (text) => `${"#".repeat(level)} ${text}`;
  const breaking = [];
  const grouped = new Map(SECTIONS.map((section) => [section.type, []]));

  for (const commit of commits) {
    if (commit.breaking) {
      breaking.push(commit);
      continue;
    }
    grouped.get(commit.type)?.push(commit);
  }

  const lines = [];
  if (breaking.length > 0) {
    lines.push(
      heading(BREAKING_TITLE[lang]),
      "",
      ...breaking.map((commit) => formatEntry(commit, lang)),
      "",
    );
  }
  for (const section of SECTIONS) {
    const entries = grouped.get(section.type);
    if (entries.length === 0) {
      continue;
    }
    lines.push(
      heading(section[lang]),
      "",
      ...entries.map((commit) => formatEntry(commit, lang)),
      "",
    );
  }

  if (lines.length === 0) {
    lines.push(EMPTY_MESSAGE[lang], "");
  }
  if (compareUrl) {
    lines.push(`${COMPARE_LABEL[lang]}(${compareUrl})`);
  }

  return lines.join("\n").trim();
}

/**
 * Builds the release body with an English section followed by a Chinese one.
 * The comparison link appears once at the end so it is not duplicated.
 */
export function formatBilingualReleaseNotes(commits, { compareUrl = null } = {}) {
  const lines = [
    "## English",
    "",
    formatReleaseNotes(commits, { language: "en", headingLevel: 3 }),
    "",
    "## 中文",
    "",
    formatReleaseNotes(commits, { language: "zh", headingLevel: 3 }),
  ];
  if (compareUrl) {
    lines.push(
      "",
      "---",
      "",
      `**完整变更 / Full changelog**：[查看全部提交 / View all commits](${compareUrl})`,
    );
  }
  return lines.join("\n").trim();
}

function readCommits(range) {
  let raw;
  try {
    raw = execFileSync(
      "git",
      ["log", "--no-merges", "--format=%s%x1f%b%x1e", range],
      { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
    );
  } catch (error) {
    throw new Error(`git log failed for "${range}"`, { cause: error });
  }

  return raw
    .split("\x1e")
    .map((record) => record.replace(/^\n+/, ""))
    .filter(Boolean)
    .map((record) => {
      const [header, ...body] = record.split("\x1f");
      return parseCommit(header, body.join("\x1f"));
    })
    .filter(Boolean);
}

function previousTag(tag) {
  try {
    return execFileSync(
      "git",
      ["describe", "--tags", "--abbrev=0", "--match", "v*", `${tag}^`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    ).trim();
  } catch {
    // The first release has no previous tag, so the whole history is used.
    return null;
  }
}

function parseArgs(argv) {
  const options = { tag: null, from: null, repo: null, output: null };

  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    const value = argv[index + 1];
    if (!option.startsWith("--") || value === undefined) {
      throw new Error(`Invalid option: ${option}`);
    }
    index += 1;

    switch (option) {
      case "--tag":
        options.tag = value;
        break;
      case "--from":
        options.from = value;
        break;
      case "--repo":
        options.repo = value;
        break;
      case "--output":
        options.output = value;
        break;
      default:
        throw new Error(`Unknown option: ${option}`);
    }
  }

  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const to = options.tag ?? "HEAD";
  const from =
    options.from ?? (options.tag ? previousTag(options.tag) : null);
  const commits = readCommits(from ? `${from}..${to}` : to);
  const compareUrl =
    options.repo && from
      ? `https://github.com/${options.repo}/compare/${from}...${to}`
      : null;
  const notes = `${formatBilingualReleaseNotes(commits, { compareUrl })}\n`;

  if (options.output) {
    writeFileSync(options.output, notes);
  } else {
    process.stdout.write(notes);
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
