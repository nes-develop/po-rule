import type { FastifyPluginAsync } from "fastify";
import { prisma } from "../db";
import { firstIssue, sprintCreateSchema, sprintUpdateSchema } from "../schemas";
import { toSprint } from "../serialize";

/** CRUD спринтов: /api/sprints */
export const sprintRoutes: FastifyPluginAsync = async (app) => {
  // Список спринтов — сначала самые свежие.
  app.get("/api/sprints", async () => {
    const rows = await prisma.sprint.findMany({ orderBy: { startDate: "desc" } });
    return rows.map(toSprint);
  });

  app.post("/api/sprints", async (request, reply) => {
    const parsed = sprintCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const data = parsed.data;
    const row = await prisma.sprint.create({
      data: {
        name: data.name,
        goal: data.goal ?? null,
        startDate: data.startDate,
        endDate: data.endDate,
        ...(data.deviationThreshold !== undefined
          ? { deviationThreshold: data.deviationThreshold }
          : {}),
      },
    });
    return reply.code(201).send(toSprint(row));
  });

  app.patch<{ Params: { id: string } }>("/api/sprints/:id", async (request, reply) => {
    const parsed = sprintUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }

    const existing = await prisma.sprint.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Спринт не найден" });
    }

    // Проверяем даты с учётом уже сохранённых значений.
    const startDate = parsed.data.startDate ?? existing.startDate;
    const endDate = parsed.data.endDate ?? existing.endDate;
    if (endDate < startDate) {
      return reply
        .code(400)
        .send({ message: "Дата конца не может быть раньше даты начала" });
    }

    const row = await prisma.sprint.update({
      where: { id: existing.id },
      data: {
        ...parsed.data,
        // Пустую строку цели превращаем в null.
        ...(parsed.data.goal !== undefined
          ? { goal: parsed.data.goal || null }
          : {}),
      },
    });
    return toSprint(row);
  });

  app.delete<{ Params: { id: string } }>("/api/sprints/:id", async (request, reply) => {
    const existing = await prisma.sprint.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Спринт не найден" });
    }
    // Задачи при удалении спринта не теряются: у них sprintId станет null.
    await prisma.sprint.delete({ where: { id: existing.id } });
    return reply.code(204).send();
  });
};
