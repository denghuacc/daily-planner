import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import shared from "../styles/shared.module.css";
import { Header } from "./Header";
import styles from "./Header.module.css";

const now = new Date(2026, 11, 4, 9, 5);

function renderHeader(overrides: Partial<Parameters<typeof Header>[0]> = {}) {
  const props = {
    dateKey: "2026-12-04",
    todayKey: "2026-12-04",
    now,
    done: 0,
    total: 0,
    showDatePanel: false,
    showSettings: false,
    onToggleDate: vi.fn(),
    onToggleSettings: vi.fn(),
    onMinimize: vi.fn(),
    ...overrides,
  };
  return { ...render(<Header {...props} />), props };
}

describe("Header", () => {
  it("shows the date, clock and an empty progress", () => {
    renderHeader();
    expect(screen.getByTitle("切换日期").textContent).toMatch(
      /2026年12月4日\s*星期五/,
    );
    expect(screen.getByTitle("当前时间").textContent).toBe("09:05");
    expect(screen.getByTitle("完成进度").textContent).toBe("— 完成");
    expect(screen.queryByText("历史")).toBeNull();
  });

  it("makes header text and icon hits start a window drag", () => {
    const { container } = renderHeader();
    for (const className of [styles.topRow, styles.metaRow]) {
      expect(
        container
          .querySelector(`.${className}`)
          ?.getAttribute("data-tauri-drag-region"),
      ).toBe("deep");
    }
  });

  it("shows progress and history hints for other days", () => {
    renderHeader({
      dateKey: "2026-12-03",
      done: 1,
      total: 3,
    });
    expect(screen.getByTitle("完成进度").textContent).toBe("1/3 完成");
    expect(screen.getByText("历史")).not.toBeNull();
    expect(screen.getByText("查看 12月3日 的任务")).not.toBeNull();
  });

  it("forwards toolbar actions and open state", () => {
    const { props } = renderHeader({ showDatePanel: true, showSettings: true });

    expect(screen.getByTitle("切换日期").className).toContain(
      styles.dateBtnOpen,
    );
    expect(screen.getByLabelText("设置").className).toContain(
      shared.iconBtnActive,
    );

    fireEvent.click(screen.getByTitle("切换日期"));
    fireEvent.click(screen.getByLabelText("设置"));
    fireEvent.click(screen.getByLabelText("最小化面板"));

    expect(props.onToggleDate).toHaveBeenCalledTimes(1);
    expect(props.onToggleSettings).toHaveBeenCalledTimes(1);
    expect(props.onMinimize).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("隐藏到系统托盘")).toBeNull();
  });
});
