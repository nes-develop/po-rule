import type { FastifyPluginAsync } from "fastify";
import { normalizeTag } from "@po-panel/shared";
import { prisma } from "../db";
import {
  convertLineSchema,
  firstIssue,
  noteCreateSchema,
  noteUpdateSchema,
} from "../schemas";
import { taskInclude, toNote, toTask } from "../serialize";

/** Проверяет, что привязанные сущности существуют. Возвращает текст ошибки или null. */
async function validateLinks(data: {
  taskId?: string | null;
  goalId?: string | null;
  sprintId?: string | null;
}): Promise<string | null> {
  if (data.taskId) {
    const task = await prisma.task.findUnique({ where: { id: data.taskId } });
    if (!task) return "Задача не найдена";
  }
  if (data.goalId) {
    const goal = await prisma.goal.findUnique({ where: { id: data.goalId } });
    if (!goal) return "Цель не найдена";
  }
  if (data.sprintId) {
    const sprint = await prisma.sprint.findUnique({ where: { id: data.sprintId } });
    if (!sprint) return "Спринт не найден";
  }
  return null;
}

function joinTags(tags: string[]): string {
  const normalized: string[] = [];
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (tag.length > 0 && !normalized.includes(tag)) normalized.push(tag);
  }
  return normalized.join(",");
}

/** CRUD заметок: /api/notes */
export const noteRoutes: FastifyPluginAsync = async (app) => {
  // Свежие заметки сверху.
  app.get("/api/notes", async () => {
    const rows = await prisma.note.findMany({ orderBy: { updatedAt: "desc" } });
    return rows.map(toNote);
  });

  app.post("/api/notes", async (request, reply) => {
    const parsed = noteCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const data = parsed.data;

    const linkError = await validateLinks(data);
    if (linkError) {
      return reply.code(400).send({ message: linkError });
    }

    const row = await prisma.note.create({
      data: {
        title: data.title,
        body: data.body ?? "",
        tags: joinTags(data.tags ?? []),
        ...(data.archived !== undefined ? { archived: data.archived } : {}),
        ...(data.kind !== undefined ? { kind: data.kind } : {}),
        ...(data.meetingDate !== undefined
          ? { meetingDate: data.meetingDate || null }
          : {}),
        taskId: data.taskId || null,
        goalId: data.goalId || null,
        sprintId: data.sprintId || null,
      },
    });
    return reply.code(201).send(toNote(row));
  });

  app.patch<{ Params: { id: string } }>("/api/notes/:id", async (request, reply) => {
    const parsed = noteUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }

    const existing = await prisma.note.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Заметка не найдена" });
    }

    const data = parsed.data;
    const linkError = await validateLinks(data);
    if (linkError) {
      return reply.code(400).send({ message: linkError });
    }

    const row = await prisma.note.update({
      where: { id: existing.id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.body !== undefined ? { body: data.body } : {}),
        ...(data.tags !== undefined ? { tags: joinTags(data.tags) } : {}),
        ...(data.archived !== undefined ? { archived: data.archived } : {}),
        ...(data.kind !== undefined ? { kind: data.kind } : {}),
        ...(data.meetingDate !== undefined
          ? { meetingDate: data.meetingDate || null }
          : {}),
        ...(data.taskId !== undefined ? { taskId: data.taskId || null } : {}),
        ...(data.goalId !== undefined ? { goalId: data.goalId || null } : {}),
        ...(data.sprintId !== undefined ? { sprintId: data.sprintId || null } : {}),
      },
    });
    return toNote(row);
  });

  app.delete<{ Params: { id: string } }>("/api/notes/:id", async (request, reply) => {
    const existing = await prisma.note.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Заметка не найдена" });
    }
    await prisma.note.delete({ where: { id: existing.id } });
    return reply.code(204).send();
  });

  // Превратить строку заметки в задачу: строка убирается из текста,
  // задача создаётся в том же спринте, что привязан к заметке.
  app.post<{ Params: { id: string } }>(
    "/api/notes/:id/convert-line",
    async (request, reply) => {
      const parsed = convertLineSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ message: firstIssue(parsed.error) });
      }

      const note = await prisma.note.findUnique({ where: { id: request.params.id } });
      if (!note) {
        return reply.code(404).send({ message: "Заметка не найдена" });
      }

      const lines = note.body.split("\n");
      const line = lines[parsed.data.lineIndex];
      if (line === undefined) {
        return reply.code(400).send({ message: "Строка не найдена" });
      }
      const title = line.trim();
      if (title.length === 0) {
        return reply.code(400).send({ message: "Строка пустая — не из чего делать задачу" });
      }

      // Убираем строку из заметки.
      lines.splice(parsed.data.lineIndex, 1);
      const newBody = lines.join("\n");

      // Транзакция: либо создаётся задача и строка убирается из заметки, либо ничего.
      const [taskRow, noteRow] = await prisma.$transaction([
        prisma.task.create({
          data: {
            title,
            description: `${note.kind === "meeting" ? "Из встречи" : "Из заметки"} «${note.title}»`,
            sprintId: note.sprintId,
            sourceNoteId: note.id,
          },
          include: taskInclude,
        }),
        prisma.note.update({
          where: { id: note.id },
          data: { body: newBody },
        }),
      ]);

      return reply.code(201).send({ note: toNote(noteRow), task: toTask(taskRow) });
    },
  );
};
