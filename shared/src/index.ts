/**
 * Общие типы и константы для web, api и bot.
 *
 * Здесь живёт "контракт" между слоями: поменяли поле — меняем только тут,
 * и TypeScript подскажет, где ещё нужно поправить.
 */

export const PROJECT_NAME = "PO-панель";

/** Статусы задач на доске. */
export type TaskStatus = "todo" | "in_progress" | "review" | "done" | "blocked";

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "К выполнению",
  in_progress: "В работе",
  review: "На проверке",
  done: "Готово",
  blocked: "Заблокирована",
};

/** Приоритеты задач. */
export type Priority = "low" | "medium" | "high" | "critical";

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Низкий",
  medium: "Средний",
  high: "Высокий",
  critical: "Критический",
};

/** Статусы релизов. */
export type ReleaseStatus = "planned" | "in_progress" | "nt" | "released" | "cancelled";

export const RELEASE_STATUS_LABELS: Record<ReleaseStatus, string> = {
  planned: "Запланирован",
  in_progress: "В работе",
  nt: "НТ",
  released: "Выпущен",
  cancelled: "Отменён",
};

/** Статусы целей. */
export type GoalStatus = "active" | "at_risk" | "done" | "cancelled";

export const GOAL_STATUS_LABELS: Record<GoalStatus, string> = {
  active: "В работе",
  at_risk: "Под угрозой",
  done: "Достигнута",
  cancelled: "Отменена",
};

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  assignee: string | null;
  sprintId: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Sprint {
  id: string;
  name: string;
  goal: string | null;
  startDate: string;
  endDate: string;
  /** Порог "выбиваемся из спринта", задаётся вручную (в процентах). */
  deviationThreshold: number | null;
}

export interface Release {
  id: string;
  name: string;
  version: string | null;
  plannedDate: string;
  status: ReleaseStatus;
  createdAt: string;
}

export interface Goal {
  id: string;
  title: string;
  description: string | null;
  dueDate: string | null;
  status: GoalStatus;
  /** Прогресс вручную, 0–100. */
  progress: number;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
  createdAt: string;
  taskId: string | null;
  goalId: string | null;
  sprintId: string | null;
}

/** Ответ GET /api/health. */
export interface HealthResponse {
  status: "ok";
  db: "ok" | "error";
  time: string;
}

/** План итераций — показываем на стартовой странице. */
export interface Iteration {
  id: number;
  title: string;
  description: string;
  done: boolean;
}

export const ITERATIONS: Iteration[] = [
  {
    id: 0,
    title: "Каркас",
    description: "Структура проекта, Fastify, React, Prisma, health-check",
    done: true,
  },
  {
    id: 1,
    title: "Задачи и спринты",
    description: "Доска, статусы, прогресс спринта, зависимости задач",
    done: false,
  },
  {
    id: 2,
    title: "Релизы",
    description: "Статусы, чек-лист готовности, блокеры, связанные задачи",
    done: false,
  },
  {
    id: 3,
    title: "Цели и заметки",
    description: "Прогресс целей, заметки с тегами, заметка → задача",
    done: false,
  },
  {
    id: 4,
    title: "Telegram-бот",
    description: "Дайджест, алерты о блокерах и рисках релиза, чек-ин по целям",
    done: false,
  },
];
