import { useMemo, useRef, useState } from "react";
import { IconBell, IconBellOff, IconPlus } from "../../components/Icons";
import { parseTaskInput } from "../../lib/parseTaskInput";
import { toMessage } from "../../lib/errors";
import styles from "./AddTaskInput.module.css";

interface AddTaskInputProps {
  dateKey: string;
  todayKey: string;
  onAdd: (input: {
    title: string;
    scheduledTime: string | null;
    reminderEnabled: boolean;
  }) => Promise<boolean>;
}

export function AddTaskInput({ dateKey, todayKey, onAdd }: AddTaskInputProps) {
  const [text, setText] = useState("");
  const [reminder, setReminder] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseTaskInput(text), [text]);
  const hasTime = parsed.time !== null;
  const canSubmit = parsed.title.trim().length > 0 && !busy;

  async function submit() {
    if (!canSubmit) {
      return;
    }
    setBusy(true);
    try {
      const ok = await onAdd({
        title: parsed.title,
        scheduledTime: parsed.time,
        reminderEnabled: hasTime ? reminder : false,
      });
      if (ok) {
        setText("");
        setReminder(true);
        setError(null);
        inputRef.current?.focus();
      }
    } catch (err) {
      setError(toMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.addBlock}>
      <div className={styles.addRow}>
        <input
          ref={inputRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            }
            if (event.key === "Escape") {
              setText("");
            }
          }}
          placeholder="例如：09:30 整理需求"
          aria-label="快速添加任务"
          spellCheck={false}
        />
        <button
          type="button"
          className={
            hasTime && reminder
              ? `${styles.bellBtn} ${styles.bellBtnOn}`
              : styles.bellBtn
          }
          disabled={!hasTime}
          onClick={() => setReminder((value) => !value)}
          title={hasTime ? (reminder ? "提醒已开启" : "提醒已关闭") : "设置时间后可提醒"}
          aria-label="切换提醒"
          aria-pressed={hasTime && reminder}
        >
          {hasTime && reminder ? <IconBell size={14} /> : <IconBellOff size={14} />}
        </button>
        <button
          type="button"
          className={styles.addBtn}
          onClick={() => void submit()}
          disabled={!canSubmit}
          title="添加任务"
          aria-label="添加任务"
        >
          <IconPlus size={15} />
        </button>
      </div>
      {text.trim().length > 0 && (
        <div className={styles.addHint}>
          <span>
            {hasTime
              ? parsed.title.length > 0
                ? `计划 ${parsed.time} · ${reminder ? "会提醒" : "不提醒"}`
                : "请输入任务名称"
              : "无计划时间"}
          </span>
          {dateKey !== todayKey && <span>添加到 {shortDate(dateKey)}</span>}
        </div>
      )}
      {error && <div className={styles.addError}>{error}</div>}
    </div>
  );
}

function shortDate(key: string): string {
  const [, month, day] = key.split("-");
  return `${Number(month)}月${Number(day)}日`;
}
