export interface ParsedTaskInput {
  title: string;
  /** 24-hour HH:MM, or null when the text has no leading time. */
  time: string | null;
}

const PERIOD = "(上午|早上|早晨|中午|下午|傍晚|晚上|夜里|凌晨)?";
const CLOCK_PATTERN = new RegExp(
  `^\\s*${PERIOD}\\s*(\\d{1,2})[:：](\\d{2})(?!\\d)`,
);
const CHINESE_PATTERN = new RegExp(
  `^\\s*${PERIOD}\\s*(\\d{1,2})\\s*[点时]\\s*(半|\\d{1,2}\\s*分?)?`,
);

const LEADING_SEPARATORS = /^[\s，,、;；:：]+/;

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * Rule-based parser for the quick-add field. Only a time at the start of the
 * text counts; everything after it is the task title.
 *
 * Accepted: `09:30 开会`, `9:30开会`, `下午3点 写代码`, `晚上 8 点 15 分 健身`,
 * `9点半 晨会`, full-width digits and colons. Chinese period words shift the
 * hour: 下午/傍晚/晚上/夜里 +12 when below 12; 中午 +12 up to 6 o'clock;
 * 凌晨 maps 12 to 0. Everything else stays 24-hour.
 */
export function parseTaskInput(raw: string): ParsedTaskInput {
  const normalized = normalizeInput(raw);
  const match = normalized.match(CLOCK_PATTERN) ?? normalized.match(CHINESE_PATTERN);
  if (!match) {
    return { title: raw.trim(), time: null };
  }

  const period = match[1];
  const hour = Number(match[2]);
  const minuteText = match[3];
  let minute = 0;
  if (minuteText !== undefined) {
    minute = minuteText.startsWith("半")
      ? 30
      : Number(minuteText.replace(/[^\d]/g, "") || "0");
  }

  const adjusted = adjustHour(hour, period);
  if (adjusted === null || adjusted > 23 || minute > 59) {
    return { title: raw.trim(), time: null };
  }

  const title = raw
    .slice(match[0].length)
    .replace(LEADING_SEPARATORS, "")
    .trim();

  return { title, time: `${pad(adjusted)}:${pad(minute)}` };
}

function adjustHour(hour: number, period: string | undefined): number | null {
  if (!Number.isInteger(hour) || hour < 0) {
    return null;
  }
  switch (period) {
    case "下午":
    case "傍晚":
    case "晚上":
    case "夜里":
      return hour < 12 ? hour + 12 : hour;
    case "中午":
      return hour <= 6 ? hour + 12 : hour;
    case "凌晨":
      return hour === 12 ? 0 : hour;
    default:
      return hour;
  }
}

/** Full-width digits and colons are 1:1 replacements, so indices stay aligned. */
function normalizeInput(value: string): string {
  return value
    .replace(/[０-９]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0xfee0),
    )
    .replace(/：/g, ":");
}
