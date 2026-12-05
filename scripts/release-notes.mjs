import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Types that matter to people reading a release. Commit types such as chore,
// build, ci, test, and style are intentionally omitted so version bumps and
// tooling changes do not clutter the notes.
const SECTIONS = [
  ["feat", "新功能"],
  ["fix", "修复"],
  ["perf", "性能"],
  ["refactor", "改进"],
  ["revert", "回退"],
];

const HEADER_PATTERN =
  /^(?<type>[a-zA-Z]+)(?:\((?<scope>[^)]+)\))?(?<breaking>!)?:\s*(?<subject>.+)$/;
const BREAKING_FOOTER_PATTERN = /^BREAKING[ -]CHANGE:/m;

/**
 * Parses a Conventional Commit header and body into a release-note entry.
 * Returns null for commits that do not follow the convention.
 */
export function parseCommit(header, body = "") {
  const match = HEADER_PATTERN.exec(header.trim());
  if (!match?.groups) {
    return null;
  }

  return {
    type: match.groups.type.toLowerCase(),
    scope: match.groups.scope ?? null,
    breaking:
      Boolean(match.groups.breaking) || BREAKING_FOOTER_PATTERN.test(body),
    subject: match.groups.subject.trim(),
  };
}

function formatEntry(commit) {
  const scope = commit.scope ? `**${commit.scope}**: ` : "";
  return `- ${scope}${commit.subject}`;
}

/**
 * Builds a Markdown changelog grouped by commit type, with breaking changes
 * listed first. `compareUrl` renders a link to the full commit range.
 */
export function formatReleaseNotes(commits, { compareUrl = null } = {}) {
  const breaking = [];
  const grouped = new Map(SECTIONS.map(([type]) => [type, []]));

  for (const commit of commits) {
    if (commit.breaking) {
      breaking.push(commit);
      continue;
    }
    grouped.get(commit.type)?.push(commit);
  }

  const lines = [];
  if (breaking.length > 0) {
    lines.push("## 破坏性变更", "", ...breaking.map(formatEntry), "");
  }
  for (const [type, title] of SECTIONS) {
    const entries = grouped.get(type);
    if (entries.length === 0) {
      continue;
    }
    lines.push(`## ${title}`, "", ...entries.map(formatEntry), "");
  }

  if (lines.length === 0) {
    lines.push("本次发布没有用户可见的改动。", "");
  }
  if (compareUrl) {
    lines.push(`**完整变更**：[查看全部提交](${compareUrl})`);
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
  const notes = `${formatReleaseNotes(commits, { compareUrl })}\n`;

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
