import { useCallback, useEffect, useState } from "react";
import type { Goal, Note, Sprint, TaskWithRelations } from "@shared";
import { api } from "../api";
import NoteCard from "../components/NoteCard";
import NoteForm from "../components/NoteForm";

/** Страница заметок: только обычные заметки, теги, архив и превращение строк в задачи. */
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

  // На вкладке «Заметки» — только обычные заметки; встречи живут на вкладке «Встречи».
  const plainNotes = notes.filter((note) => note.kind === "note");
  const activeCount = plainNotes.filter((note) => !note.archived).length;
  const archiveCount = plainNotes.filter((note) => note.archived).length;
  const hasFilter = query.trim().length > 0;

  const filteredNotes = plainNotes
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
              {hasFilter
                ? "В архиве по текущему фильтру ничего не найдено."
                : "Архив пуст. Сюда попадают заметки, которые не нужны сейчас, но могут пригодиться позже."}
            </p>
          ) : plainNotes.length === 0 ? (
            <>
              <p>Заметок пока нет. Встречи из Telegram — на вкладке «Встречи».</p>
              <button className="btn" onClick={openCreate}>
                + Записать первую заметку
              </button>
            </>
          ) : (
            <p>По текущему фильтру ничего не найдено.</p>
          )}
        </div>
      )}

      {filteredNotes.map((note) => (
        <NoteCard
          key={note.id}
          note={note}
          goals={goals}
          sprints={sprints}
          tasks={tasks}
          onConvertLine={(target, lineIndex) => void convertLine(target, lineIndex)}
          onToggleArchive={(target) => void toggleArchive(target)}
          onEdit={openEdit}
          onDelete={(target) => void removeNote(target)}
        />
      ))}

      {formOpen && (
        <NoteForm
          note={editingNote}
          kind="note"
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
