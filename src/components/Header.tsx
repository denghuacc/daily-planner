import { formatClock, formatDateHeading } from "../lib/datetime";
import { IconChevronDown, IconGear, IconGrip, IconMinimize } from "./Icons";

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
  onHide: () => void;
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
  onHide,
}: HeaderProps) {
  const isToday = dateKey === todayKey;

  return (
    <header className="header">
      <div className="drag-strip" data-tauri-drag-region />
      {/* "deep" so hits on descendants count as a drag: a bare value only
          reacts to hits on this element, so the SVG grip would swallow it. */}
      <div className="top-row" data-tauri-drag-region="deep">
        <span className="drag-handle" title="拖动窗口" aria-hidden="true">
          <IconGrip size={11} />
        </span>
        <button
          type="button"
          className={showDatePanel ? "date-btn open" : "date-btn"}
          onClick={onToggleDate}
          title="切换日期"
        >
          {formatDateHeading(dateKey)}
        </button>
        <span className="clock" title="当前时间">
          {formatClock(now)}
        </span>
        <button
          type="button"
          className={showSettings ? "icon-btn active" : "icon-btn"}
          onClick={onToggleSettings}
          title="设置"
          aria-label="设置"
        >
          <IconGear size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onMinimize}
          title="最小化面板"
          aria-label="最小化面板"
        >
          <IconMinimize size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onHide}
          title="隐藏到系统托盘"
          aria-label="隐藏到系统托盘"
        >
          <IconChevronDown size={16} />
        </button>
      </div>
      <div className="meta-row" data-tauri-drag-region="deep">
        <span className="progress" title="完成进度">
          {total === 0 ? "—" : `${done}/${total}`}
          <span className="progress-label"> 完成</span>
        </span>
        {!isToday && <span className="badge">历史</span>}
        {!isToday && (
          <span className="meta-hint">查看 {formatShortLabel(dateKey)} 的任务</span>
        )}
      </div>
    </header>
  );
}

function formatShortLabel(key: string): string {
  const [, month, day] = key.split("-");
  return `${Number(month)}月${Number(day)}日`;
}
