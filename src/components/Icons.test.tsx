import type { ComponentType } from "react";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import * as Icons from "./Icons";

const icons = Object.entries(Icons) as Array<
  [string, ComponentType<{ size?: number; className?: string }>]
>;

describe("Icons", () => {
  it("exposes every icon as a hidden svg", () => {
    const { container } = render(
      <div>
        {icons.map(([name, Icon]) => (
          <Icon key={name} size={20} className="icon" />
        ))}
      </div>,
    );

    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(icons.length);
    svgs.forEach((svg) => {
      expect(svg.getAttribute("width")).toBe("20");
      expect(svg.getAttribute("height")).toBe("20");
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.classList.contains("icon")).toBe(true);
    });
  });

  it("uses per-icon default sizes and stroke widths", () => {
    const { container } = render(
      <>
        <Icons.IconPlus />
        <Icons.IconGrip />
      </>,
    );

    const [plus, grip] = container.querySelectorAll("svg");
    expect(plus.getAttribute("width")).toBe("16");
    expect(plus.getAttribute("stroke-width")).toBe("2.2");
    expect(grip.getAttribute("width")).toBe("12");
    expect(grip.getAttribute("fill")).toBe("currentColor");
  });
});
