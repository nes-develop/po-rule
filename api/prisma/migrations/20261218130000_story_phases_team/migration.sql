-- Справочник команды: владельцы фаз Story.
CREATE TABLE "TeamMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Story: единица работы для команды (аналитика → разработка → тестирование).
CREATE TABLE "Story" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "goalId" TEXT,
    "releaseId" TEXT,
    "sprintId" TEXT,
    CONSTRAINT "Story_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Story_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "Release" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Story_sprintId_fkey" FOREIGN KEY ("sprintId") REFERENCES "Sprint" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Фазы Story: владелец, плановые и фактические даты.
CREATE TABLE "StoryPhase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "storyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "ownerId" TEXT,
    "plannedStart" TEXT,
    "plannedEnd" TEXT,
    "actualStart" TEXT,
    "actualEnd" TEXT,
    CONSTRAINT "StoryPhase_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "Story" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StoryPhase_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "TeamMember" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Story_goalId_idx" ON "Story"("goalId");
CREATE INDEX "Story_releaseId_idx" ON "Story"("releaseId");
CREATE INDEX "Story_sprintId_idx" ON "Story"("sprintId");
CREATE INDEX "StoryPhase_storyId_idx" ON "StoryPhase"("storyId");
CREATE INDEX "StoryPhase_ownerId_idx" ON "StoryPhase"("ownerId");

-- Story, созданная из личной задачи PO: задача остаётся на месте.
ALTER TABLE "Task" ADD COLUMN "storyId" TEXT REFERENCES "Story" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Task_storyId_idx" ON "Task"("storyId");
