import { useCallback, useEffect, useMemo, useState } from "react";
import {
  TASK_STATUS_LABELS,
  buildDailySummary,
  localDateKey,
  shiftDateKey,
  type Goal,
  type Note,
  type Sprint,
  type TaskWithRelations,
} from "@shared";
import { api } from "../api";
import NoteForm from "../components/NoteForm";
import { formatDate } from "../utils/date";

/** Страница заметок: теги, привязки, поиск, встречи, «Дейли» и превращение строк в задачи. */
export default function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"active" | "archive">("active");
  const [typeFilter, setTypeFilter] = useState<"all" | "note" | "meeting">("all");
  const [dailyDate, setDailyDate] = useState(() =>
    shiftDateKey(localDateKey(new Date()), -1),
  );
  const [formOpen, setFormOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);

  const load = useCallback(async () => {
    try {
      const [noteList, goalList, sprintList, taskList] = await Promise.all([
        api.listNotes(),
        api.listGoals(),
        api.listSprints(),
        api.listTasks(),
      ]);
      setNotes(noteList);
      setGoals(goalList);
      setSprints(sprintList);
      setTasks(taskList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  async function convertLine(note: Note, lineIndex: number) {
    setError(null);
    try {
      const result = await api.convertNoteLine(note.id, lineIndex);
      setMessage(`Создана задача «${result.task.title}» — она уже на доске`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function removeNote(note: Note) {
    if (!window.confirm(`Удалить заметку «${note.title}»?`)) return;
    try {
      await api.deleteNote(note.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function toggleArchive(note: Note) {
    setError(null);
    try {
      await api.updateNote(note.id, { archived: !note.archived });
      setMessage(
        note.archived
          ? `Заметка «${note.title}» возвращена из архива`
          : `Заметка «${note.title}» перенесена в архив`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function openCreate() {
    setEditingNote(null);
    setFormOpen(true);
  }

  function openEdit(note: Note) {
    setEditingNote(note);
    setFormOpen(true);
  }

  const daily = useMemo(
    () => buildDailySummary(notes, tasks, dailyDate),
    [notes, tasks, dailyDate],
  );

  const activeCount = notes.filter((note) => !note.archived).length;
  const archiveCount = notes.filter((note) => note.archived).length;
  const yesterdayKey = shiftDateKey(localDateKey(new Date()), -1);
  const hasFilter = query.trim().length > 0 || typeFilter !== "all";

  const filteredNotes = notes
    .filter((note) => (view === "archive" ? note.archived : !note.archived))
    .filter((note) => typeFilter === "all" || note.kind === typeFilter)
    .filter((note) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.body.toLowerCase().includes(q) ||
        note.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });

  return (
    <div className="page-section">
      <div className="toolbar">
        <h2>Заметки</h2>
        <div className="toolbar-right">
          <div className="segmented">
            <button
              className={view === "active" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("active")}
            >
              Активные ({activeCount})
            </button>
            <button
              className={view === "archive" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("archive")}
            >
              Архив ({archiveCount})
            </button>
          </div>
          <select
            className="type-filter"
            value={typeFilter}
            onChange={(event) =>
              setTypeFilter(event.target.value as "all" | "note" | "meeting")
            }
            aria-label="Тип заметки"
          >
            <option value="all">Все типы</option>
            <option value="note">Заметки</option>
            <option value="meeting">Встречи</option>
          </select>
          <input
            className="search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск по тексту или тегу…"
          />
          <button className="btn" onClick={openCreate}>
            + Новая заметка
          </button>
        </div>
      </div>

      {error && <p className="status status-error">{error}</p>}
      {message && <p className="status status-ok">{message}</p>}
      {loading && <p className="muted">Загружаю заметки…</p>}

      {!loading && (
        <section className="card daily-panel">
          <div className="card-head">
            <div>
              <h2>Дейли</h2>
              <p className="muted">
                Встречи за {formatDate(daily.date)}: что обсудили, какие задачи уже
                появились и что ещё осталось разобрать.
              </p>
            </div>
            <div className="daily-date-nav">
              <button
                className="btn btn-secondary btn-small"
                title="Предыдущий день"
                onClick={() => setDailyDate((date) => shiftDateKey(date, -1))}
              >
                ←
              </button>
              <input
                type="date"
                value={dailyDate}
                onChange={(event) => {
                  if (event.target.value) setDailyDate(event.target.value);
                }}
                aria-label="Дата дейли"
              />
              <button
                className="btn btn-secondary btn-small"
                title="Следующий день"
                onClick={() => setDailyDate((date) => shiftDateKey(date, 1))}
              >
                →
              </button>
              <button
                className="btn btn-secondary btn-small"
                onClick={() => setDailyDate(yesterdayKey)}
              >
                Вчера
              </button>
            </div>
          </div>

          <div className="daily-grid">
            <div>
              <h3 className="release-section-title">
                Встречи ({daily.meetings.length})
              </h3>
              {daily.meetings.length === 0 ? (
                <p className="muted">Встреч за эту дату не было.</p>
              ) : (
                <div className="daily-list">
                  {daily.meetings.map((meeting) => {
                    const bodyLines = meeting.body
                      .split("\n")
                      .map((line) => line.trim())
                      .filter((line) => line.length > 0);
                    return (
                      <div key={meeting.id} className="daily-meeting">
                        <div className="daily-meeting-head">
                          <strong>{meeting.title}</strong>
                          {meeting.archived && (
                            <span className="badge badge-muted">Архив</span>
                          )}
                        </div>
                        <span className="muted daily-meeting-time">
                          {new Date(meeting.createdAt).toLocaleTimeString("ru-RU", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {bodyLines.length === 0 ? (
                          <p className="muted">Текст пуст.</p>
                        ) : (
                          <ul className="daily-lines">
                            {bodyLines.map((line, index) => (
                              <li key={index}>{line}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h3 className="release-section-title">
                Задачи из встреч ({daily.tasks.length})
              </h3>
              {daily.tasks.length === 0 ? (
                <p className="muted">Задач из этих встреч пока нет.</p>
              ) : (
                <ul className="daily-lines daily-task-list">
                  {daily.tasks.map((task) => (
                    <li key={task.id}>
                      <span>{task.title}</span>
                      <span className="daily-task-meta">
                        <span className="badge badge-muted">
                          {TASK_STATUS_LABELS[task.status]}
                        </span>
                        {task.assignee && (
                          <span className="muted">{task.assignee}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="release-section-title">
                Что обсудить ({daily.discussion.length})
              </h3>
              {daily.discussion.length === 0 ? (
                <p className="muted">
                  {daily.meetings.length === 0
                    ? "Встреч не было — обсуждать нечего."
                    : "Все строки встреч разобраны в задачи."}
                </p>
              ) : (
                <ul className="daily-lines daily-discussion-list">
                  {daily.discussion.map((item) => (
                    <li key={`${item.noteId}-${item.lineIndex}`}>
                      <span>{item.text}</span>
                      <span className="muted daily-discussion-source">
                        {item.noteTitle}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {!loading && filteredNotes.length === 0 && (
        <div className="empty">
          {view === "archive" ? (
            <p>
              {hasFilter
                ? "В архиве по текущему фильтру ничего не найдено."
                : "Архив пуст. Сюда попадают заметки, которые не нужны сейчас, но могут пригодиться позже."}
            </p>
          ) : notes.length === 0 ? (
            <>
              <p>Заметок пока нет.</p>
              <button className="btn" onClick={openCreate}>
                + Записать первую заметку
              </button>
            </>
          ) : (
            <p>По текущему фильтру ничего не найдено.</p>
          )}
        </div>
      )}

      {filteredNotes.map((note) => {
        const goal = goals.find((item) => item.id === note.goalId);
        const sprint = sprints.find((item) => item.id === note.sprintId);
        const task = tasks.find((item) => item.id === note.taskId);
        const lines = note.body.split("\n");

        return (
          <section
            key={note.id}
            className={note.kind === "meeting" ? "card note-meeting-card" : "card"}
          >
            <div className="sprint-head">
              <div>
                <div className="release-title">
                  <h2>{note.title}</h2>
                  {note.kind === "meeting" && (
                    <span className="badge badge-meeting">Встреча</span>
                  )}
                </div>
                <p className="muted">
                  Обновлена: {new Date(note.updatedAt).toLocaleString("ru-RU")}
                </p>
              </div>
              <div className="sprint-head-right">
                <button
                  className="btn btn-secondary btn-small"
                  title={note.archived ? "Вернуть из архива" : "Скрыть в архив"}
                  onClick={() => void toggleArchive(note)}
                >
                  {note.archived ? "↩ Вернуть" : "В архив"}
                </button>
                <button
                  className="icon-btn"
                  title="Редактировать"
                  onClick={() => openEdit(note)}
                >
                  ✎
                </button>
                <button
                  className="icon-btn danger"
                  title="Удалить"
                  onClick={() => void removeNote(note)}
                >
                  ✕
                </button>
              </div>
            </div>

            {(note.tags.length > 0 || goal || sprint || task || note.archived) && (
              <div className="note-badges">
                {note.archived && <span className="badge badge-muted">Архив</span>}
                {note.tags.map((tag) => (
                  <span key={tag} className="badge badge-info">
                    #{tag}
                  </span>
                ))}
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
                        onClick={() => void convertLine(note, index)}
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
      })}

      {formOpen && (
        <NoteForm
          note={editingNote}
          goals={goals}
          sprints={sprints}
          tasks={tasks}
          onClose={() => setFormOpen(false)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}
