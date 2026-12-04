import { listen } from "@tauri-apps/api/event";
import styles from "./App.module.css";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { DateNavigator } from "./components/DateNavigator";
import { EdgeBall, type DockEdge } from "./components/EdgeBall";
import { Header } from "./components/Header";
import { MiniBar } from "./components/MiniBar";
import { PanelMenu } from "./components/PanelMenu";
import { SettingsPanel } from "./components/SettingsPanel";
import { AddTaskInput } from "./features/tasks/AddTaskInput";
import { TaskList } from "./features/tasks/TaskList";
import { useTasks } from "./features/tasks/useTasks";
import { useNow } from "./hooks/useNow";
import { useSettings } from "./hooks/useSettings";
import { windowApi } from "./lib/api";
import { toDateKey } from "./lib/datetime";
import { logError } from "./lib/errors";

export default function App() {
  const now = useNow(1000);
  const todayKey = toDateKey(now);
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const previousToday = useRef(todayKey);
  const [showDatePanel, setShowDatePanel] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [dockEdge, setDockEdge] = useState<DockEdge | null>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const {
    settings,
    error: settingsError,
    reload: reloadSettings,
    setTheme,
    setOpacity,
    setAutoHeight,
    setAutostart,
  } = useSettings();

  const {
    tasks,
    loading,
    error: tasksError,
    reload: reloadTasks,
    create,
    update,
    toggle,
    remove,
    reorder,
    snooze,
  } = useTasks(selectedDate);

  // Roll over to the new day only when the user was looking at "today";
  // someone browsing history stays where they are.
  useEffect(() => {
    if (todayKey !== previousToday.current) {
      // Capture the old day first: the updater runs later, after the ref moves.
      const previous = previousToday.current;
      setSelectedDate((current) => (current === previous ? todayKey : current));
      previousToday.current = todayKey;
    }
  }, [todayKey]);

  // Compact mode and docking live in Rust. A reloaded webview would otherwise
  // start expanded while the window is still a 48px ball, and a failed
  // `compact-docked` listener leaves no other way to learn the docked edge.
  useEffect(() => {
    let disposed = false;
    windowApi
      .getWindowState()
      .then((state) => {
        if (disposed) {
          return;
        }
        setMinimized(state.compact);
        setDockEdge(state.compact ? state.dockEdge : null);
      })
      .catch(logError);
    return () => {
      disposed = true;
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen("tasks-changed", () => {
      void reloadTasks();
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(logError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [reloadTasks]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen("settings-changed", () => {
      void reloadSettings();
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(logError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [reloadSettings]);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen<unknown>("compact-docked", (event) => {
      const edge = event.payload;
      setDockEdge(edge === "left" || edge === "right" ? edge : null);
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(logError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen("compact-undocked", () => {
      setDockEdge(null);
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(logError);
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!settings) {
      return;
    }
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.style.setProperty(
      "--window-alpha",
      String(settings.opacity),
    );
  }, [settings]);

  // Fit the window to its content only while auto height is on. The backend
  // turns this off when the user resizes the window by hand.
  const autoHeight = settings?.autoHeight === true;
  useEffect(() => {
    const element = contentRef.current;
    if (!element) {
      return;
    }
    let timer: number | undefined;
    const fit = () => {
      if (!autoHeight) {
        return;
      }
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(() => {
        // 6px app padding top and bottom plus the 1px panel border each side.
        void windowApi.setHeight(element.offsetHeight + 14).catch(logError);
      }, 90);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => {
      observer.disconnect();
      if (timer !== undefined) {
        window.clearTimeout(timer);
      }
    };
  }, [autoHeight, selectedDate, minimized]);

  const done = tasks.filter((task) => task.completed).length;
  const error = tasksError ?? settingsError ?? null;

  const minimize = () => {
    setMenuAt(null);
    setShowDatePanel(false);
    setShowSettings(false);
    setMinimized(true);
    setDockEdge(null);
    void windowApi.setCompact(true).catch(logError);
  };

  const expand = () => {
    setMenuAt(null);
    setMinimized(false);
    setDockEdge(null);
    void windowApi.setCompact(false).catch(logError);
  };

  const hideToTray = useCallback(() => {
    setMenuAt(null);
    void windowApi.hideToTray().catch(logError);
  }, []);

  const closePanelMenu = useCallback(() => setMenuAt(null), []);

  const openPanelMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    // Keep the native menu inside text fields so copy/paste still works there.
    if (target?.closest("input, textarea")) {
      return;
    }
    event.preventDefault();
    setMenuAt({ x: event.clientX, y: event.clientY });
  };

  const panelMenu = menuAt ? (
    <PanelMenu
      x={menuAt.x}
      y={menuAt.y}
      onHideToTray={hideToTray}
      onClose={closePanelMenu}
    />
  ) : null;

  if (minimized) {
    if (dockEdge) {
      return <EdgeBall edge={dockEdge} />;
    }
    return (
      <div className={styles.app} onContextMenu={openPanelMenu}>
        <div className={styles.panel}>
          <MiniBar todayKey={todayKey} now={now} onExpand={expand} />
        </div>
        {panelMenu}
      </div>
    );
  }

  return (
    <div className={styles.app} onContextMenu={openPanelMenu}>
      <div className={styles.panel}>
        <div className={styles.panelScroll}>
          <div className={styles.panelContent} ref={contentRef}>
            <Header
              dateKey={selectedDate}
              todayKey={todayKey}
              now={now}
              done={done}
              total={tasks.length}
              showDatePanel={showDatePanel}
              showSettings={showSettings}
              onToggleDate={() => {
                setShowDatePanel((value) => !value);
                setShowSettings(false);
              }}
              onToggleSettings={() => {
                setShowSettings((value) => !value);
                setShowDatePanel(false);
              }}
              onMinimize={minimize}
            />

            {showDatePanel && (
              <DateNavigator
                dateKey={selectedDate}
                todayKey={todayKey}
                onChange={setSelectedDate}
              />
            )}

            {showSettings && settings && (
              <SettingsPanel
                settings={settings}
                onTheme={(theme) => void setTheme(theme)}
                onOpacity={(opacity) => void setOpacity(opacity)}
                onAutoHeight={(enabled) => void setAutoHeight(enabled)}
                onAutostart={(enabled) => void setAutostart(enabled)}
                onQuit={() => {
                  void windowApi.quit().catch(logError);
                }}
              />
            )}

            <AddTaskInput dateKey={selectedDate} todayKey={todayKey} onAdd={create} />

            {error && <div className={styles.errorBar}>{error}</div>}

            <TaskList
              tasks={tasks}
              displayDate={selectedDate}
              todayKey={todayKey}
              now={now}
              loading={loading}
              onToggle={toggle}
              onUpdate={update}
              onDelete={remove}
              onSnooze={snooze}
              onReorder={reorder}
            />
          </div>
        </div>
      </div>
      {panelMenu}
    </div>
  );
}
