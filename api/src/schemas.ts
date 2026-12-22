import { z } from "zod";

/** Дата без времени, строго YYYY-MM-DD. */
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ожидается дата в формате YYYY-MM-DD");

const taskStatus = z.enum(["todo", "in_progress", "review", "blocked", "done"]);
const priority = z.enum(["low", "medium", "high", "critical"]);

// --- Спринты ---------------------------------------------------------------

export const sprintCreateSchema = z
  .object({
    name: z.string().trim().min(1, "Название спринта обязательно"),
    goal: z.string().trim().nullable().optional(),
    startDate: dateString,
    endDate: dateString,
    deviationThreshold: z.number().int().min(0).max(100).optional(),
  })
  .refine((data) => data.endDate >= data.startDate, {
    message: "Дата конца не может быть раньше даты начала",
    path: ["endDate"],
  });

export const sprintUpdateSchema = z.object({
  name: z.string().trim().min(1, "Название спринта обязательно").optional(),
  goal: z.string().trim().nullable().optional(),
  startDate: dateString.optional(),
  endDate: dateString.optional(),
  deviationThreshold: z.number().int().min(0).max(100).optional(),
});

export const sprintCloseSchema = z.object({
  /**
   * Куда перенести незакрытые задачи:
   * не передано — оставить в спринте, null — в бэклог, строка — id спринта.
   */
  moveToSprintId: z.string().nullable().optional(),
});

// --- Задачи ----------------------------------------------------------------

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, "Название задачи обязательно"),
  description: z.string().nullable().optional(),
  status: taskStatus.optional(),
  priority: priority.optional(),
  assignee: z.string().trim().nullable().optional(),
  sprintId: z.string().nullable().optional(),
  dueDate: dateString.nullable().optional(),
});

export const taskUpdateSchema = taskCreateSchema.partial();

export const dependencyCreateSchema = z.object({
  blockerId: z.string().min(1, "Укажите задачу-блокер"),
});

// --- Релизы ----------------------------------------------------------------

const releaseStatus = z.enum(["planned", "in_progress", "nt", "released", "cancelled"]);

const checklistItemSchema = z.object({
  title: z.string().trim().min(1, "Название пункта чек-листа обязательно"),
  done: z.boolean().optional(),
});

const releaseBlockerSchema = z.object({
  text: z.string().trim().min(1, "Текст блокера обязателен"),
  resolved: z.boolean().optional(),
});

const milestoneSchema = z.object({
  key: z.enum(["nt", "psi", "ift"]),
  title: z.string().trim().min(1, "Название вехи обязательно"),
  plannedDate: dateString.nullable().optional(),
  done: z.boolean().optional(),
});

export const milestoneUpdateSchema = z.object({
  title: z.string().trim().min(1, "Название вехи обязательно").optional(),
  plannedDate: dateString.nullable().optional(),
  done: z.boolean().optional(),
});

export const releaseCreateSchema = z.object({
  name: z.string().trim().min(1, "Название релиза обязательно"),
  version: z.string().trim().nullable().optional(),
  plannedDate: dateString,
  status: releaseStatus.optional(),
  checklist: z.array(checklistItemSchema).optional(),
  blockers: z.array(releaseBlockerSchema).optional(),
  milestones: z.array(milestoneSchema).optional(),
  taskIds: z.array(z.string()).optional(),
});

export const releaseUpdateSchema = releaseCreateSchema.partial();

// --- Цели ------------------------------------------------------------------

const goalStatus = z.enum(["active", "at_risk", "done", "cancelled"]);

export const goalCreateSchema = z.object({
  title: z.string().trim().min(1, "Название цели обязательно"),
  description: z.string().nullable().optional(),
  dueDate: dateString.nullable().optional(),
  status: goalStatus.optional(),
  progress: z.number().int().min(0, "Прогресс от 0 до 100").max(100, "Прогресс от 0 до 100").optional(),
});

export const goalUpdateSchema = goalCreateSchema.partial();

// --- Заметки ---------------------------------------------------------------

export const noteCreateSchema = z.object({
  title: z.string().trim().min(1, "Заголовок заметки обязателен"),
  body: z.string().optional(),
  tags: z.array(z.string().trim().min(1)).optional(),
  archived: z.boolean().optional(),
  kind: z.enum(["note", "meeting"]).optional(),
  meetingDate: dateString.nullable().optional(),
  taskId: z.string().nullable().optional(),
  goalId: z.string().nullable().optional(),
  sprintId: z.string().nullable().optional(),
});

export const noteUpdateSchema = noteCreateSchema.partial();

export const convertLineSchema = z.object({
  lineIndex: z.number().int().min(0, "Некорректный номер строки"),
});

// --- Команда ---------------------------------------------------------------

export const teamMemberCreateSchema = z.object({
  name: z.string().trim().min(1, "Имя участника обязательно"),
  role: z.string().trim().nullable().optional(),
});

export const teamMemberUpdateSchema = teamMemberCreateSchema.partial();

// --- Story -----------------------------------------------------------------

const storyPhaseInputSchema = z.object({
  id: z.string().optional(),
  title: z.string().trim().min(1, "Название фазы обязательно").optional(),
  ownerId: z.string().nullable().optional(),
  plannedStart: dateString.nullable().optional(),
  plannedEnd: dateString.nullable().optional(),
  actualStart: dateString.nullable().optional(),
  actualEnd: dateString.nullable().optional(),
  skipped: z.boolean().optional(),
});

export const storyCreateSchema = z.object({
  title: z.string().trim().min(1, "Название Story обязательно"),
  description: z.string().nullable().optional(),
  goalId: z.string().nullable().optional(),
  releaseId: z.string().nullable().optional(),
  sprintId: z.string().nullable().optional(),
  sourceTaskId: z.string().nullable().optional(),
  phases: z.array(storyPhaseInputSchema).optional(),
});

export const storyUpdateSchema = storyCreateSchema
  .omit({ sourceTaskId: true })
  .partial();

// --- Настройки -------------------------------------------------------------

const timeString = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Время в формате HH:MM");

export const settingsSchema = z.object({
  digestTime: timeString,
  goalsCheckinDay: z.number().int().min(1).max(7),
  goalsCheckinTime: timeString,
  blockerAlertHours: z.number().int().min(1).max(168),
  releaseRiskDays: z.number().int().min(1).max(30),
  defaultReleaseChecklist: z.array(z.string().trim().min(1)),
  storyPhases: z.array(z.string().trim().min(1)).min(1, "Нужна хотя бы одна фаза"),
});

/** Достаёт первое человекочитаемое сообщение об ошибке валидации. */
export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Некорректные данные";
}
