import { useCallback, useEffect, useState } from "react";
import { settingsApi } from "../lib/api";
import { toMessage } from "../lib/errors";
import type { Settings, Theme } from "../types";

export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setSettings(await settingsApi.get());
      setError(null);
    } catch (err) {
      setError(toMessage(err));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const setTheme = useCallback(async (theme: Theme) => {
    setSettings((current) => (current ? { ...current, theme } : current));
    try {
      setSettings(await settingsApi.setTheme(theme));
      setError(null);
    } catch (err) {
      setError(toMessage(err));
    }
  }, []);

  const setOpacity = useCallback(async (opacity: number) => {
    // Local first so the slider follows the pointer; the response is not
    // applied because a slower earlier request must not roll the value back.
    setSettings((current) => (current ? { ...current, opacity } : current));
    try {
      await settingsApi.setOpacity(opacity);
      setError(null);
    } catch (err) {
      setError(toMessage(err));
      void reload();
    }
  }, [reload]);

  const setAutoHeight = useCallback(async (enabled: boolean) => {
    setSettings((current) => (current ? { ...current, autoHeight: enabled } : current));
    try {
      setSettings(await settingsApi.setAutoHeight(enabled));
      setError(null);
    } catch (err) {
      setError(toMessage(err));
      void reload();
    }
  }, [reload]);

  const setAutostart = useCallback(async (enabled: boolean) => {
    setSettings((current) => (current ? { ...current, autostart: enabled } : current));
    try {
      setSettings(await settingsApi.setAutostart(enabled));
      setError(null);
    } catch (err) {
      setError(toMessage(err));
      void reload();
    }
  }, [reload]);

  return {
    settings,
    error,
    reload,
    setTheme,
    setOpacity,
    setAutoHeight,
    setAutostart,
  };
}
