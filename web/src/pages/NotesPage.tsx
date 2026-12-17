import { useCallback, useEffect, useState } from "react";
import type { Goal, Note, Sprint, TaskWithRelations } from "@shared";
import { api } from "../api";
import NoteForm from "../components/NoteForm";

/** Страница заметок: теги, привязки, поиск и превращение строк в задачи. */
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

  const activeCount = notes.filter((note) => !note.archived).length;
  const archiveCount = notes.filter((note) => note.archived).length;

  const filteredNotes = notes
    .filter((note) => (view === "archive" ? note.archived : !note.archived))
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

      {!loading && filteredNotes.length === 0 && (
        <div className="empty">
          {view === "archive" ? (
            <p>
              {query.trim()
                ? `В архиве по запросу «${query}» ничего не найдено.`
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
            <p>По запросу «{query}» ничего не найдено.</p>
          )}
        </div>
      )}

      {filteredNotes.map((note) => {
        const goal = goals.find((item) => item.id === note.goalId);
        const sprint = sprints.find((item) => item.id === note.sprintId);
        const task = tasks.find((item) => item.id === note.taskId);
        const lines = note.body.split("\n");

        return (
          <section key={note.id} className="card">
            <div className="sprint-head">
              <div>
                <h2>{note.title}</h2>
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
