import {
  getMeetingDateKey,
  getMeetingType,
  normalizeTag,
  type Goal,
  type Note,
  type Sprint,
  type TaskWithRelations,
} from "@shared";
import { formatDate } from "../utils/date";

interface NoteCardProps {
  note: Note;
  goals: Goal[];
  sprints: Sprint[];
  tasks: TaskWithRelations[];
  onConvertLine: (note: Note, lineIndex: number) => void;
  onToggleArchive: (note: Note) => void;
  onEdit: (note: Note) => void;
  onDelete: (note: Note) => void;
  /** Текущий выбранный тег-фильтр (подсвечивается на карточке). */
  activeTag?: string | null;
  onTagClick?: (tag: string) => void;
}

/** Карточка заметки или встречи: заголовок, бейджи, теги и строки с кнопкой «→ задача». */
export default function NoteCard({
  note,
  goals,
  sprints,
  tasks,
  onConvertLine,
  onToggleArchive,
  onEdit,
  onDelete,
  activeTag,
  onTagClick,
}: NoteCardProps) {
  const goal = goals.find((item) => item.id === note.goalId);
  const sprint = sprints.find((item) => item.id === note.sprintId);
  const task = tasks.find((item) => item.id === note.taskId);
  const lines = note.body.split("\n");
  const meetingType = note.kind === "meeting" ? getMeetingType(note.tags) : null;
  const visibleTags = note.tags.filter(
    (tag) => !meetingType || normalizeTag(tag) !== meetingType.tag,
  );

  return (
    <section
      className={note.kind === "meeting" ? "card note-meeting-card" : "card"}
    >
      <div className="sprint-head">
        <div>
          <div className="release-title">
            <h2>{note.title}</h2>
            {meetingType && (
              <span
                className={`badge badge-meeting-type badge-meeting-${meetingType.key}`}
              >
                {meetingType.label}
              </span>
            )}
            {note.kind === "meeting" && !meetingType && (
              <span className="badge badge-meeting">Встреча</span>
            )}
          </div>
          <p className="muted">
            {note.kind === "meeting"
              ? `Дата встречи: ${formatDate(getMeetingDateKey(note))} · `
              : ""}
            Обновлена: {new Date(note.updatedAt).toLocaleString("ru-RU")}
          </p>
        </div>
        <div className="sprint-head-right">
          <button
            className="btn btn-secondary btn-small"
            title={note.archived ? "Вернуть из архива" : "Скрыть в архив"}
            onClick={() => onToggleArchive(note)}
          >
            {note.archived ? "↩ Вернуть" : "В архив"}
          </button>
          <button
            className="icon-btn"
            title={note.kind === "meeting" ? "Редактировать встречу и теги" : "Редактировать"}
            onClick={() => onEdit(note)}
          >
            ✎
          </button>
          <button
            className="icon-btn danger"
            title="Удалить"
            onClick={() => onDelete(note)}
          >
            ✕
          </button>
        </div>
      </div>

      {(note.tags.length > 0 || goal || sprint || task || note.archived) && (
        <div className="note-badges">
          {note.archived && <span className="badge badge-muted">Архив</span>}
          {visibleTags.map((tag) =>
            onTagClick ? (
              <button
                key={tag}
                type="button"
                className={
                  activeTag && normalizeTag(activeTag) === normalizeTag(tag)
                    ? "badge badge-info badge-clickable badge-active"
                    : "badge badge-info badge-clickable"
                }
                title="Фильтр по этому тегу"
                onClick={() => onTagClick(tag)}
              >
                #{tag}
              </button>
            ) : (
              <span key={tag} className="badge badge-info">
                #{tag}
              </span>
            ),
          )}
          {goal && <span className="badge badge-purple">Цель: {goal.title}</span>}
          {sprint && <span className="badge badge-muted">Спринт: {sprint.name}</span>}
          {task && <span className="badge badge-muted">Задача: {task.title}</span>}
        </div>
      )}

      {note.body.trim().length === 0 ? (
        <p className="muted">Текст пуст.</p>
      ) : (
        <div className="note-lines">
          {lines.map((line, index) =>
            line.trim().length === 0 ? (
              <div key={index} className="note-line-empty" />
            ) : (
              <div key={index} className="note-line-row">
                <span className="note-line-text">{line}</span>
                <button
                  className="btn btn-secondary btn-small"
                  title="Создать задачу из этой строки"
                  onClick={() => onConvertLine(note, index)}
                >
                  → задача
                </button>
              </div>
            ),
          )}
        </div>
      )}
    </section>
  );
}
