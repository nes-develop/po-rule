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
  Story as SharedStory,
  StoryPhase as SharedStoryPhase,
  Task as SharedTask,
  TaskStatus,
  TaskSummary,
  TaskWithRelations,
  TeamMember as SharedTeamMember,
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

/** Запрос релиза вместе с чек-листом, блокерами, вехами, задачами и Story. */
export const releaseInclude = {
  checklist: { orderBy: { order: "asc" } },
  blockers: true,
  milestones: { orderBy: { order: "asc" } },
  tasks: { select: { id: true, title: true, status: true } },
  stories: {
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      title: true,
      sprint: { select: { id: true, name: true } },
      phases: { select: { actualEnd: true, skipped: true } },
    },
  },
} satisfies Prisma.ReleaseInclude;

/** Запрос цели вместе с историей прогресса. */
export const goalInclude = {
  updates: {
    orderBy: { createdAt: "asc" },
    select: { progress: true, createdAt: true },
  },
} satisfies Prisma.GoalInclude;

/** Запрос Story вместе с фазами, владельцами фаз и привязками. */
export const storyInclude = {
  phases: {
    orderBy: { order: "asc" },
    include: { owner: true },
  },
  goal: { select: { id: true, title: true } },
  release: { select: { id: true, name: true, status: true } },
  sprint: { select: { id: true, name: true } },
} satisfies Prisma.StoryInclude;

export type SprintRow = Prisma.SprintGetPayload<object>;
export type TaskRow = Prisma.TaskGetPayload<{ include: typeof taskInclude }>;
export type ReleaseRow = Prisma.ReleaseGetPayload<{ include: typeof releaseInclude }>;
export type GoalRow = Prisma.GoalGetPayload<{ include: typeof goalInclude }>;
export type NoteRow = Prisma.NoteGetPayload<object>;
export type TeamMemberRow = Prisma.TeamMemberGetPayload<object>;
export type StoryRow = Prisma.StoryGetPayload<{ include: typeof storyInclude }>;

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
    storyId: row.storyId,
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
    stories: row.stories.map((story) => {
      const activePhases = story.phases.filter((phase) => !phase.skipped);
      const phasesTotal = activePhases.length;
      const phasesDone = activePhases.filter((phase) => phase.actualEnd !== null).length;
      return {
        id: story.id,
        title: story.title,
        phasesDone,
        phasesTotal,
        phasesCompleted: phasesTotal > 0 && phasesDone === phasesTotal,
        sprint: story.sprint,
      };
    }),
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

export function toTeamMember(row: TeamMemberRow): SharedTeamMember {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toStory(row: StoryRow): SharedStory {
  const phases: SharedStoryPhase[] = row.phases.map((phase) => ({
    id: phase.id,
    storyId: phase.storyId,
    title: phase.title,
    order: phase.order,
    ownerId: phase.ownerId,
    owner: phase.owner ? toTeamMember(phase.owner) : null,
    plannedStart: phase.plannedStart,
    plannedEnd: phase.plannedEnd,
    actualStart: phase.actualStart,
    actualEnd: phase.actualEnd,
    skipped: phase.skipped,
  }));

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    goalId: row.goalId,
    releaseId: row.releaseId,
    sprintId: row.sprintId,
    goal: row.goal,
    release: row.release
      ? { ...row.release, status: row.release.status as ReleaseStatus }
      : null,
    sprint: row.sprint,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    phases,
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
