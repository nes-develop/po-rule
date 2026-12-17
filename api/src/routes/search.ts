import type { FastifyPluginAsync } from "fastify";
import type {
  GoalStatus,
  NoteKind,
  ReleaseStatus,
  SearchResults,
  TaskStatus,
} from "@po-panel/shared";
import { prisma } from "../db";

/**
 * Сквозной поиск по задачам, заметкам, целям, релизам и спринтам.
 * Данных пока немного, поэтому фильтруем в JS — зато поиск не зависит
 * от регистра кириллицы в SQLite.
 */
export const searchRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: { q?: string } }>(
    "/api/search",
    async (request): Promise<SearchResults> => {
      const query = (request.query.q ?? "").trim();
      if (!query) {
        return { query: "", tasks: [], notes: [], goals: [], releases: [], sprints: [] };
      }

      const q = query.toLowerCase();
      const [tasks, notes, goals, releases, sprints] = await Promise.all([
        prisma.task.findMany({ orderBy: { updatedAt: "desc" } }),
        prisma.note.findMany({ orderBy: { updatedAt: "desc" } }),
        prisma.goal.findMany({ orderBy: { updatedAt: "desc" } }),
        prisma.release.findMany({ orderBy: { plannedDate: "asc" } }),
        prisma.sprint.findMany({ orderBy: { startDate: "desc" } }),
      ]);

      const has = (...values: (string | null | undefined)[]) =>
        values.some((value) => (value ?? "").toLowerCase().includes(q));

      return {
        query,
        tasks: tasks
          .filter((task) => has(task.title, task.description, task.assignee))
          .slice(0, 8)
          .map((task) => ({
            id: task.id,
            title: task.title,
            status: task.status as TaskStatus,
            sprintId: task.sprintId,
          })),
        notes: notes
          .filter((note) => has(note.title, note.body, note.tags))
          .slice(0, 8)
          .map((note) => ({
            id: note.id,
            title: note.title,
            body: note.body,
            tags: note.tags
              .split(",")
              .map((tag) => tag.trim())
              .filter((tag) => tag.length > 0),
            archived: note.archived,
            kind: note.kind as NoteKind,
          })),
        goals: goals
          .filter((goal) => has(goal.title, goal.description))
          .slice(0, 8)
          .map((goal) => ({
            id: goal.id,
            title: goal.title,
            status: goal.status as GoalStatus,
            progress: goal.progress,
          })),
        releases: releases
          .filter((release) => has(release.name, release.version))
          .slice(0, 8)
          .map((release) => ({
            id: release.id,
            name: release.name,
            version: release.version,
            plannedDate: release.plannedDate,
            status: release.status as ReleaseStatus,
          })),
        sprints: sprints
          .filter((sprint) => has(sprint.name, sprint.goal))
          .slice(0, 8)
          .map((sprint) => ({
            id: sprint.id,
            name: sprint.name,
            startDate: sprint.startDate,
            endDate: sprint.endDate,
            closedAt: sprint.closedAt ? sprint.closedAt.toISOString() : null,
          })),
      };
    },
  );
};
