import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Settings } from "../types";
import { SettingsPanel } from "./SettingsPanel";
import styles from "./SettingsPanel.module.css";

const settings: Settings = {
  theme: "light",
  opacity: 0.92,
  autoHeight: false,
  autostart: false,
};

function renderPanel(overrides: Partial<Settings> = {}) {
  const props = {
    settings: { ...settings, ...overrides },
    onTheme: vi.fn(),
    onOpacity: vi.fn(),
    onAutoHeight: vi.fn(),
    onAutostart: vi.fn(),
    onQuit: vi.fn(),
  };
  return { ...render(<SettingsPanel {...props} />), props };
}

describe("SettingsPanel", () => {
  it("marks the active theme and switches it", () => {
    const { props } = renderPanel();

    expect(screen.getByText("浅色").className).toContain(styles.segmentActive);
    expect(screen.getByText("深色").className).not.toContain(
      styles.segmentActive,
    );

    fireEvent.click(screen.getByText("深色"));
    expect(props.onTheme).toHaveBeenCalledWith("dark");

    fireEvent.click(screen.getByText("浅色"));
    expect(props.onTheme).toHaveBeenCalledWith("light");
  });

  it("reports opacity as a fraction", () => {
    const { props } = renderPanel({ opacity: 0.75 });
    const slider = screen.getByLabelText(/透明度/) as HTMLInputElement;

    expect(slider.value).toBe("75");
    expect(screen.getByText("75%")).not.toBeNull();

    fireEvent.change(slider, { target: { value: "63" } });
    expect(props.onOpacity).toHaveBeenCalledWith(0.63);
  });

  it("toggles auto height and autostart", () => {
    const { props } = renderPanel();

    fireEvent.click(screen.getByLabelText("高度自适应"));
    expect(props.onAutoHeight).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByLabelText("开机启动"));
    expect(props.onAutostart).toHaveBeenCalledWith(true);
  });

  it("turns checked options off and quits", () => {
    const { props } = renderPanel({ autoHeight: true, autostart: true });

    fireEvent.click(screen.getByLabelText("高度自适应"));
    expect(props.onAutoHeight).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByLabelText("开机启动"));
    expect(props.onAutostart).toHaveBeenCalledWith(false);

    expect(screen.getByText("本地 SQLite")).not.toBeNull();
    fireEvent.click(screen.getByText("退出应用"));
    expect(props.onQuit).toHaveBeenCalledTimes(1);
  });
});
