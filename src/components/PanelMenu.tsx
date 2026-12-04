import { useEffect, useRef } from "react";
import styles from "./PanelMenu.module.css";

interface PanelMenuProps {
  x: number;
  y: number;
  onHideToTray: () => void;
  onClose: () => void;
}

/** Bounds chosen to match the rendered menu plus its 4px inset. */
const MENU_WIDTH = 148;
const MENU_HEIGHT = 38;
const EDGE_GAP = 4;

/**
 * The compact window is only one row tall, so the menu cannot always sit at
 * the cursor. Keep it inside the window instead of letting it clip.
 */
function clampPosition(x: number, y: number) {
  return {
    left: Math.max(EDGE_GAP, Math.min(x, window.innerWidth - MENU_WIDTH - EDGE_GAP)),
    top: Math.max(EDGE_GAP, Math.min(y, window.innerHeight - MENU_HEIGHT - EDGE_GAP)),
  };
}

/** Right-click menu for the panel. One item today, but the shape scales. */
export function PanelMenu({ x, y, onHideToTray, onClose }: PanelMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("blur", onClose);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  const position = clampPosition(x, y);

  return (
    <div
      ref={menuRef}
      className={styles.panelMenu}
      style={{ left: position.left, top: position.top }}
      role="menu"
      aria-label="面板菜单"
      tabIndex={-1}
      onContextMenu={(event) => {
        // A right-click inside the menu must not re-open it at the cursor.
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <button
        type="button"
        className={styles.panelMenuItem}
        role="menuitem"
        onClick={onHideToTray}
      >
        隐藏到系统托盘
      </button>
    </div>
  );
}
