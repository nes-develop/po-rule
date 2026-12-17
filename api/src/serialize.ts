import type {
  Goal as SharedGoal,
  GoalStatus,
  MilestoneKey,
  Note as SharedNote,
  NoteKind,
  Priority,
  Release as SharedRelease,
  ReleaseStatus,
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

/** Запрос релиза вместе с чек-листом, блокерами, вехами и связанными задачами. */
export const releaseInclude = {
  checklist: { orderBy: { order: "asc" } },
  blockers: true,
  milestones: { orderBy: { order: "asc" } },
  tasks: { select: { id: true, title: true, status: true } },
} satisfies Prisma.ReleaseInclude;

/** Запрос цели вместе с историей прогресса. */
export const goalInclude = {
  updates: {
    orderBy: { createdAt: "asc" },
    select: { progress: true, createdAt: true },
  },
} satisfies Prisma.GoalInclude;

export type SprintRow = Prisma.SprintGetPayload<object>;
export type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;
export type ReleaseRow = Prisma.ReleaseGetPayload<{ include: typeof releaseInclude }>;
export type GoalRow = Prisma.GoalGetPayload<{ include: typeof goalInclude }>;
export type NoteRow = Prisma.NoteGetPayload<object>;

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
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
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
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    sourceNoteId: row.sourceNoteId,
  };

  return {
    ...task,
    blockedBy: row.blockedBy.map((dependency) => toSummary(dependency.blocker)),
    blocks: row.blocks.map((dependency) => toSummary(dependency.blocked)),
  };
}

export function toRelease(row: ReleaseRow): SharedRelease {
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    plannedDate: row.plannedDate,
    status: row.status as ReleaseStatus,
    createdAt: row.createdAt.toISOString(),
    checklist: row.checklist.map((item) => ({
      id: item.id,
      title: item.title,
      done: item.done,
    })),
    blockers: row.blockers.map((blocker) => ({
      id: blocker.id,
      text: blocker.text,
      resolved: blocker.resolved,
    })),
    milestones: row.milestones.map((milestone) => ({
      id: milestone.id,
      key: milestone.key as MilestoneKey,
      title: milestone.title,
      plannedDate: milestone.plannedDate,
      done: milestone.done,
    })),
    tasks: row.tasks.map(toSummary),
  };
}

export function toGoal(row: GoalRow): SharedGoal {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    dueDate: row.dueDate,
    status: row.status as GoalStatus,
    progress: row.progress,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    updates: row.updates.map((update) => ({
      progress: update.progress,
      createdAt: update.createdAt.toISOString(),
    })),
  };
}

export function toNote(row: NoteRow): SharedNote {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    tags: row.tags
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0),
    archived: row.archived,
    kind: row.kind as NoteKind,
    meetingDate: row.meetingDate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    taskId: row.taskId,
    goalId: row.goalId,
    sprintId: row.sprintId,
  };
}
