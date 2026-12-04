import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateNavigator } from "./DateNavigator";

describe("DateNavigator", () => {
  it("moves one day back and forward", () => {
    const onChange = vi.fn();
    render(
      <DateNavigator
        dateKey="2026-12-04"
        todayKey="2026-12-04"
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByLabelText("前一天"));
    expect(onChange).toHaveBeenLastCalledWith("2026-12-03");

    fireEvent.click(screen.getByLabelText("后一天"));
    expect(onChange).toHaveBeenLastCalledWith("2026-12-05");
  });

  it("picks a date and ignores an empty value", () => {
    const onChange = vi.fn();
    const { container } = render(
      <DateNavigator
        dateKey="2026-12-04"
        todayKey="2026-12-04"
        onChange={onChange}
      />,
    );
    const input = container.querySelector<HTMLInputElement>('input[type="date"]')!;

    fireEvent.change(input, { target: { value: "2026-11-20" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-11-20");

    fireEvent.change(input, { target: { value: "" } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("disables 回到今天 only while showing today", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <DateNavigator
        dateKey="2026-12-04"
        todayKey="2026-12-04"
        onChange={onChange}
      />,
    );

    expect(
      (screen.getByText("回到今天") as HTMLButtonElement).disabled,
    ).toBe(true);

    rerender(
      <DateNavigator
        dateKey="2026-12-03"
        todayKey="2026-12-04"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByText("回到今天"));
    expect(onChange).toHaveBeenCalledWith("2026-12-04");
  });
});
