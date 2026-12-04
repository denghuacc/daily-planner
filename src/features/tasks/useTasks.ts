import { useCallback, useEffect, useRef, useState } from "react";
import { tasksApi } from "../../lib/api";
import { toMessage } from "../../lib/errors";
import type { NewTask, Task } from "../../types";

export function useTasks(date: string) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const next = await tasksApi.list(date);
      if (id === requestId.current) {
        setTasks(next);
        setError(null);
      }
    } catch (err) {
      if (id === requestId.current) {
        setError(toMessage(err));
      }
    } finally {
      if (id === requestId.current) {
        setLoading(false);
      }
    }
  }, [date]);

  useEffect(() => {
    setLoading(true);
    setTasks([]);
    void reload();
  }, [reload]);

  const run = useCallback(
    async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
      try {
        const result = await action();
        await reload();
        return result;
      } catch (err) {
        setError(toMessage(err));
        return undefined;
      }
    },
    [reload],
  );

  const create = useCallback(
    async (input: Omit<NewTask, "taskDate">): Promise<boolean> => {
      const result = await run(() => tasksApi.create({ ...input, taskDate: date }));
      return result !== undefined;
    },
    [date, run],
  );

  const update = useCallback(
    async (
      id: number,
      title: string,
      scheduledTime: string | null,
      reminderEnabled: boolean,
    ): Promise<boolean> => {
      const result = await run(() =>
        tasksApi.update(id, title, scheduledTime, reminderEnabled),
      );
      return result !== undefined;
    },
    [run],
  );

  const toggle = useCallback(
    async (id: number, completed: boolean): Promise<void> => {
      await run(() => tasksApi.setCompleted(id, completed));
    },
    [run],
  );

  const remove = useCallback(
    async (id: number): Promise<boolean> => {
      try {
        await tasksApi.remove(id);
        await reload();
        return true;
      } catch (err) {
        setError(toMessage(err));
        return false;
      }
    },
    [reload],
  );

  const reorder = useCallback(
    async (ids: number[]): Promise<void> => {
      await run(() => tasksApi.reorder(date, ids));
    },
    [date, run],
  );

  const snooze = useCallback(
    async (id: number, minutes: number): Promise<void> => {
      await run(() => tasksApi.snooze(id, minutes));
    },
    [run],
  );

  return {
    tasks,
    loading,
    error,
    reload,
    create,
    update,
    toggle,
    remove,
    reorder,
    snooze,
  };
}
