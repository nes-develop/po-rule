/**
 * Общие типы и константы для web, api и bot.
 *
 * Здесь живёт "контракт" между слоями: поменяли поле — меняем только тут,
 * и TypeScript подскажет, где ещё нужно поправить.
 */

export const PROJECT_NAME = "PO-панель";

/** Статусы задач на доске. */
export type TaskStatus = "todo" | "in_progress" | "review" | "done" | "blocked";

export const TASK_STATUSES: TaskStatus[] = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "К выполнению",
  in_progress: "В работе",
  review: "На проверке",
  done: "Готово",
  blocked: "Заблокирована",
};

/** Приоритеты задач. */
export type Priority = "low" | "medium" | "high" | "critical";

export const PRIORITIES: Priority[] = ["low", "medium", "high", "critical"];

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
  /** Дата в формате YYYY-MM-DD (без времени), чтобы не ловить сдвиги часовых поясов. */
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Краткая информация о задаче — для блокеров и связанных задач. */
export interface TaskSummary {
  id: string;
  title: string;
  status: TaskStatus;
}

/** Задача вместе с зависимостями: кто её блокирует и кого блокирует она. */
export interface TaskWithRelations extends Task {
  blockedBy: TaskSummary[];
  blocks: TaskSummary[];
}

export interface Sprint {
  id: string;
  name: string;
  goal: string | null;
  /** Даты в формате YYYY-MM-DD. */
  startDate: string;
  endDate: string;
  /** Порог "выбиваемся из спринта" в процентных пунктах (задаётся вручную). */
  deviationThreshold: number;
  createdAt: string;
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

/** Ответ API с ошибкой. */
export interface ApiError {
  message: string;
}

// ---------------------------------------------------------------------------
// Прогресс спринта
// ---------------------------------------------------------------------------

export const DEFAULT_DEVIATION_THRESHOLD = 10;

export interface SprintProgress {
  /** Всего задач в спринте. */
  total: number;
  /** Из них в статусе "done". */
  done: number;
  /** Фактический прогресс, % (по долям сделанных задач). */
  actualPercent: number;
  /** Ожидаемый прогресс, % (по доле прошедшего времени спринта). */
  expectedPercent: number;
  /** На сколько процентных пунктов отстаём (отрицательное) или опережаем. */
  deviation: number;
  /** true, если отставание больше порога. */
  isBehind: boolean;
  phase: "upcoming" | "active" | "finished";
}

/**
 * Считает прогресс спринта и определяет, "выбиваемся ли мы".
 *
 * Идея: к середине спринта должно быть сделано ~50% задач. Если фактический
 * процент ниже ожидаемого больше чем на deviationThreshold пунктов — отстаём.
 */
export function calcSprintProgress(
  sprint: Pick<Sprint, "startDate" | "endDate" | "deviationThreshold">,
  tasks: Pick<Task, "status">[],
  now: Date = new Date(),
): SprintProgress {
  const start = new Date(`${sprint.startDate}T00:00:00`);
  const end = new Date(`${sprint.endDate}T23:59:59.999`);

  let phase: SprintProgress["phase"];
  let expectedPercent: number;

  if (now < start) {
    phase = "upcoming";
    expectedPercent = 0;
  } else if (now > end) {
    phase = "finished";
    expectedPercent = 100;
  } else {
    phase = "active";
    const totalMs = end.getTime() - start.getTime();
    const passedMs = now.getTime() - start.getTime();
    expectedPercent = totalMs > 0 ? (passedMs / totalMs) * 100 : 100;
  }

  const total = tasks.length;
  const done = tasks.filter((task) => task.status === "done").length;
  const actualPercent = total > 0 ? (done / total) * 100 : 0;

  const expectedRounded = Math.round(expectedPercent);
  const actualRounded = Math.round(actualPercent);
  const deviation = actualRounded - expectedRounded;
  const threshold = sprint.deviationThreshold ?? DEFAULT_DEVIATION_THRESHOLD;

  const isBehind =
    phase === "active"
      ? deviation < -threshold
      : phase === "finished"
        ? actualRounded < 100
        : false;

  return {
    total,
    done,
    actualPercent: actualRounded,
    expectedPercent: expectedRounded,
    deviation,
    isBehind,
    phase,
  };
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
    done: true,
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
