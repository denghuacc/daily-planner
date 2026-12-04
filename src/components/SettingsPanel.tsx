import type { Settings, Theme } from "../types";

interface SettingsPanelProps {
  settings: Settings;
  onTheme: (theme: Theme) => void;
  onOpacity: (opacity: number) => void;
  onAutoHeight: (enabled: boolean) => void;
  onAutostart: (enabled: boolean) => void;
  onQuit: () => void;
}

export function SettingsPanel({
  settings,
  onTheme,
  onOpacity,
  onAutoHeight,
  onAutostart,
  onQuit,
}: SettingsPanelProps) {
  return (
    <div className="panel-box settings-panel">
      <div className="setting-row">
        <span className="setting-label">主题</span>
        <div className="segmented" role="group" aria-label="主题">
          <button
            type="button"
            className={settings.theme === "light" ? "segment active" : "segment"}
            onClick={() => onTheme("light")}
          >
            浅色
          </button>
          <button
            type="button"
            className={settings.theme === "dark" ? "segment active" : "segment"}
            onClick={() => onTheme("dark")}
          >
            深色
          </button>
        </div>
      </div>

      <label className="setting-row">
        <span className="setting-label">透明度</span>
        <input
          type="range"
          min={50}
          max={100}
          step={1}
          value={Math.round(settings.opacity * 100)}
          onChange={(event) => onOpacity(Number(event.target.value) / 100)}
        />
        <span className="setting-value">{Math.round(settings.opacity * 100)}%</span>
      </label>

      <label className="setting-row">
        <span className="setting-label">高度自适应</span>
        <input
          type="checkbox"
          checked={settings.autoHeight}
          onChange={(event) => onAutoHeight(event.target.checked)}
        />
      </label>

      <label className="setting-row">
        <span className="setting-label">开机启动</span>
        <input
          type="checkbox"
          checked={settings.autostart}
          onChange={(event) => onAutostart(event.target.checked)}
        />
      </label>

      <div className="setting-row">
        <span className="setting-label">数据</span>
        <span className="setting-value">本地 SQLite</span>
      </div>

      <button type="button" className="quit-btn" onClick={onQuit}>
        退出应用
      </button>
    </div>
  );
}
