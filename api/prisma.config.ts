import "dotenv/config";
import { defineConfig, env } from "prisma/config";

/**
 * Конфиг Prisma 7: адрес базы и пути к схеме/миграциям.
 * В Prisma 7 URL базы больше не пишется в schema.prisma, а задаётся здесь.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
