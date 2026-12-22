-- Явный пропуск фазы: можно пометить фазу ненужной (например, аналитику для тех. задачи),
-- чтобы закрывать следующие фазы по порядку.
ALTER TABLE "StoryPhase" ADD COLUMN "skipped" BOOLEAN NOT NULL DEFAULT false;
