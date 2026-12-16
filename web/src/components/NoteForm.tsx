import { useState, type FormEvent } from "react";
import type { Goal, Note, Sprint, TaskWithRelations } from "@shared";
import { api, type NoteInput } from "../api";
import Modal from "./Modal";

interface NoteFormProps {
  /** null — создаём новую заметку. */
  note: Note | null;
  goals: Goal[];
  sprints: Sprint[];
  tasks: TaskWithRelations[];
  onClose: () => void;
  onSaved: () => void;
}

/** Форма создания/редактирования заметки: текст, теги, привязки. */
export default function NoteForm({
  note,
  goals,
  sprints,
  tasks,
  onClose,
  onSaved,
}: NoteFormProps) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [tags, setTags] = useState(note ? note.tags.join(", ") : "");
  const [goalId, setGoalId] = useState(note?.goalId ?? "");
  const [sprintId, setSprintId] = useState(note?.sprintId ?? "");
  const [taskId, setTaskId] = useState(note?.taskId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: NoteInput = {
        title: title.trim(),
        body,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter((tag) => tag.length > 0),
        goalId: goalId || null,
        sprintId: sprintId || null,
        taskId: taskId || null,
      };
      if (note) {
        await api.updateNote(note.id, payload);
      } else {
        await api.createNote(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={note ? "Редактировать заметку" : "Новая заметка"} onClose={onClose}>
      <form className="form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Заголовок *</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            autoFocus
            placeholder="Например: Груминг 16.12"
          />
        </label>

        <label className="field">
          <span>Текст заметки</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={8}
            placeholder={"Каждая строка — отдельный пункт.\nЛюбую строку можно будет превратить в задачу."}
          />
        </label>

        <label className="field">
          <span>Теги (через запятую)</span>
          <input
            value={tags}
            onChange={(event) => setTags(event.target.value)}
            placeholder="груминг, релиз, бэклог"
          />
        </label>

        <div className="form-row">
          <label className="field">
            <span>Цель</span>
            <select value={goalId} onChange={(event) => setGoalId(event.target.value)}>
              <option value="">— не привязана —</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Спринт</span>
            <select value={sprintId} onChange={(event) => setSprintId(event.target.value)}>
              <option value="">— не привязана —</option>
              {sprints.map((sprint) => (
                <option key={sprint.id} value={sprint.id}>
                  {sprint.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="field">
          <span>Задача</span>
          <select value={taskId} onChange={(event) => setTaskId(event.target.value)}>
            <option value="">— не привязана —</option>
            {tasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
              </option>
            ))}
          </select>
        </label>

        {error && <p className="status status-error">{error}</p>}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Сохраняю…" : note ? "Сохранить" : "Создать"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
