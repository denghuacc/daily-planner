import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { windowApi } from "../lib/api";
import { EdgeBall } from "./EdgeBall";
import styles from "./EdgeBall.module.css";

afterEach(() => {
  vi.restoreAllMocks();
});

function ball(container: HTMLElement) {
  return container.querySelector<HTMLElement>(`.${styles.edgeBall}`)!;
}

function ballRoot(container: HTMLElement) {
  return container.querySelector<HTMLElement>(`.${styles.ballApp}`)!;
}

describe("EdgeBall", () => {
  it("renders a draggable ball that points inward on the right edge", () => {
    const { container } = render(<EdgeBall edge="right" />);
    const root = ballRoot(container);
    expect(root.classList.contains(styles.right)).toBe(true);
    expect(root.getAttribute("data-tauri-drag-region")).toBe("deep");
    expect(root.getAttribute("title")).toBe("点击展开任务条，拖出可移动");
    expect(root.getAttribute("role")).toBe("button");
    expect(root.getAttribute("tabindex")).toBe("0");
    expect(root.getAttribute("aria-label")).toBe("展开任务条");

    const chevron = ball(container).querySelector("path")!;
    expect(chevron.getAttribute("d")).toBe("m15 18-6-6 6-6");
  });

  it("points the chevron the other way on the left edge", () => {
    const { container } = render(<EdgeBall edge="left" />);
    const root = ballRoot(container);
    expect(root.classList.contains(styles.left)).toBe(true);

    const chevron = ball(container).querySelector("path")!;
    expect(chevron.getAttribute("d")).toBe("m9 18 6-6-6-6");
  });

  it("arms a pull when the ball is pressed", async () => {
    const arm = vi
      .spyOn(windowApi, "beginBallPull")
      .mockResolvedValue(undefined);
    const { container } = render(<EdgeBall edge="right" />);

    fireEvent.mouseDown(ball(container));
    await waitFor(() => expect(arm).toHaveBeenCalledTimes(1));
  });

  it("arms a pull from the transparent margin around the circle", async () => {
    const arm = vi
      .spyOn(windowApi, "beginBallPull")
      .mockResolvedValue(undefined);
    const { container } = render(<EdgeBall edge="right" />);

    fireEvent.mouseDown(ballRoot(container));
    await waitFor(() => expect(arm).toHaveBeenCalledTimes(1));
  });

  it("ignores a failed arm call", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(windowApi, "beginBallPull").mockRejectedValue(new Error("no tauri"));
    const { container } = render(<EdgeBall edge="right" />);

    fireEvent.mouseDown(ball(container));
    await waitFor(() => expect(windowApi.beginBallPull).toHaveBeenCalled());
    await waitFor(() => expect(log).toHaveBeenCalled());
  });

  it("does not arm a pull from the secondary button", async () => {
    const arm = vi
      .spyOn(windowApi, "beginBallPull")
      .mockResolvedValue(undefined);
    const { container } = render(<EdgeBall edge="right" />);

    fireEvent.mouseDown(ball(container), { button: 2 });
    await act(async () => {});
    expect(arm).not.toHaveBeenCalled();
  });

  it("restores the bar with Enter or Space", async () => {
    const restore = vi
      .spyOn(windowApi, "restoreDockedBar")
      .mockResolvedValue(undefined);
    const { container } = render(<EdgeBall edge="right" />);

    fireEvent.keyDown(ballRoot(container), { key: "Enter" });
    await waitFor(() => expect(restore).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(ballRoot(container), { key: " " });
    await waitFor(() => expect(restore).toHaveBeenCalledTimes(2));
  });

  it("ignores other keys and reports a failed restore", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const restore = vi
      .spyOn(windowApi, "restoreDockedBar")
      .mockRejectedValue(new Error("no tauri"));
    const { container } = render(<EdgeBall edge="right" />);

    fireEvent.keyDown(ballRoot(container), { key: "a" });
    expect(restore).not.toHaveBeenCalled();

    fireEvent.keyDown(ballRoot(container), { key: "Enter" });
    await waitFor(() => expect(log).toHaveBeenCalled());
  });
});
