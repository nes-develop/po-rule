import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "./generated/prisma/client";

/**
 * Подключение к SQLite через driver-адаптер (требование Prisma 7).
 * Путь к файлу базы берём из DATABASE_URL, например "file:./prisma/dev.db".
 */
const adapter = new PrismaBetterSqlite3({
  url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
});

export const prisma = new PrismaClient({ adapter });
