import type { FastifyPluginAsync } from "fastify";
import { prisma } from "../db";
import { firstIssue, goalCreateSchema, goalUpdateSchema } from "../schemas";
import { goalInclude, toGoal } from "../serialize";

/** CRUD целей: /api/goals */
export const goalRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/goals", async () => {
    const rows = await prisma.goal.findMany({
      include: goalInclude,
      orderBy: { createdAt: "asc" },
    });
    return rows.map(toGoal);
  });

  app.post("/api/goals", async (request, reply) => {
    const parsed = goalCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const data = parsed.data;
    const progress = data.progress ?? 0;

    const row = await prisma.goal.create({
      data: {
        title: data.title,
        description: data.description || null,
        dueDate: data.dueDate || null,
        ...(data.status ? { status: data.status } : {}),
        progress,
        // Начальная точка истории — чтобы отчёт знал, с чего начинали.
        updates: { create: { progress } },
      },
      include: goalInclude,
    });
    return reply.code(201).send(toGoal(row));
  });

  app.patch<{ Params: { id: string } }>("/api/goals/:id", async (request, reply) => {
    const parsed = goalUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }

    const existing = await prisma.goal.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Цель не найдена" });
    }

    const data = parsed.data;
    // Если прогресс реально изменился — пишем запись в историю.
    const progressChanged = data.progress !== undefined && data.progress !== existing.progress;

    const row = await prisma.goal.update({
      where: { id: existing.id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined
          ? { description: data.description || null }
          : {}),
        ...(data.dueDate !== undefined ? { dueDate: data.dueDate || null } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.progress !== undefined ? { progress: data.progress } : {}),
        ...(progressChanged && data.progress !== undefined
          ? { updates: { create: { progress: data.progress } } }
          : {}),
      },
      include: goalInclude,
    });
    return toGoal(row);
  });

  app.delete<{ Params: { id: string } }>("/api/goals/:id", async (request, reply) => {
    const existing = await prisma.goal.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Цель не найдена" });
    }
    // Заметки не удаляются — у них просто обнулится goalId (onDelete: SetNull).
    await prisma.goal.delete({ where: { id: existing.id } });
    return reply.code(204).send();
  });
};
