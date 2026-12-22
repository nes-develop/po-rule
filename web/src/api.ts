import type {
  ApiError,
  AppSettings,
  Goal,
  GoalStatus,
  HealthResponse,
  MilestoneKey,
  Note,
  NoteKind,
  Priority,
  Release,
  ReleaseStatus,
  SearchResults,
  Sprint,
  Story,
  TaskStatus,
  TaskWithRelations,
  TeamMember,
} from "@shared";

/** Ошибка запроса с сообщением от API (или общим, если тело не JSON). */
export class ApiRequestError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let message = `Ошибка запроса (${response.status})`;
    try {
      const body = (await response.json()) as ApiError;
      if (body.message) message = body.message;
    } catch {
      // тело не JSON — оставляем общее сообщение
    }
    throw new ApiRequestError(message);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export interface SprintInput {
  name: string;
  goal?: string | null;
  startDate: string;
  endDate: string;
  deviationThreshold?: number;
}

export interface TaskInput {
  title: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: Priority;
  assignee?: string | null;
  sprintId?: string | null;
  dueDate?: string | null;
}

export interface ReleaseInput {
  name: string;
  version?: string | null;
  plannedDate: string;
  status?: ReleaseStatus;
  checklist?: { title: string; done?: boolean }[];
  blockers?: { text: string; resolved?: boolean }[];
  milestones?: {
    key: MilestoneKey;
    title: string;
    plannedDate?: string | null;
    done?: boolean;
  }[];
  taskIds?: string[];
}

export interface GoalInput {
  title: string;
  description?: string | null;
  dueDate?: string | null;
  status?: GoalStatus;
  progress?: number;
}

export interface NoteInput {
  title: string;
  body?: string;
  tags?: string[];
  archived?: boolean;
  kind?: NoteKind;
  meetingDate?: string | null;
  taskId?: string | null;
  goalId?: string | null;
  sprintId?: string | null;
}

export interface TeamMemberInput {
  name: string;
  role?: string | null;
}

export interface StoryPhaseInput {
  id?: string;
  title?: string;
  ownerId?: string | null;
  plannedStart?: string | null;
  plannedEnd?: string | null;
  actualStart?: string | null;
  actualEnd?: string | null;
  skipped?: boolean;
}

export interface StoryInput {
  title: string;
  description?: string | null;
  goalId?: string | null;
  releaseId?: string | null;
  sprintId?: string | null;
  sourceTaskId?: string | null;
  phases?: StoryPhaseInput[];
}

export const api = {
  health: () => request<HealthResponse>("/health"),

  listTeam: () => request<TeamMember[]>("/team"),
  createTeamMember: (data: TeamMemberInput) =>
    request<TeamMember>("/team", { method: "POST", body: JSON.stringify(data) }),
  updateTeamMember: (id: string, data: Partial<TeamMemberInput>) =>
    request<TeamMember>(`/team/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteTeamMember: (id: string) => request<void>(`/team/${id}`, { method: "DELETE" }),

  listStories: () => request<Story[]>("/stories"),
  createStory: (data: StoryInput) =>
    request<Story>("/stories", { method: "POST", body: JSON.stringify(data) }),
  updateStory: (id: string, data: Partial<StoryInput>) =>
    request<Story>(`/stories/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteStory: (id: string) => request<void>(`/stories/${id}`, { method: "DELETE" }),
  advanceStoryPhase: (id: string) =>
    request<Story>(`/stories/${id}/advance`, { method: "POST" }),

  listSprints: () => request<Sprint[]>("/sprints"),
  createSprint: (data: SprintInput) =>
    request<Sprint>("/sprints", { method: "POST", body: JSON.stringify(data) }),
  updateSprint: (id: string, data: Partial<SprintInput>) =>
    request<Sprint>(`/sprints/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteSprint: (id: string) => request<void>(`/sprints/${id}`, { method: "DELETE" }),
  /** Закрыть спринт; moveToSprintId: null — в бэклог, id — другой спринт, не передано — оставить. */
  closeSprint: (id: string, moveToSprintId?: string | null) =>
    request<Sprint>(`/sprints/${id}/close`, {
      method: "POST",
      body: JSON.stringify(
        moveToSprintId === undefined ? {} : { moveToSprintId },
      ),
    }),

  listTasks: () => request<TaskWithRelations[]>("/tasks"),
  createTask: (data: TaskInput) =>
    request<TaskWithRelations>("/tasks", { method: "POST", body: JSON.stringify(data) }),
  updateTask: (id: string, data: Partial<TaskInput>) =>
    request<TaskWithRelations>(`/tasks/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteTask: (id: string) => request<void>(`/tasks/${id}`, { method: "DELETE" }),

  listReleases: () => request<Release[]>("/releases"),
  createRelease: (data: ReleaseInput) =>
    request<Release>("/releases", { method: "POST", body: JSON.stringify(data) }),
  updateRelease: (id: string, data: Partial<ReleaseInput>) =>
    request<Release>(`/releases/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  updateMilestone: (
    releaseId: string,
    milestoneId: string,
    data: { title?: string; plannedDate?: string | null; done?: boolean },
  ) =>
    request<Release>(`/releases/${releaseId}/milestones/${milestoneId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteRelease: (id: string) => request<void>(`/releases/${id}`, { method: "DELETE" }),

  search: (query: string) =>
    request<SearchResults>(`/search?q=${encodeURIComponent(query)}`),

  getSettings: () => request<AppSettings>("/settings"),
  saveSettings: (data: AppSettings) =>
    request<AppSettings>("/settings", { method: "PUT", body: JSON.stringify(data) }),

  listGoals: () => request<Goal[]>("/goals"),
  createGoal: (data: GoalInput) =>
    request<Goal>("/goals", { method: "POST", body: JSON.stringify(data) }),
  updateGoal: (id: string, data: Partial<GoalInput>) =>
    request<Goal>(`/goals/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteGoal: (id: string) => request<void>(`/goals/${id}`, { method: "DELETE" }),

  listNotes: () => request<Note[]>("/notes"),
  createNote: (data: NoteInput) =>
    request<Note>("/notes", { method: "POST", body: JSON.stringify(data) }),
  updateNote: (id: string, data: Partial<NoteInput>) =>
    request<Note>(`/notes/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteNote: (id: string) => request<void>(`/notes/${id}`, { method: "DELETE" }),
  convertNoteLine: (noteId: string, lineIndex: number) =>
    request<{ note: Note; task: TaskWithRelations }>(`/notes/${noteId}/convert-line`, {
      method: "POST",
      body: JSON.stringify({ lineIndex }),
    }),

  addBlocker: (taskId: string, blockerId: string) =>
    request<TaskWithRelations>(`/tasks/${taskId}/blockers`, {
      method: "POST",
      body: JSON.stringify({ blockerId }),
    }),
  removeBlocker: (taskId: string, blockerId: string) =>
    request<TaskWithRelations>(`/tasks/${taskId}/blockers/${blockerId}`, {
      method: "DELETE",
    }),
};
