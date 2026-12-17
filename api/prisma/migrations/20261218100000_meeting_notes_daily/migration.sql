-- Тип заметки: обычная заметка или заметка со встречи (из /meeting).
ALTER TABLE "Note" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'note';

-- Связь задачи с заметкой/встречей, из строки которой она создана.
ALTER TABLE "Task" ADD COLUMN "sourceNoteId" TEXT REFERENCES "Note" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
