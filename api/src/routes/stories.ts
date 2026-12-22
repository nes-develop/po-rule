import type { FastifyPluginAsync } from "fastify";
import { localDateKey } from "@po-panel/shared";
import { prisma } from "../db";
import { firstIssue, storyCreateSchema, storyUpdateSchema } from "../schemas";
import { storyInclude, toStory } from "../serialize";
import { parseSettings } from "./settings";

async function loadStory(id: string) {
  return prisma.story.findUnique({ where: { id }, include: storyInclude });
}

/** Шаблон фаз из настроек (по умолчанию аналитика → разработка → тестирование). */
async function loadPhaseTemplate(): Promise<string[]> {
  const rows = await prisma.setting.findMany();
  return parseSettings(rows).storyPhases;
}

/**
 * CRUD Story и продвижение фаз: /api/stories
 * Story — единица работы для команды; личные задачи к ней только привязываются
 * как источник (Task.storyId), но не входят в неё.
 */
export const storyRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/stories", async () => {
    const rows = await prisma.story.findMany({
      include: storyInclude,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toStory);
  });

  app.post("/api/stories", async (request, reply) => {
    const parsed = storyCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const data = parsed.data;

    // Если Story создаётся из задачи — задача должна существовать и быть свободной.
    let sourceTaskId: string | null = null;
    if (data.sourceTaskId) {
      const task = await prisma.task.findUnique({ where: { id: data.sourceTaskId } });
      if (!task) {
        return reply.code(400).send({ message: "Задача-источник не найдена" });
      }
      if (task.storyId) {
        return reply.code(400).send({ message: "Из этой задачи уже создана Story" });
      }
      sourceTaskId = task.id;
    }

    const phaseTemplate =
      data.phases && data.phases.length > 0
        ? null
        : await loadPhaseTemplate();

    const phases =
      data.phases && data.phases.length > 0
        ? data.phases.map((phase, index) => ({
            title: phase.title ?? phaseTemplate?.[index] ?? `Фаза ${index + 1}`,
            order: index,
            ownerId: phase.ownerId || null,
            plannedStart: phase.plannedStart || null,
            plannedEnd: phase.plannedEnd || null,
            actualStart: phase.actualStart || null,
            actualEnd: phase.actualEnd || null,
          }))
        : (phaseTemplate ?? []).map((title, index) => ({
            title,
            order: index,
            ownerId: null,
            plannedStart: null,
            plannedEnd: null,
            actualStart: null,
            actualEnd: null,
          }));

    const row = await prisma.story.create({
      data: {
        title: data.title,
        description: data.description || null,
        goalId: data.goalId || null,
        releaseId: data.releaseId || null,
        sprintId: data.sprintId || null,
        phases: { create: phases },
        ...(sourceTaskId ? { tasks: { connect: { id: sourceTaskId } } } : {}),
      },
      include: storyInclude,
    });
    return reply.code(201).send(toStory(row));
  });

  app.patch<{ Params: { id: string } }>("/api/stories/:id", async (request, reply) => {
    const parsed = storyUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const existing = await prisma.story.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Story не найдена" });
    }
    const data = parsed.data;

    if (data.phases) {
      for (const [index, phase] of data.phases.entries()) {
        const phaseData = {
          ...(phase.title !== undefined ? { title: phase.title } : {}),
          ...(phase.ownerId !== undefined ? { ownerId: phase.ownerId || null } : {}),
          ...(phase.plannedStart !== undefined
            ? { plannedStart: phase.plannedStart || null }
            : {}),
          ...(phase.plannedEnd !== undefined
            ? { plannedEnd: phase.plannedEnd || null }
            : {}),
          ...(phase.actualStart !== undefined
            ? { actualStart: phase.actualStart || null }
            : {}),
          ...(phase.actualEnd !== undefined ? { actualEnd: phase.actualEnd || null } : {}),
        };

        if (phase.id) {
          await prisma.storyPhase.updateMany({
            where: { id: phase.id, storyId: existing.id },
            data: phaseData,
          });
        } else {
          await prisma.storyPhase.create({
            data: {
              storyId: existing.id,
              title: phase.title ?? `Фаза ${index + 1}`,
              order: index,
              ...phaseData,
            },
          });
        }
      }
    }

    const row = await prisma.story.update({
      where: { id: existing.id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.description !== undefined ? { description: data.description || null } : {}),
        ...(data.goalId !== undefined ? { goalId: data.goalId || null } : {}),
        ...(data.releaseId !== undefined ? { releaseId: data.releaseId || null } : {}),
        ...(data.sprintId !== undefined ? { sprintId: data.sprintId || null } : {}),
      },
      include: storyInclude,
    });
    return toStory(row);
  });

  app.delete<{ Params: { id: string } }>("/api/stories/:id", async (request, reply) => {
    const existing = await prisma.story.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Story не найдена" });
    }
    await prisma.story.delete({ where: { id: existing.id } });
    return reply.code(204).send();
  });

  /**
   * «Продвинуть фазу»: текущей фазе ставим факт окончания (и старт, если не был),
   * следующей — факт старта. Один клик = передача работы дальше.
   */
  app.post<{ Params: { id: string } }>("/api/stories/:id/advance", async (request, reply) => {
    const story = await loadStory(request.params.id);
    if (!story) {
      return reply.code(404).send({ message: "Story не найдена" });
    }

    const phases = [...story.phases].sort((a, b) => a.order - b.order);
    const currentIndex = phases.findIndex((phase) => phase.actualEnd === null);
    if (currentIndex === -1) {
      return reply.code(400).send({ message: "Все фазы уже пройдены" });
    }

    const current = phases[currentIndex]!;
    const next = phases[currentIndex + 1];
    const today = localDateKey(new Date());

    await prisma.$transaction([
      prisma.storyPhase.update({
        where: { id: current.id },
        data: {
          actualStart: current.actualStart ?? today,
          actualEnd: current.actualEnd ?? today,
        },
      }),
      ...(next
        ? [
            prisma.storyPhase.update({
              where: { id: next.id },
              data: { actualStart: next.actualStart ?? today },
            }),
          ]
        : []),
    ]);

    const row = await loadStory(request.params.id);
    return toStory(row!);
  });
};
