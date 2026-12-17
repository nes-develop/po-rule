import type { FastifyPluginAsync } from "fastify";
import { DEFAULT_RELEASE_MILESTONES } from "@po-panel/shared";
import { prisma } from "../db";
import {
  firstIssue,
  milestoneUpdateSchema,
  releaseCreateSchema,
  releaseUpdateSchema,
} from "../schemas";
import { releaseInclude, toRelease } from "../serialize";
import { parseSettings } from "./settings";

/** Проверяет, что все переданные id задач существуют. Возвращает текст ошибки или null. */
async function validateTaskIds(taskIds: string[]): Promise<string | null> {
  if (taskIds.length === 0) return null;
  const unique = [...new Set(taskIds)];
  const found = await prisma.task.count({ where: { id: { in: unique } } });
  return found === unique.length ? null : "Некоторые задачи не найдены";
}

/** CRUD релизов: /api/releases */
export const releaseRoutes: FastifyPluginAsync = async (app) => {
  // Список релизов — ближайшие даты сверху.
  app.get("/api/releases", async () => {
    const rows = await prisma.release.findMany({
      include: releaseInclude,
      orderBy: { plannedDate: "asc" },
    });
    return rows.map(toRelease);
  });

  app.post("/api/releases", async (request, reply) => {
    const parsed = releaseCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const data = parsed.data;

    const taskIds = data.taskIds ?? [];
    const taskError = await validateTaskIds(taskIds);
    if (taskError) {
      return reply.code(400).send({ message: taskError });
    }

    // Если чек-лист не передан — берём шаблон из настроек (по умолчанию с ПСИ и ИФТ).
    const settings = parseSettings(await prisma.setting.findMany());
    const checklist: { title: string; done?: boolean }[] =
      data.checklist ??
      settings.defaultReleaseChecklist.map((title) => ({ title, done: false }));

    // Вехи создаём всегда: переданные из формы или стандартные НТ/ПСИ/ИФТ.
    const milestones =
      data.milestones ??
      DEFAULT_RELEASE_MILESTONES.map((item) => ({
        key: item.key,
        title: item.title,
        plannedDate: null,
        done: false,
      }));

    const row = await prisma.release.create({
      data: {
        name: data.name,
        version: data.version || null,
        plannedDate: data.plannedDate,
        ...(data.status ? { status: data.status } : {}),
        checklist: {
          create: checklist.map((item, index) => ({
            title: item.title,
            done: item.done ?? false,
            order: index,
          })),
        },
        blockers: {
          create: (data.blockers ?? []).map((blocker) => ({
            text: blocker.text,
            resolved: blocker.resolved ?? false,
          })),
        },
        milestones: {
          create: milestones.map((milestone, index) => ({
            key: milestone.key,
            title: milestone.title,
            plannedDate: milestone.plannedDate || null,
            done: milestone.done ?? false,
            order: index,
          })),
        },
        tasks: taskIds.length > 0 ? { connect: taskIds.map((id) => ({ id })) } : undefined,
      },
      include: releaseInclude,
    });
    return reply.code(201).send(toRelease(row));
  });

  app.patch<{ Params: { id: string } }>("/api/releases/:id", async (request, reply) => {
    const parsed = releaseUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }

    const existing = await prisma.release.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Релиз не найден" });
    }

    const data = parsed.data;

    if (data.taskIds !== undefined) {
      const taskError = await validateTaskIds(data.taskIds);
      if (taskError) {
        return reply.code(400).send({ message: taskError });
      }
    }

    // Чек-лист и блокеры заменяем целиком: форма присылает актуальный список.
    if (data.checklist !== undefined) {
      await prisma.checklistItem.deleteMany({ where: { releaseId: existing.id } });
    }
    if (data.blockers !== undefined) {
      await prisma.releaseBlocker.deleteMany({ where: { releaseId: existing.id } });
    }
    if (data.milestones !== undefined) {
      await prisma.releaseMilestone.deleteMany({ where: { releaseId: existing.id } });
    }

    const row = await prisma.release.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.version !== undefined ? { version: data.version || null } : {}),
        ...(data.plannedDate !== undefined ? { plannedDate: data.plannedDate } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.checklist !== undefined
          ? {
              checklist: {
                create: data.checklist.map((item, index) => ({
                  title: item.title,
                  done: item.done ?? false,
                  order: index,
                })),
              },
            }
          : {}),
        ...(data.blockers !== undefined
          ? {
              blockers: {
                create: data.blockers.map((blocker) => ({
                  text: blocker.text,
                  resolved: blocker.resolved ?? false,
                })),
              },
            }
          : {}),
        ...(data.milestones !== undefined
          ? {
              milestones: {
                create: data.milestones.map((milestone, index) => ({
                  key: milestone.key,
                  title: milestone.title,
                  plannedDate: milestone.plannedDate || null,
                  done: milestone.done ?? false,
                  order: index,
                })),
              },
            }
          : {}),
        ...(data.taskIds !== undefined
          ? { tasks: { set: data.taskIds.map((id) => ({ id })) } }
          : {}),
      },
      include: releaseInclude,
    });
    return toRelease(row);
  });

  // Быстрое обновление вехи из карточки релиза: дата и/или отметка "пройдена".
  app.patch<{ Params: { id: string; milestoneId: string } }>(
    "/api/releases/:id/milestones/:milestoneId",
    async (request, reply) => {
      const parsed = milestoneUpdateSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ message: firstIssue(parsed.error) });
      }

      const milestone = await prisma.releaseMilestone.findUnique({
        where: { id: request.params.milestoneId },
      });
      if (!milestone || milestone.releaseId !== request.params.id) {
        return reply.code(404).send({ message: "Веха не найдена" });
      }

      const data = parsed.data;
      await prisma.releaseMilestone.update({
        where: { id: milestone.id },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.plannedDate !== undefined
            ? { plannedDate: data.plannedDate || null }
            : {}),
          ...(data.done !== undefined ? { done: data.done } : {}),
        },
      });

      const row = await prisma.release.findUniqueOrThrow({
        where: { id: request.params.id },
        include: releaseInclude,
      });
      return toRelease(row);
    },
  );

  app.delete<{ Params: { id: string } }>("/api/releases/:id", async (request, reply) => {
    const existing = await prisma.release.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Релиз не найден" });
    }
    await prisma.release.delete({ where: { id: existing.id } });
    return reply.code(204).send();
  });
};
