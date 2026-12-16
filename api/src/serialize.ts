import type {
  Priority,
  Sprint,
  Task as SharedTask,
  TaskStatus,
  TaskSummary,
  TaskWithRelations,
} from "@po-panel/shared";
import type { Prisma } from "./generated/prisma/client";

/** Запрос задачи вместе с зависимостями (кто блокирует и кого блокирует она). */
export const taskInclude = {
  blockedBy: {
    include: {
      blocker: { select: { id: true, title: true, status: true } },
    },
  },
  blocks: {
    include: {
      blocked: { select: { id: true, title: true, status: true } },
    },
  },
} satisfies Prisma.TaskInclude;

export type SprintRow = Prisma.SprintGetPayload<object>;
export type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;

function toSummary(row: { id: string; title: string; status: string }): TaskSummary {
  return { id: row.id, title: row.title, status: row.status as TaskStatus };
}

export function toSprint(row: SprintRow): Sprint {
  return {
    id: row.id,
    name: row.name,
    goal: row.goal,
    startDate: row.startDate,
    endDate: row.endDate,
    deviationThreshold: row.deviationThreshold,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toTask(row: TaskRow): TaskWithRelations {
  const task: SharedTask = {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status as TaskStatus,
    priority: row.priority as Priority,
    assignee: row.assignee,
    sprintId: row.sprintId,
    dueDate: row.dueDate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };

  return {
    ...task,
    blockedBy: row.blockedBy.map((dependency) => toSummary(dependency.blocker)),
    blocks: row.blocks.map((dependency) => toSummary(dependency.blocked)),
  };
}
