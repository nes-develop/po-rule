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

export const releaseCreateSchema = z.object({
  name: z.string().trim().min(1, "Название релиза обязательно"),
  version: z.string().trim().nullable().optional(),
  plannedDate: dateString,
  status: releaseStatus.optional(),
  checklist: z.array(checklistItemSchema).optional(),
  blockers: z.array(releaseBlockerSchema).optional(),
  taskIds: z.array(z.string()).optional(),
});

export const releaseUpdateSchema = releaseCreateSchema.partial();

/** Достаёт первое человекочитаемое сообщение об ошибке валидации. */
export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Некорректные данные";
}
