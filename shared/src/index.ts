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
  /** Когда перевели в "Готово" (ISO), null — ещё не закрыта. */
  completedAt: string | null;
  /** Из какой заметки/встречи создана задача (строка при конвертации). */
  sourceNoteId: string | null;
  /** Story, созданная из этой задачи (задача остаётся в личном списке PO). */
  storyId: string | null;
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

/** Ключ вехи релиза: он же задаёт цвет на странице релизов. */
export type MilestoneKey = "nt" | "psi" | "ift";

/** Обязательная веха релиза (НТ, ПСИ, ИФТ) с плановой датой. */
export interface ReleaseMilestone {
  id: string;
  key: MilestoneKey;
  title: string;
  /** Плановая дата вехи, YYYY-MM-DD; null — ещё не назначена. */
  plannedDate: string | null;
  done: boolean;
}

/** Краткая сводка о Story внутри карточки релиза. */
export interface ReleaseStory {
  id: string;
  title: string;
  phasesDone: number;
  phasesTotal: number;
  /** Все фазы Story фактически пройдены. */
  phasesCompleted: boolean;
  sprint: { id: string; name: string } | null;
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
  /** Обязательные вехи: НТ, ПСИ, ИФТ (регресс). */
  milestones: ReleaseMilestone[];
  /** Связанные задачи релиза. */
  tasks: TaskSummary[];
  /** Story, привязанные к релизу. */
  stories: ReleaseStory[];
}

/** Вехи, которые создаются у нового релиза автоматически. */
export const DEFAULT_RELEASE_MILESTONES: { key: MilestoneKey; title: string }[] = [
  { key: "nt", title: "НТ" },
  { key: "psi", title: "ПСИ" },
  { key: "ift", title: "ИФТ (регресс)" },
];

export type MilestoneState = "done" | "overdue" | "today" | "upcoming" | "no_date";

export interface MilestoneStatus {
  state: MilestoneState;
  /** Сколько дней до плановой даты (отрицательное — просрочено). */
  daysLeft: number | null;
  label: string;
}

