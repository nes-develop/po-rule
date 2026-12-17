import type { FastifyPluginAsync } from "fastify";
import { prisma } from "../db";
import {
  dependencyCreateSchema,
  firstIssue,
  taskCreateSchema,
  taskUpdateSchema,
} from "../schemas";
import { taskInclude, toTask } from "../serialize";

/**
 * Проверяет, создаст ли новая зависимость blocker → blocked цикл.
 * Идём по существующим рёбрам "blocks" от blocked и смотрим, не придём ли к blocker.
 */
function createsCycle(
  dependencies: { blockerId: string; blockedId: string }[],
  blockerId: string,
  blockedId: string,
): boolean {
  const edges = new Map<string, string[]>();
  for (const dependency of dependencies) {
    const list = edges.get(dependency.blockerId) ?? [];
    list.push(dependency.blockedId);
    edges.set(dependency.blockerId, list);
  }

  const stack = [blockedId];
  const visited = new Set<string>();
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (current === blockerId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    stack.push(...(edges.get(current) ?? []));
  }
  return false;
}

/** CRUD задач и зависимости: /api/tasks */
export const taskRoutes: FastifyPluginAsync = async (app) => {
  // ?sprintId=... — необязательный фильтр по спринту.
  app.get<{ Querystring: { sprintId?: string } }>("/api/tasks", async (request) => {
    const { sprintId } = request.query;
    const rows = await prisma.task.findMany({
      where: sprintId ? { sprintId } : undefined,
      include: taskInclude,
      orderBy: { createdAt: "asc" },
    });
    return rows.map(toTask);
  });

  app.post("/api/tasks", async (request, reply) => {
    const parsed = taskCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const data = parsed.data;

    if (data.sprintId) {
      const sprint = await prisma.sprint.findUnique({ where: { id: data.sprintId } });
      if (!sprint) {
        return reply.code(400).send({ message: "Указанный спринт не найден" });
      }
    }

    const row = await prisma.task.create({
      data: {
        title: data.title,
        description: data.description || null,
        ...(data.status ? { status: data.status } : {}),
        ...(data.priority ? { priority: data.priority } : {}),
        assignee: data.assignee || null,
        sprintId: data.sprintId || null,
        dueDate: data.dueDate || null,
        completedAt: data.status === "done" ? new Date() : null,
      },
      include: taskInclude,
    });
    return reply.code(201).send(toTask(row));
  });

  app.patch<{ Params: { id: string } }>("/api/tasks/:id", async (request, reply) => {
    const parsed = taskUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }

    const existing = await prisma.task.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Задача не найдена" });
    }

    const data = parsed.data;
    if (data.sprintId) {
      const sprint = await prisma.sprint.findUnique({ where: { id: data.sprintId } });
      if (!sprint) {
        return reply.code(400).send({ message: "Указанный спринт не найден" });
      }
    }

    // completedAt ставим при переходе в "Готово" и обнуляем при возврате из него.
    const completedAtPatch =
      data.status === undefined
        ? {}
        : data.status === "done"
          ? existing.completedAt
            ? {}
            : { completedAt: new Date() }
          : existing.completedAt
            ? { completedAt: null }
            : {};

    const row = await prisma.task.update({
      where: { id: existing.id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined
          ? { description: data.description || null }
          : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...completedAtPatch,
        ...(data.priority !== undefined ? { priority: data.priority } : {}),
        ...(data.assignee !== undefined ? { assignee: data.assignee || null } : {}),
        ...(data.sprintId !== undefined ? { sprintId: data.sprintId || null } : {}),
        ...(data.dueDate !== undefined ? { dueDate: data.dueDate || null } : {}),
      },
      include: taskInclude,
    });
    return toTask(row);
  });

  app.delete<{ Params: { id: string } }>("/api/tasks/:id", async (request, reply) => {
    const existing = await prisma.task.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Задача не найдена" });
    }
    // Зависимости удалятся каскадно (onDelete: Cascade в схеме).
    await prisma.task.delete({ where: { id: existing.id } });
    return reply.code(204).send();
  });

  // --- Зависимости ---------------------------------------------------------

  // Добавить блокер к задаче :id: blocker блокирует :id.
  app.post<{ Params: { id: string } }>(
    "/api/tasks/:id/blockers",
    async (request, reply) => {
      const parsed = dependencyCreateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ message: firstIssue(parsed.error) });
      }

      const blockedId = request.params.id;
      const blockerId = parsed.data.blockerId;

      if (blockerId === blockedId) {
        return reply.code(400).send({ message: "Задача не может блокировать сама себя" });
      }

      const [blocked, blocker] = await Promise.all([
        prisma.task.findUnique({ where: { id: blockedId } }),
        prisma.task.findUnique({ where: { id: blockerId } }),
      ]);
      if (!blocked || !blocker) {
        return reply.code(404).send({ message: "Задача не найдена" });
      }

      const dependencies = await prisma.taskDependency.findMany({
        select: { blockerId: true, blockedId: true },
      });

      const alreadyExists = dependencies.some(
        (d) => d.blockerId === blockerId && d.blockedId === blockedId,
      );
      if (alreadyExists) {
        return reply.code(409).send({ message: "Такая зависимость уже есть" });
      }

      if (createsCycle(dependencies, blockerId, blockedId)) {
        return reply
          .code(400)
          .send({ message: "Нельзя добавить зависимость: получится цикл" });
      }

      await prisma.taskDependency.create({ data: { blockerId, blockedId } });

      const row = await prisma.task.findUniqueOrThrow({
        where: { id: blockedId },
        include: taskInclude,
      });
      return reply.code(201).send(toTask(row));
    },
  );

  // Убрать блокер blockerId у задачи :id.
  app.delete<{ Params: { id: string; blockerId: string } }>(
    "/api/tasks/:id/blockers/:blockerId",
    async (request, reply) => {
      const { id, blockerId } = request.params;
      const dependency = await prisma.taskDependency.findUnique({
        where: { blockerId_blockedId: { blockerId, blockedId: id } },
      });
      if (!dependency) {
        return reply.code(404).send({ message: "Зависимость не найдена" });
      }
      await prisma.taskDependency.delete({ where: { id: dependency.id } });

      const row = await prisma.task.findUniqueOrThrow({
        where: { id },
        include: taskInclude,
      });
      return toTask(row);
    },
  );
};
