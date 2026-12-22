import type { FastifyPluginAsync } from "fastify";
import { prisma } from "../db";
import { firstIssue, teamMemberCreateSchema, teamMemberUpdateSchema } from "../schemas";
import { toTeamMember } from "../serialize";

/** Справочник команды: /api/team */
export const teamRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/team", async () => {
    const rows = await prisma.teamMember.findMany({ orderBy: { name: "asc" } });
    return rows.map(toTeamMember);
  });

  app.post("/api/team", async (request, reply) => {
    const parsed = teamMemberCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const row = await prisma.teamMember.create({
      data: {
        name: parsed.data.name,
        role: parsed.data.role || null,
      },
    });
    return reply.code(201).send(toTeamMember(row));
  });

  app.patch<{ Params: { id: string } }>("/api/team/:id", async (request, reply) => {
    const parsed = teamMemberUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }

    const existing = await prisma.teamMember.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Участник не найден" });
    }

    const row = await prisma.teamMember.update({
      where: { id: existing.id },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.role !== undefined ? { role: parsed.data.role || null } : {}),
      },
    });
    return toTeamMember(row);
  });

  app.delete<{ Params: { id: string } }>("/api/team/:id", async (request, reply) => {
    const existing = await prisma.teamMember.findUnique({ where: { id: request.params.id } });
    if (!existing) {
      return reply.code(404).send({ message: "Участник не найден" });
    }
    // У фаз просто обнулится ownerId (onDelete: SetNull).
    await prisma.teamMember.delete({ where: { id: existing.id } });
    return reply.code(204).send();
  });
};
