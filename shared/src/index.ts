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

export const RELEASE_STATUSES: ReleaseStatus[] = [
  "planned",
  "in_progress",
  "nt",
  "released",
  "cancelled",
];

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
  /** Когда спринт закрыли (ISO), null — ещё открыт. */
  closedAt: string | null;
}

/** Пункт чек-листа готовности релиза. */
export interface ChecklistItem {
  id: string;
  title: string;
  done: boolean;
}

/** Блокер релиза (свободный текст + отметка "снят"). */
export interface ReleaseBlocker {
  id: string;
  text: string;
  resolved: boolean;
}

export interface Release {
  id: string;
  name: string;
  version: string | null;
  /** Планируемая дата выпуска, YYYY-MM-DD. */
  plannedDate: string;
  status: ReleaseStatus;
  createdAt: string;
  checklist: ChecklistItem[];
  blockers: ReleaseBlocker[];
  /** Связанные задачи релиза. */
  tasks: TaskSummary[];
}

/**
 * Чек-лист, который подставляется по умолчанию при создании релиза.
 * ПСИ — приёмо-сдаточные испытания, ИФТ — интеграционно-функциональное
 * тестирование (регресс). Порядок пунктов = порядок проверок.
 */
export const DEFAULT_RELEASE_CHECKLIST = [
  "НТ пройдено",
  "ПСИ пройдены",
  "ИФТ (регресс) пройден",
  "Критичные баги закрыты",
  "Документация обновлена",
];

/** Сколько дней до релиза считаем "зоной риска" (НТ отдаём за неделю). */
export const RELEASE_RISK_DAYS = 7;

// ---------------------------------------------------------------------------
// Настройки приложения (веб и бот)
// ---------------------------------------------------------------------------

export interface AppSettings {
  /** Время утреннего дайджеста, HH:MM. */
  digestTime: string;
  /** День недели чек-ина по целям: 1 — понедельник … 7 — воскресенье. */
  goalsCheckinDay: number;
  /** Время чек-ина по целям, HH:MM. */
  goalsCheckinTime: string;
  /** Через сколько часов после перехода в "Заблокирована" присылать алерт. */
  blockerAlertHours: number;
  /** За сколько дней до релиза начинать предупреждать о риске. */
  releaseRiskDays: number;
  /** Чек-лист, который подставляется новым релизам. */
  defaultReleaseChecklist: string[];
}

export const WEEKDAY_LABELS = [
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
  "Воскресенье",
];

export const DEFAULT_SETTINGS: AppSettings = {
  digestTime: "09:00",
  goalsCheckinDay: 3,
  goalsCheckinTime: "12:00",
  blockerAlertHours: 24,
  releaseRiskDays: RELEASE_RISK_DAYS,
  defaultReleaseChecklist: DEFAULT_RELEASE_CHECKLIST,
};

export interface ReleaseReadiness {
  /** Сколько дней осталось до планируемой даты (может быть отрицательным). */
  daysLeft: number;
  checklistDone: number;
  checklistTotal: number;
  checklistReady: boolean;
  /** Есть ли неснятые блокеры. */
  hasOpenBlockers: boolean;
  /** Риск: релиз ещё не выпущен, до даты <= RELEASE_RISK_DAYS и что-то не готово. */
  isAtRisk: boolean;
}

/**
 * Готовность релиза: чек-лист, блокеры и близость даты.
 * Используется на странице релизов (и позже в Telegram-алертах).
 */
export function calcReleaseReadiness(
  release: Pick<Release, "plannedDate" | "status" | "checklist" | "blockers">,
  now: Date = new Date(),
): ReleaseReadiness {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [year, month, day] = release.plannedDate.split("-").map(Number);
  const planned = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  const daysLeft = Math.ceil((planned.getTime() - today.getTime()) / 86_400_000);

  const checklistTotal = release.checklist.length;
  const checklistDone = release.checklist.filter((item) => item.done).length;
  const checklistReady = checklistTotal === 0 || checklistDone === checklistTotal;
  const hasOpenBlockers = release.blockers.some((blocker) => !blocker.resolved);

  const isFinal = release.status === "released" || release.status === "cancelled";
  const isAtRisk =
    !isFinal &&
    daysLeft <= RELEASE_RISK_DAYS &&
    (!checklistReady || hasOpenBlockers || daysLeft < 0);

  return {
    daysLeft,
    checklistDone,
    checklistTotal,
    checklistReady,
    hasOpenBlockers,
    isAtRisk,
  };
}

/** Запись истории прогресса цели — нужна для динамики в отчёте. */
export interface GoalUpdate {
  progress: number;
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
  createdAt: string;
  updatedAt: string;
  /** История изменений прогресса (по возрастанию даты). */
  updates: GoalUpdate[];
}

export interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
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
  sprint: Pick<Sprint, "startDate" | "endDate" | "deviationThreshold"> & {
    closedAt?: string | null;
  },
  tasks: Pick<Task, "status">[],
  now: Date = new Date(),
): SprintProgress {
  const start = new Date(`${sprint.startDate}T00:00:00`);
  const end = new Date(`${sprint.endDate}T23:59:59.999`);

  let phase: SprintProgress["phase"];
  let expectedPercent: number;

  if (sprint.closedAt) {
    // Закрытый вручную спринт всегда считается завершённым.
    phase = "finished";
    expectedPercent = 100;
  } else if (now < start) {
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
        ? total > 0 && actualRounded < 100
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

// ---------------------------------------------------------------------------
// Отчёт по целям
// ---------------------------------------------------------------------------

function formatDateRu(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

/**
 * Текстовый отчёт по целям (для еженедельного чек-ина: веб и Telegram).
 * Показывает прогресс, статус, срок и изменение прогресса за последние 7 дней.
 */
export function buildGoalsReport(goals: Goal[], now: Date = new Date()): string {
  const header = `Отчёт по целям на ${formatDateRu(now)}`;
  if (goals.length === 0) {
    return `${header}\n\nЦелей пока нет.`;
  }

  const weekAgo = now.getTime() - 7 * 86_400_000;

  const lines = goals.map((goal, index) => {
    // Последнее изменение прогресса, случившееся не позже чем неделю назад.
    const past = [...goal.updates]
      .reverse()
      .find((update) => new Date(update.createdAt).getTime() <= weekAgo);

    let dynamics = "динамика за неделю: нет данных";
    if (past) {
      const delta = goal.progress - past.progress;
      dynamics =
        delta === 0
          ? "без изменений за неделю"
          : `${delta > 0 ? "+" : ""}${delta} п.п. за неделю`;
    }

    const due = goal.dueDate
      ? `, срок ${formatDateRu(new Date(`${goal.dueDate}T00:00:00`))}`
      : "";

    return `${index + 1}. ${goal.title} — ${goal.progress}% (${GOAL_STATUS_LABELS[goal.status]})${due}; ${dynamics}`;
  });

  return [header, "", ...lines].join("\n");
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
    done: true,
  },
  {
    id: 3,
    title: "Цели и заметки",
    description: "Прогресс целей, заметки с тегами, заметка → задача",
    done: true,
  },
  {
    id: 4,
    title: "Telegram-бот",
    description: "Дайджест, алерты о блокерах и рисках релиза, чек-ин по целям",
    done: true,
  },
];
