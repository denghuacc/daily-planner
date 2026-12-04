import shared from "../styles/shared.module.css";
import type { Settings, Theme } from "../types";
import styles from "./SettingsPanel.module.css";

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
    <div className={`${shared.panelBox} ${styles.settingsPanel}`}>
      <div className={styles.settingRow}>
        <span className={styles.settingLabel}>主题</span>
        <div className={styles.segmented} role="group" aria-label="主题">
          <button
            type="button"
            className={
              settings.theme === "light"
                ? `${styles.segment} ${styles.segmentActive}`
                : styles.segment
            }
            onClick={() => onTheme("light")}
          >
            浅色
          </button>
          <button
            type="button"
            className={
              settings.theme === "dark"
                ? `${styles.segment} ${styles.segmentActive}`
                : styles.segment
            }
            onClick={() => onTheme("dark")}
          >
            深色
          </button>
        </div>
      </div>

      <label className={styles.settingRow}>
        <span className={styles.settingLabel}>透明度</span>
        <input
          type="range"
          min={50}
          max={100}
          step={1}
          value={Math.round(settings.opacity * 100)}
          onChange={(event) => onOpacity(Number(event.target.value) / 100)}
        />
        <span className={styles.settingValue}>
          {Math.round(settings.opacity * 100)}%
        </span>
      </label>

      <label className={styles.settingRow}>
        <span className={styles.settingLabel}>高度自适应</span>
        <input
          type="checkbox"
          checked={settings.autoHeight}
          onChange={(event) => onAutoHeight(event.target.checked)}
        />
      </label>

      <label className={styles.settingRow}>
        <span className={styles.settingLabel}>开机启动</span>
        <input
          type="checkbox"
          checked={settings.autostart}
          onChange={(event) => onAutostart(event.target.checked)}
        />
      </label>

      <div className={styles.settingRow}>
        <span className={styles.settingLabel}>数据</span>
        <span className={styles.settingValue}>本地 SQLite</span>
      </div>

      <button type="button" className={styles.quitBtn} onClick={onQuit}>
        退出应用
      </button>
    </div>
  );
}
