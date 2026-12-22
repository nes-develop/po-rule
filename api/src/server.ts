import Fastify from "fastify";
import cors from "@fastify/cors";
import type { HealthResponse } from "@po-panel/shared";
import { prisma } from "./db";
import { sprintRoutes } from "./routes/sprints";
import { taskRoutes } from "./routes/tasks";
import { releaseRoutes } from "./routes/releases";
import { goalRoutes } from "./routes/goals";
import { noteRoutes } from "./routes/notes";
import { teamRoutes } from "./routes/team";
import { storyRoutes } from "./routes/stories";
import { settingsRoutes } from "./routes/settings";
import { searchRoutes } from "./routes/search";

const app = Fastify({
  logger: {
    level: "info",
    transport: {
      target: "pino-pretty",
      options: { translateTime: "HH:MM:ss", ignore: "pid,hostname" },
    },
  },
});

// В dev фронт (5173) и API (3000) — разные порты, поэтому CORS нужен.
await app.register(cors, { origin: true });

/**
 * Проверка живости: отвечает веб-интерфейсу и нам, что API поднялся
 * и база отвечает на запросы.
 */
app.get("/api/health", async (): Promise<HealthResponse> => {
  let db: HealthResponse["db"] = "ok";
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (error) {
    app.log.error(error, "База данных недоступна");
    db = "error";
  }

  return { status: "ok", db, time: new Date().toISOString() };
});

// Подключаем доменные маршруты.
await app.register(sprintRoutes);
await app.register(taskRoutes);
await app.register(releaseRoutes);
await app.register(goalRoutes);
await app.register(noteRoutes);
await app.register(teamRoutes);
await app.register(storyRoutes);
await app.register(settingsRoutes);
await app.register(searchRoutes);

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

try {
  await app.listen({ port, host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
