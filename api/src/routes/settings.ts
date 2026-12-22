import type { FastifyPluginAsync } from "fastify";
import { DEFAULT_SETTINGS, type AppSettings } from "@po-panel/shared";
import { prisma } from "../db";
import { firstIssue, settingsSchema } from "../schemas";

/**
 * Настройки хранятся в таблице Setting как пары ключ-значение.
 * Наружу отдаём один объект с дефолтами на случай, если что-то ещё не сохранено.
 */
export function parseSettings(rows: { key: string; value: string }[]): AppSettings {
  const map = new Map(rows.map((row) => [row.key, row.value]));
  const raw = (key: string) => map.get(key);

  const result: AppSettings = { ...DEFAULT_SETTINGS };

  if (raw("digestTime")) result.digestTime = raw("digestTime")!;
  if (raw("goalsCheckinTime")) result.goalsCheckinTime = raw("goalsCheckinTime")!;
  if (raw("goalsCheckinDay")) {
    const day = Number(raw("goalsCheckinDay"));
    if (Number.isInteger(day) && day >= 1 && day <= 7) result.goalsCheckinDay = day;
  }
  if (raw("blockerAlertHours")) {
    const hours = Number(raw("blockerAlertHours"));
    if (Number.isFinite(hours)) result.blockerAlertHours = hours;
  }
  if (raw("releaseRiskDays")) {
    const days = Number(raw("releaseRiskDays"));
    if (Number.isFinite(days)) result.releaseRiskDays = days;
  }
  if (raw("defaultReleaseChecklist")) {
    try {
      const list = JSON.parse(raw("defaultReleaseChecklist")!) as unknown;
      if (Array.isArray(list) && list.every((item) => typeof item === "string")) {
        result.defaultReleaseChecklist = list;
      }
    } catch {
      // повреждённое значение — оставляем дефолт
    }
  }
  if (raw("storyPhases")) {
    try {
      const list = JSON.parse(raw("storyPhases")!) as unknown;
      if (
        Array.isArray(list) &&
        list.length > 0 &&
        list.every((item) => typeof item === "string")
      ) {
        result.storyPhases = list;
      }
    } catch {
      // повреждённое значение — оставляем дефолт
    }
  }

  return result;
}

/** Настройки приложения: /api/settings */
export const settingsRoutes: FastifyPluginAsync = async (app) => {
  app.get("/api/settings", async () => {
    const rows = await prisma.setting.findMany();
    return parseSettings(rows);
  });

  app.put("/api/settings", async (request, reply) => {
    const parsed = settingsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ message: firstIssue(parsed.error) });
    }
    const data = parsed.data;

    const values: [string, string][] = [
      ["digestTime", data.digestTime],
      ["goalsCheckinDay", String(data.goalsCheckinDay)],
      ["goalsCheckinTime", data.goalsCheckinTime],
      ["blockerAlertHours", String(data.blockerAlertHours)],
      ["releaseRiskDays", String(data.releaseRiskDays)],
      ["defaultReleaseChecklist", JSON.stringify(data.defaultReleaseChecklist)],
      ["storyPhases", JSON.stringify(data.storyPhases)],
    ];

    await prisma.$transaction(
      values.map(([key, value]) =>
        prisma.setting.upsert({
          where: { key },
          create: { key, value },
          update: { value },
        }),
      ),
    );

    const rows = await prisma.setting.findMany();
    return parseSettings(rows);
  });
};
