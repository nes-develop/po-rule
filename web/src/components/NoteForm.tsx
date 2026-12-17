import { useState, type FormEvent } from "react";
import {
  GOAL_STATUS_LABELS,
  MEETING_TYPES,
  getMeetingDateKey,
  localDateKey,
  normalizeTag,
  type Goal,
  type Note,
  type NoteKind,
  type Sprint,
  type TaskWithRelations,
} from "@shared";
import { api, type NoteInput } from "../api";
import Modal from "./Modal";

interface NoteFormProps {
  /** null — создаём новую заметку. */
  note: Note | null;
  /** Тип для новой записи: обычная заметка или встреча. */
  kind?: NoteKind;
  goals: Goal[];
  sprints: Sprint[];
  tasks: TaskWithRelations[];
  onClose: () => void;
  onSaved: () => void;
}

function parseTagsInput(value: string): string[] {
  const result: string[] = [];
  for (const raw of value.split(",")) {
    const tag = normalizeTag(raw);
    if (tag.length > 0 && !result.includes(tag)) result.push(tag);
  }
  return result;
}

/** Форма создания/редактирования заметки или встречи: текст, теги, привязки. */
export default function NoteForm({
  note,
  kind = "note",
  goals,
  sprints,
  tasks,
  onClose,
  onSaved,
}: NoteFormProps) {
  const effectiveKind = note?.kind ?? kind;
  const isMeeting = effectiveKind === "meeting";
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [tags, setTags] = useState(note ? note.tags.join(", ") : "");
  const [meetingDate, setMeetingDate] = useState(() => {
    if (note?.kind === "meeting") return getMeetingDateKey(note);
    return localDateKey(new Date());
  });
  const [goalId, setGoalId] = useState(note?.goalId ?? "");
  const [sprintId, setSprintId] = useState(note?.sprintId ?? "");
  const [taskId, setTaskId] = useState(note?.taskId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentTags = parseTagsInput(tags);

  // Для новых привязок показываем только актуальное; уже выбранную закрытую
  // запись оставляем в списке с пометкой, чтобы её можно было увидеть и отвязать.
  const activeGoals = goals.filter(
    (goal) =>
      (goal.status !== "done" && goal.status !== "cancelled") || goal.id === goalId,
  );
  const openSprints = sprints.filter(
    (sprint) => sprint.closedAt === null || sprint.id === sprintId,
  );
  const activeTasks = tasks.filter(
    (task) => task.status !== "done" || task.id === taskId,
  );

  function togglePresetTag(tag: string) {
    const next = currentTags.includes(tag)
      ? currentTags.filter((item) => item !== tag)
      : [...currentTags, tag];
    setTags(next.join(", "));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: NoteInput = {
        title: title.trim(),
        body,
        tags: parseTagsInput(tags),
        kind: effectiveKind,
        meetingDate: isMeeting ? meetingDate || null : null,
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
    <Modal
      title={
        isMeeting
          ? note
            ? "Редактировать встречу"
            : "Новая встреча"
          : note
            ? "Редактировать заметку"
            : "Новая заметка"
      }
      onClose={onClose}
    >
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
          <span>{isMeeting ? "Текст встречи" : "Текст заметки"}</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={8}
            placeholder={
              isMeeting
                ? "Что обсудили — каждая строка отдельным пунктом.\nЛюбую строку можно превратить в задачу."
                : "Каждая строка — отдельный пункт.\nЛюбую строку можно будет превратить в задачу."
            }
          />
        </label>

        {isMeeting && (
          <label className="field">
            <span>Дата встречи *</span>
            <input
              type="date"
              value={meetingDate}
              onChange={(event) => setMeetingDate(event.target.value)}
              required
            />
            <span className="muted field-hint">
              По этой дате встреча попадает в группы «Активных» и в «Дейли» (дейли на
              сегодня собирает встречи за вчера). Если вносишь встречу задним числом —
              поставь фактическую дату.
            </span>
          </label>
        )}

        {isMeeting && (
          <div className="field">
            <span>Тип встречи (хэштег-бейдж)</span>
            <div className="tag-presets">
              {MEETING_TYPES.map((type) => {
                const active = currentTags.includes(type.tag);
                return (
                  <button
                    key={type.key}
                    type="button"
                    className={active ? "filter-chip filter-chip-active" : "filter-chip"}
                    onClick={() => togglePresetTag(type.tag)}
                  >
                    #{type.tag}
                  </button>
                );
              })}
            </div>
            <span className="muted field-hint">
              Нажми, чтобы добавить или убрать тип. Без тега встреча останется просто
              «Встреча» — хэштег можно добавить в любой момент здесь или в поле тегов.
            </span>
          </div>
        )}

        <label className="field">
          <span>{isMeeting ? "Теги / хэштеги (через запятую)" : "Теги (через запятую)"}</span>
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
              {activeGoals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                  {goal.status === "done" || goal.status === "cancelled"
                    ? ` (${GOAL_STATUS_LABELS[goal.status].toLowerCase()})`
                    : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Спринт</span>
            <select value={sprintId} onChange={(event) => setSprintId(event.target.value)}>
              <option value="">— не привязана —</option>
              {openSprints.map((sprint) => (
                <option key={sprint.id} value={sprint.id}>
                  {sprint.name}
                  {sprint.closedAt ? " (закрыт)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="field">
          <span>Задача</span>
          <select value={taskId} onChange={(event) => setTaskId(event.target.value)}>
            <option value="">— не привязана —</option>
            {activeTasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.title}
                {task.status === "done" ? " (готова)" : ""}
              </option>
            ))}
          </select>
        </label>

        <p className="muted field-hint">
          В списках — только активные цели, открытые спринты и незакрытые задачи.
          Спринт важен для «→ задача»: новая задача из строки попадёт в этот спринт.
          Уже выбранная закрытая запись остаётся с пометкой, чтобы её можно было отвязать.
        </p>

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