/** Статус вехи: пройден / просрочен / сегодня / через N дней / без даты. */
export function calcMilestoneStatus(
  milestone: Pick<ReleaseMilestone, "plannedDate" | "done">,
  now: Date = new Date(),
): MilestoneStatus {
  if (milestone.done) {
    return { state: "done", daysLeft: null, label: "Пройден" };
  }
  if (!milestone.plannedDate) {
    return { state: "no_date", daysLeft: null, label: "Дата не задана" };
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [year, month, day] = milestone.plannedDate.split("-").map(Number);
  const planned = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  const daysLeft = Math.ceil((planned.getTime() - today.getTime()) / 86_400_000);

  if (daysLeft < 0) {
    return {
      state: "overdue",
      daysLeft,
      label: `Просрочен на ${Math.abs(daysLeft)} дн.`,
    };
  }
  if (daysLeft === 0) {
    return { state: "today", daysLeft, label: "Сегодня" };
  }
  return { state: "upcoming", daysLeft, label: `через ${daysLeft} дн.` };
}

/**
 * Чек-лист, который подставляется по умолчанию при создании релиза.
 * НТ, ПСИ и ИФТ (регресс) вынесены в отдельные вехи релиза с датами,
 * поэтому в чек-листе остались только общие условия готовности.
 */
export const DEFAULT_RELEASE_CHECKLIST = [
  "Критичные баги закрыты",
  "Документация обновлена",
];

/** Сколько дней до релиза считаем "зоной риска" (НТ отдаём за неделю). */
export const RELEASE_RISK_DAYS = 7;

// ---------------------------------------------------------------------------
// Story и фазы
// ---------------------------------------------------------------------------

/** Участник команды — владелец фаз Story (справочник). */
export interface TeamMember {
  id: string;
  name: string;
  role: string | null;
  createdAt: string;
}

/** Фаза Story: владелец, плановые и фактические даты (YYYY-MM-DD). */
export interface StoryPhase {
  id: string;
  storyId: string;
  title: string;
  order: number;
  ownerId: string | null;
  owner: TeamMember | null;
  plannedStart: string | null;
  plannedEnd: string | null;
  actualStart: string | null;
  actualEnd: string | null;
  /** Фаза не нужна в этой Story (например, аналитика для тех. задачи). */
  skipped: boolean;
}

/**
 * Story — единица работы для команды (аналитика → разработка → тестирование → релиз).
 * Фазы — отдельная ось от статусов задач; Story может жить без релиза и спринта.
 */
export interface Story {
  id: string;
  title: string;
  description: string | null;
  goalId: string | null;
  releaseId: string | null;
  sprintId: string | null;
  goal: { id: string; title: string } | null;
  release: { id: string; name: string; status: ReleaseStatus } | null;
  sprint: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  phases: StoryPhase[];
}

/** Фаза пройдена: есть факт окончания или фаза явно пропущена. */
export function isStoryPhasePassed(
  phase: Pick<StoryPhase, "skipped" | "actualEnd">,
): boolean {
  return phase.skipped || phase.actualEnd !== null;
}

/** Текущая фаза Story — первая по порядку непройденная (не закрытая и не пропущенная). */
export function getCurrentStoryPhase(story: Pick<Story, "phases">): StoryPhase | null {
  return (
    [...story.phases]
      .sort((a, b) => a.order - b.order)
      .find((phase) => !isStoryPhasePassed(phase)) ?? null
  );
}

/** true, если все фазы Story пройдены (закрыты или пропущены). */
export function areAllStoryPhasesDone(story: Pick<Story, "phases">): boolean {
  return story.phases.length > 0 && story.phases.every(isStoryPhasePassed);
}

export interface StoryPhaseOrderIssue {
  /** Фаза, которую пытаются закрыть/пропустить раньше времени. */
  phaseTitle: string;
  /** Предыдущая непройденная фаза. */
  previousTitle: string;
}

/**
 * Проверяет порядок фаз: закрыть или пропустить фазу можно, только если все
 * предыдущие фазы уже закрыты или пропущены. Так «Тестирование» не закроется
 * без «Разработки», а «Разработку» без «Аналитики» можно — явно пропустив её.
 */
export function findStoryPhaseOrderIssue(
  phases: Pick<StoryPhase, "title" | "actualEnd" | "skipped">[],
): StoryPhaseOrderIssue | null {
  let pendingTitle: string | null = null;
  for (const phase of phases) {
    // Явный пропуск можно поставить заранее — он не «закрывает» фазу раньше времени.
    if (phase.skipped) continue;
    if (phase.actualEnd !== null) {
      if (pendingTitle !== null) {
        return { phaseTitle: phase.title, previousTitle: pendingTitle };
      }
    } else if (pendingTitle === null) {
      pendingTitle = phase.title;
    }
  }
  return null;
}

/**
 * Story завершена, когда все фазы пройдены И Story привязана к релизу.
 * Без релиза работа по фазам закончена, но Story ещё не закрыта.
 */
export function isStoryDone(story: Pick<Story, "phases" | "releaseId">): boolean {
  return areAllStoryPhasesDone(story) && story.releaseId !== null;
}

/** Все фазы пройдены, но релиз не привязан — Story ждёт релиза. */
export function isStoryAwaitingRelease(
  story: Pick<Story, "phases" | "releaseId">,
): boolean {
  return areAllStoryPhasesDone(story) && story.releaseId === null;
}

/**
 * Прогресс Story по фазам, % (0–100). Пропущенные фазы в знаменатель не входят:
 * если аналитика пропущена, а разработка и тестирование закрыты — это 100%.
 */
export function calcStoryProgress(story: Pick<Story, "phases">): number {
  if (story.phases.length === 0) return 0;
  const active = story.phases.filter((phase) => !phase.skipped);
  if (active.length === 0) return 100;
  const done = active.filter((phase) => phase.actualEnd !== null).length;
  return Math.round((done / active.length) * 100);
}

/** Фаза просрочена: плановый конец уже прошёл, а фаза не пройдена. */
export function isStoryPhaseOverdue(
  phase: Pick<StoryPhase, "plannedEnd" | "actualEnd" | "skipped">,
  now: Date = new Date(),
): boolean {
  if (!phase.plannedEnd || isStoryPhasePassed(phase)) return false;
  return phase.plannedEnd < localDateKey(now);
}

// ---------------------------------------------------------------------------
// Настройки приложения (веб и бот)
// ---------------------------------------------------------------------------

/** Шаблон фаз для новых Story по умолчанию: аналитика → разработка → тестирование. */
export const DEFAULT_STORY_PHASES = ["Аналитика", "Разработка", "Тестирование"];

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
  /** Шаблон фаз для новых Story (по порядку). */
  storyPhases: string[];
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
  storyPhases: DEFAULT_STORY_PHASES,
};

