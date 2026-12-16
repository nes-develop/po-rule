import type {
  AppSettings,
  Goal,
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
};
