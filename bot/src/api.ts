import type {
  AppSettings,
  Goal,
  Note,
  NoteKind,
  Release,
  Sprint,
  TaskWithRelations,
} from "@po-panel/shared";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:3000";

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`);
  if (!response.ok) {
    throw new Error(`API ${path}: HTTP ${response.status}`);
  }
  return (await response.json()) as T;
}

/** Бот читает данные через HTTP API — та же база, что и у веба. */
export const api = {
  settings: () => get<AppSettings>("/api/settings"),
  sprints: () => get<Sprint[]>("/api/sprints"),
  tasks: () => get<TaskWithRelations[]>("/api/tasks"),
  releases: () => get<Release[]>("/api/releases"),
  goals: () => get<Goal[]>("/api/goals"),
  notes: () => get<Note[]>("/api/notes"),
  createNote: async (data: {
    title: string;
    body: string;
    tags?: string[];
    kind?: NoteKind;
    meetingDate?: string | null;
  }): Promise<Note> => {
    const response = await fetch(`${API_URL}/api/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      let message = `API /api/notes: HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        // тело не JSON
      }
      throw new Error(message);
    }
    return (await response.json()) as Note;
  },
};
