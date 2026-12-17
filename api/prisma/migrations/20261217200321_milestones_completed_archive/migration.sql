-- AlterTable
ALTER TABLE "Task" ADD COLUMN "completedAt" DATETIME;

-- CreateTable
CREATE TABLE "ReleaseMilestone" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "releaseId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "plannedDate" TEXT,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ReleaseMilestone_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "Release" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Note" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "tags" TEXT NOT NULL DEFAULT '',
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "taskId" TEXT,
    "goalId" TEXT,
    "sprintId" TEXT,
    CONSTRAINT "Note_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Note_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Note_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "Sprint" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Note" ("body", "createdAt", "goalId", "id", "sprintId", "tags", "taskId", "title", "updatedAt") SELECT "body", "createdAt", "goalId", "id", "sprintId", "tags", "taskId", "title", "updatedAt" FROM "Note";
DROP TABLE "Note";
ALTER TABLE "new_Note" RENAME TO "Note";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- Backfill: существующим релизам добавляем три вехи (без дат — их заполняет PO).
INSERT INTO "ReleaseMilestone" ("id", "releaseId", "key", "title", "plannedDate", "done", "order")
SELECT lower(hex(randomblob(12))), r."id", 'nt', 'НТ', NULL, false, 0
FROM "Release" r
WHERE NOT EXISTS (SELECT 1 FROM "ReleaseMilestone" m WHERE m."releaseId" = r."id");

INSERT INTO "ReleaseMilestone" ("id", "releaseId", "key", "title", "plannedDate", "done", "order")
SELECT lower(hex(randomblob(12))), r."id", 'psi', 'ПСИ', NULL, false, 1
FROM "Release" r
WHERE NOT EXISTS (
  SELECT 1 FROM "ReleaseMilestone" m WHERE m."releaseId" = r."id" AND m."key" = 'psi'
);

INSERT INTO "ReleaseMilestone" ("id", "releaseId", "key", "title", "plannedDate", "done", "order")
SELECT lower(hex(randomblob(12))), r."id", 'ift', 'ИФТ (регресс)', NULL, false, 2
FROM "Release" r
WHERE NOT EXISTS (
  SELECT 1 FROM "ReleaseMilestone" m WHERE m."releaseId" = r."id" AND m."key" = 'ift'
);

-- Backfill: уже закрытым задачам ставим дату закрытия = последнему изменению.
UPDATE "Task" SET "completedAt" = "updatedAt"
WHERE "status" = 'done' AND "completedAt" IS NULL;
