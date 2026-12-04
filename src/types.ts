export type Theme = "light" | "dark";

export interface Task {
  id: number;
  title: string;
  taskDate: string;
  scheduledTime: string | null;
  completed: boolean;
  reminderEnabled: boolean;
  notified: boolean;
  snoozedUntil: number | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
  completedAt: number | null;
}

export interface NewTask {
  taskDate: string;
  title: string;
  scheduledTime: string | null;
  reminderEnabled: boolean;
}

export interface Settings {
  theme: Theme;
  opacity: number;
  autoHeight: boolean;
  autostart: boolean;
}
