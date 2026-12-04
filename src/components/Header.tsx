import { formatClock, formatDateHeading } from "../lib/datetime";
import shared from "../styles/shared.module.css";
import styles from "./Header.module.css";
import { IconGear, IconGrip, IconMinimize } from "./Icons";

interface HeaderProps {
  dateKey: string;
  todayKey: string;
  now: Date;
  done: number;
  total: number;
  showDatePanel: boolean;
  showSettings: boolean;
  onToggleDate: () => void;
  onToggleSettings: () => void;
  onMinimize: () => void;
}

export function Header({
  dateKey,
  todayKey,
  now,
  done,
  total,
  showDatePanel,
  showSettings,
  onToggleDate,
  onToggleSettings,
  onMinimize,
}: HeaderProps) {
  const isToday = dateKey === todayKey;

  return (
    <header className={styles.header}>
      <div className={styles.dragStrip} data-tauri-drag-region />
      {/* "deep" so hits on descendants count as a drag: a bare value only
          reacts to hits on this element, so the SVG grip would swallow it. */}
      <div className={styles.topRow} data-tauri-drag-region="deep">
        <span className={styles.dragHandle} title="拖动窗口" aria-hidden="true">
          <IconGrip size={11} />
        </span>
        <button
          type="button"
          className={
            showDatePanel ? `${styles.dateBtn} ${styles.dateBtnOpen}` : styles.dateBtn
          }
          onClick={onToggleDate}
          title="切换日期"
        >
          {formatDateHeading(dateKey)}
        </button>
        <span className={styles.clock} title="当前时间">
          {formatClock(now)}
        </span>
        <button
          type="button"
          className={
            showSettings
              ? `${shared.iconBtn} ${shared.iconBtnActive}`
              : shared.iconBtn
          }
          onClick={onToggleSettings}
          title="设置"
          aria-label="设置"
        >
          <IconGear size={15} />
        </button>
        <button
          type="button"
          className={shared.iconBtn}
          onClick={onMinimize}
          title="最小化面板"
          aria-label="最小化面板"
        >
          <IconMinimize size={15} />
        </button>
      </div>
      <div className={styles.metaRow} data-tauri-drag-region="deep">
        <span className={styles.progress} title="完成进度">
          {total === 0 ? "—" : `${done}/${total}`}
          <span className={styles.progressLabel}> 完成</span>
        </span>
        {!isToday && <span className={styles.badge}>历史</span>}
        {!isToday && (
          <span className={styles.metaHint}>
            查看 {formatShortLabel(dateKey)} 的任务
          </span>
        )}
      </div>
    </header>
  );
}

function formatShortLabel(key: string): string {
  const [, month, day] = key.split("-");
  return `${Number(month)}月${Number(day)}日`;
}