export interface ReleaseReadiness {
  /** Сколько дней осталось до планируемой даты (может быть отрицательным). */
  daysLeft: number;
  checklistDone: number;
  checklistTotal: number;
  checklistReady: boolean;
  /** Есть ли неснятые блокеры. */
  hasOpenBlockers: boolean;
  /** Сколько незакрытых вех уже просрочено. */
  overdueMilestones: number;
  /** Риск: релиз ещё не выпущен, и либо близко дата с неготовностью, либо просрочена веха. */
  isAtRisk: boolean;
}

/**
 * Готовность релиза: чек-лист, блокеры, вехи и близость даты.
 * Используется на странице релизов и в Telegram-алертах.
 */
export function calcReleaseReadiness(
  release: Pick<Release, "plannedDate" | "status" | "checklist" | "blockers"> & {
    milestones?: Pick<ReleaseMilestone, "plannedDate" | "done">[];
  },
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

  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
    today.getDate(),
  ).padStart(2, "0")}`;
  const overdueMilestones = (release.milestones ?? []).filter(
    (milestone) => !milestone.done && milestone.plannedDate !== null && milestone.plannedDate < todayKey,
  ).length;

  const isFinal = release.status === "released" || release.status === "cancelled";
  const isAtRisk =
    !isFinal &&
    ((daysLeft <= RELEASE_RISK_DAYS &&
      (!checklistReady || hasOpenBlockers || daysLeft < 0)) ||
      overdueMilestones > 0);

  return {
    daysLeft,
    checklistDone,
    checklistTotal,
    checklistReady,
    hasOpenBlockers,
    overdueMilestones,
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

/** Тип заметки: обычная заметка или заметка со встречи (из Telegram /meeting). */
export type NoteKind = "note" | "meeting";

/** Предустановленные типы периодичных встреч (хэштеги). */
export type MeetingTypeKey =
  | "daily"
  | "planning"
  | "grooming"
  | "analyst_sync"
  | "cluster_sync";

export interface MeetingTypeInfo {
  key: MeetingTypeKey;
  /** Хэштег без #, который хранится в тегах заметки. */
  tag: string;
  label: string;
}

export const MEETING_TYPES: MeetingTypeInfo[] = [
  { key: "daily", tag: "дейли", label: "Дейли" },
  { key: "planning", tag: "планирование", label: "Планирование" },
  { key: "grooming", tag: "груминг", label: "Груминг" },
  { key: "analyst_sync", tag: "синк-аналитиков", label: "Синк аналитиков" },
  { key: "cluster_sync", tag: "синк-кластера", label: "Синк кластера" },
];

/** Нормализует тег: убирает # и пробелы, приводит к нижнему регистру. */
export function normalizeTag(tag: string): string {
  return tag.trim().replace(/^#+/, "").trim().toLowerCase();
}

/** Находит тип встречи по тегам (если среди них есть один из предустановленных). */
export function getMeetingType(tags: string[]): MeetingTypeInfo | null {
  const normalized = new Set(tags.map(normalizeTag));
  return MEETING_TYPES.find((type) => normalized.has(type.tag)) ?? null;
}

/**
 * Вытаскивает хэштеги (#груминг, #релиз) из текста: возвращает теги без #
 * и очищенный текст (строки без хэштегов, пустые строки убираются).
 */
export function extractHashtags(text: string): { tags: string[]; body: string } {
  const tags: string[] = [];
  const seen = new Set<string>();
  // Хэштег начинается с буквы или подчёркивания — чтобы «#1» не стал тегом.
  const hashtagRe = /#([\p{L}_][\p{L}\p{N}_-]*)/gu;

  const withoutTags = text.replace(hashtagRe, (_match, rawTag: string) => {
    const tag = normalizeTag(rawTag);
    if (tag.length > 0 && !seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
    return "";
  });

  const body = withoutTags
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/^[ \t]+/g, ""))
    .filter((line) => line.length > 0)
    .join("\n");

  return { tags, body };
}

export interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
  /** В архиве — скрыта из основного списка, но не удалена. */
  archived: boolean;
  /** "meeting" — заметка со встречи, помечается бейджем и попадает в «Дейли». */
  kind: NoteKind;
  /** Дата самой встречи YYYY-MM-DD (для kind="meeting"); null — берём дату создания. */
  meetingDate: string | null;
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

/** Результаты сквозного поиска по всем разделам. */
export interface SearchResults {
  query: string;
  tasks: { id: string; title: string; status: TaskStatus; sprintId: string | null }[];
  notes: {
    id: string;
    title: string;
    body: string;
    tags: string[];
    archived: boolean;
    kind: NoteKind;
  }[];
  goals: { id: string; title: string; status: GoalStatus; progress: number }[];
  releases: {
    id: string;
    name: string;
    version: string | null;
    plannedDate: string;
    status: ReleaseStatus;
  }[];
  sprints: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    closedAt: string | null;
  }[];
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

/** Локальная дата в формате YYYY-MM-DD (без UTC-сдвигов). */
export function localDateKey(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Сдвинуть дату YYYY-MM-DD на N дней (например, -1 — вчера). */
export function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

/** Дата встречи YYYY-MM-DD: явная meetingDate или дата создания как запасной вариант. */
export function getMeetingDateKey(
  note: Pick<Note, "meetingDate" | "createdAt">,
): string {
  return note.meetingDate ?? localDateKey(new Date(note.createdAt));
}

export interface DailyDiscussionItem {
  noteId: string;
  noteTitle: string;
  lineIndex: number;
  text: string;
}

export interface DailySummary {
  /** Дата самого дейли YYYY-MM-DD (на какой день собираем сводку). */
  date: string;
  /** Дата встреч, которые входят в сводку (обычно предыдущий день). */
  meetingsDate: string;
  /** Встречи за meetingsDate (заметки с kind = "meeting"). */
  meetings: Note[];
  /** Задачи, созданные из строк этих встреч. */
  tasks: TaskWithRelations[];
  /** Неразобранные строки встреч — что ещё обсудить / превратить в задачи. */
  discussion: DailyDiscussionItem[];
}

/**
 * Сводка «Дейли» на дату dailyDate: берём встречи за предыдущий день,
 * задачи из них и неразобранные строки.
 * Используется на вкладке «Встречи» и в Telegram (/daily и утренний дайджест).
 */
export function buildDailySummary(
  notes: Note[],
  tasks: TaskWithRelations[],
  dailyDate: string,
): DailySummary {
  const meetingsDate = shiftDateKey(dailyDate, -1);
  const meetings = notes
    .filter(
      (note) => note.kind === "meeting" && getMeetingDateKey(note) === meetingsDate,
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const meetingIds = new Set(meetings.map((meeting) => meeting.id));
  const relatedTasks = tasks.filter(
    (task) => task.sourceNoteId !== null && meetingIds.has(task.sourceNoteId),
  );

  const discussion: DailyDiscussionItem[] = [];
  for (const meeting of meetings) {
    meeting.body.split("\n").forEach((line, lineIndex) => {
      if (line.trim().length > 0) {
        discussion.push({
          noteId: meeting.id,
          noteTitle: meeting.title,
          lineIndex,
          text: line.trim(),
        });
      }
    });
  }

  return { date: dailyDate, meetingsDate, meetings, tasks: relatedTasks, discussion };
}

function formatDateRu(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}

function formatTimeRu(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Текст «Дейли» для Telegram: встречи за дату, задачи из них и что обсудить.
 */
export function buildDailyReport(summary: DailySummary): string {
  const dateRu = formatDateKeyRu(summary.date);
  const meetingsDateRu = formatDateKeyRu(summary.meetingsDate);
  const lines: string[] = [`Дейли на ${dateRu}`];

  lines.push("", `Встречи за ${meetingsDateRu} (${summary.meetings.length}):`);
  if (summary.meetings.length === 0) {
    lines.push("• Встреч не было.");
  } else {
    for (const meeting of summary.meetings) {
      const type = getMeetingType(meeting.tags);
      const typeLabel = type ? `${type.label} · ` : "";
      lines.push(`• ${meeting.title} (${formatTimeRu(meeting.createdAt)}) — ${typeLabel}встреча`);
      const bodyLines = meeting.body.split("\n").filter((line) => line.trim().length > 0);
      for (const line of bodyLines.slice(0, 8)) {
        lines.push(`  – ${line.trim()}`);
      }
      if (bodyLines.length > 8) lines.push(`  … ещё строк: ${bodyLines.length - 8}`);
    }
  }

  lines.push("", `Задачи из встреч (${summary.tasks.length}):`);
  if (summary.tasks.length === 0) {
    lines.push("• Задач пока нет — строки ещё не разобраны.");
  } else {
    for (const task of summary.tasks) {
      const assignee = task.assignee ? `, ${task.assignee}` : "";
      lines.push(`• ${task.title} — ${TASK_STATUS_LABELS[task.status]}${assignee}`);
    }
  }

  lines.push("", `Что обсудить (${summary.discussion.length}):`);
  if (summary.discussion.length === 0) {
    lines.push("• Всё разобрано.");
  } else {
    for (const item of summary.discussion) {
      lines.push(`• ${item.text}`);
    }
  }

  return lines.join("\n");
}

function formatDateKeyRu(value: string): string {
  const [year, month, day] = value.split("-");
  return year && month && day ? `${day}.${month}.${year}` : value;
}

/** Строки отчёта по целям — общая часть для отчёта по целям и недельного отчёта. */
function goalReportLines(goals: Goal[], now: Date): string[] {
  if (goals.length === 0) return ["Целей пока нет."];

  const weekAgo = now.getTime() - 7 * 86_400_000;

  return goals.map((goal, index) => {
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

    const due = goal.dueDate ? `, срок ${formatDateKeyRu(goal.dueDate)}` : "";

    return `${index + 1}. ${goal.title} — ${goal.progress}% (${GOAL_STATUS_LABELS[goal.status]})${due}; ${dynamics}`;
  });
}

/**
 * Текстовый отчёт по целям (для еженедельного чек-ина: веб и Telegram).
 * Показывает прогресс, статус, срок и изменение прогресса за последние 7 дней.
 */
export function buildGoalsReport(goals: Goal[], now: Date = new Date()): string {
  const header = `Отчёт по целям на ${formatDateRu(now)}`;
  return [header, "", ...goalReportLines(goals, now)].join("\n");
}

export interface WeeklyReportData {
  sprints: Sprint[];
  tasks: Task[];
  releases: Release[];
  goals: Goal[];
}

/**
 * Еженедельный отчёт для руководителя кластера:
 * спринт и статусы задач, блокеры, релизы с вехами и цели.
 */
export function buildWeeklyReport(data: WeeklyReportData, now: Date = new Date()): string {
  const { sprints, tasks, releases, goals } = data;
  const pad = (value: number) => String(value).padStart(2, "0");
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  const lines: string[] = [`Отчёт для руководителя кластера на ${formatDateRu(now)}`];

  // --- Спринт ---
  const activeSprint =
    sprints.find(
      (sprint) => !sprint.closedAt && sprint.startDate <= todayKey && todayKey <= sprint.endDate,
    ) ?? sprints.find((sprint) => !sprint.closedAt && sprint.endDate >= todayKey);

  if (activeSprint) {
    const progress = calcSprintProgress(
      activeSprint,
      tasks.filter((task) => task.sprintId === activeSprint.id),
      now,
    );
    let state = "в графике";
    if (progress.phase === "upcoming") state = "ещё не начался";
    else if (progress.phase === "finished") {
      state = progress.isBehind ? "завершён с долгом" : "завершён";
    } else if (progress.isBehind) {
      state = `отстаём на ${Math.abs(progress.deviation)} п.п.`;
    }

    lines.push(
      `Спринт «${activeSprint.name}»: ${progress.actualPercent}% (${progress.done}/${progress.total}), ожидается ${progress.expectedPercent}% — ${state}`,
    );
  } else {
    lines.push("Активного спринта нет.");
  }

  // --- Статусы задач ---
  const statusLine = TASK_STATUSES.map(
    (status) => `${TASK_STATUS_LABELS[status]}: ${tasks.filter((task) => task.status === status).length}`,
  ).join(" · ");
  lines.push("", `Задачи (${tasks.length}): ${statusLine}`);

  const overdue = tasks.filter(
    (task) => task.status !== "done" && task.dueDate !== null && task.dueDate < todayKey,
  );
  lines.push(`Просрочено: ${overdue.length}`);

  const blocked = tasks.filter((task) => task.status === "blocked");
  if (blocked.length > 0) {
    lines.push("Заблокированы:");
    for (const task of blocked.slice(0, 7)) {
      lines.push(`• ${task.title}`);
    }
  }

  // --- Релизы ---
  const activeReleases = releases.filter(
    (release) => release.status !== "released" && release.status !== "cancelled",
  );
  lines.push("", "Релизы:");
  if (activeReleases.length === 0) {
    lines.push("• Активных релизов нет.");
  } else {
    for (const release of activeReleases) {
      const readiness = calcReleaseReadiness(release, now);
      const flags: string[] = [];
      if (readiness.isAtRisk) flags.push("РИСК");
      if (readiness.hasOpenBlockers) {
        const open = release.blockers.filter((blocker) => !blocker.resolved).length;
        flags.push(`открытых блокеров: ${open}`);
      }
      if (readiness.overdueMilestones > 0) {
        flags.push(`просрочено вех: ${readiness.overdueMilestones}`);
      }

      const milestones = release.milestones
        .map((milestone) => {
          const status = calcMilestoneStatus(milestone, now);
          const mark =
            status.state === "done" ? "✅" : status.state === "overdue" ? "⚠" : "⏳";
          const date = milestone.plannedDate
            ? formatDateKeyRu(milestone.plannedDate)
            : "дата не задана";
          return `${milestone.title} ${date} ${mark}`;
        })
        .join(", ");

      const version = release.version ? ` v${release.version}` : "";
      const flagsText = flags.length > 0 ? ` [${flags.join(", ")}]` : "";
      lines.push(
        `• ${release.name}${version} — ${formatDateKeyRu(release.plannedDate)}, чек-лист ${readiness.checklistDone}/${readiness.checklistTotal}${milestones ? `, вехи: ${milestones}` : ""}${flagsText}`,
      );
    }
  }

  // --- Цели ---
  lines.push("", "Цели:", ...goalReportLines(goals, now));

  return lines.join("\n");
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
  {
    id: 5,
    title: "Story и фазы",
    description: "Story, фазы с владельцами и датами, справочник команды, Story из задачи",
    done: true,
  },
];
