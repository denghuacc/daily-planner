import { addDays } from "../lib/datetime";
import { IconChevronLeft, IconChevronRight } from "./Icons";

interface DateNavigatorProps {
  dateKey: string;
  todayKey: string;
  onChange: (dateKey: string) => void;
}

export function DateNavigator({ dateKey, todayKey, onChange }: DateNavigatorProps) {
  return (
    <div className="panel-box date-panel">
      <button
        type="button"
        className="icon-btn"
        onClick={() => onChange(addDays(dateKey, -1))}
        title="前一天"
        aria-label="前一天"
      >
        <IconChevronLeft size={16} />
      </button>
      <input
        type="date"
        className="date-input"
        value={dateKey}
        onChange={(event) => {
          if (event.target.value) {
            onChange(event.target.value);
          }
        }}
      />
      <button
        type="button"
        className="icon-btn"
        onClick={() => onChange(addDays(dateKey, 1))}
        title="后一天"
        aria-label="后一天"
      >
        <IconChevronRight size={16} />
      </button>
      <button
        type="button"
        className="text-btn"
        onClick={() => onChange(todayKey)}
        disabled={dateKey === todayKey}
      >
        回到今天
      </button>
    </div>
  );
}
