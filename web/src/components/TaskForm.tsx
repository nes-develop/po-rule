import { useState, type FormEvent } from "react";
import {
  PRIORITIES,
  PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  type Priority,
  type Sprint,
  type TaskStatus,
  type TaskWithRelations,
  type TeamMember,
} from "@shared";
import { api, type TaskInput } from "../api";
import Modal from "./Modal";

interface TaskFormProps {
  /** null — создаём новую задачу. */
  task: TaskWithRelations | null;
  allTasks: TaskWithRelations[];
  sprints: Sprint[];
  /** Справочник команды — из него выбирается исполнитель. */
  team: TeamMember[];
  /** Спринт по умолчанию при создании (если выбран на доске). */
  defaultSprintId?: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Форма создания/редактирования задачи, включая выбор блокеров. */
export default function TaskForm({
  task,
  allTasks,
  sprints,
  team,
  defaultSprintId,
  onClose,
  onSaved,
}: TaskFormProps) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? "todo");
  const [priority, setPriority] = useState<Priority>(task?.priority ?? "medium");
  const [assignee, setAssignee] = useState(task?.assignee ?? "");
  const [sprintId, setSprintId] = useState(task?.sprintId ?? defaultSprintId ?? "");
  const [dueDate, setDueDate] = useState(task?.dueDate ?? "");
  const [blockerIds, setBlockerIds] = useState<string[]>(
    task ? task.blockedBy.map((item) => item.id) : [],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Задача не может блокировать саму себя.
  const otherTasks = allTasks.filter((item) => item.id !== task?.id);

  function toggleBlocker(id: string) {
    setBlockerIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    const payload: TaskInput = {
      title: title.trim(),
      description: description.trim() || null,
      status,
      priority,
      assignee: assignee.trim() || null,
      sprintId: sprintId || null,
      dueDate: dueDate || null,
    };

    let ok = false;
    try {
      if (!task) {
        await api.createTask(payload);
      } else {
        await api.updateTask(task.id, payload);

        // Синхронизируем блокеры: добавляем новые, удаляем снятые.
        const currentBlockers = task.blockedBy.map((item) => item.id);
        const toAdd = blockerIds.filter((id) => !currentBlockers.includes(id));
        const toRemove = currentBlockers.filter((id) => !blockerIds.includes(id));
        for (const id of toAdd) {
          await api.addBlocker(task.id, id);
        }
        for (const id of toRemove) {
          await api.removeBlocker(task.id, id);
        }
      }
      ok = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
      // Обновляем доску в любом случае: часть изменений могла примениться.
      onSaved();
      if (ok) onClose();
    }
  }

  return (
    <Modal title={task ? "Редактировать задачу" : "Новая задача"} onClose={onClose}>
      <form className="form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Название *</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            autoFocus
            placeholder="Что нужно сделать?"
          />
        </label>

        <label className="field">
          <span>Описание</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            placeholder="Детали, критерии готовности…"
          />
        </label>

        <div className="form-row">
          <label className="field">
            <span>Статус</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as TaskStatus)}
            >
              {TASK_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {TASK_STATUS_LABELS[item]}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Приоритет</span>
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value as Priority)}
            >
              {PRIORITIES.map((item) => (
                <option key={item} value={item}>
                  {PRIORITY_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="form-row">
          <label className="field">
            <span>Спринт</span>
            <select value={sprintId} onChange={(event) => setSprintId(event.target.value)}>
              <option value="">— без спринта —</option>
              {sprints.map((sprint) => (
                <option key={sprint.id} value={sprint.id}>
                  {sprint.name}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Срок</span>
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </label>
        </div>

        <label className="field">
          <span>Исполнитель</span>
          <select
            value={assignee}
            onChange={(event) => setAssignee(event.target.value)}
          >
            <option value="">— не назначен —</option>
            {assignee && !team.some((member) => member.name === assignee) && (
              <option value={assignee}>{assignee} (не в справочнике)</option>
            )}
            {team.map((member) => (
              <option key={member.id} value={member.name}>
                {member.name}
                {member.role ? ` — ${member.role}` : ""}
              </option>
            ))}
          </select>
          <small className="muted field-hint">
            Справочник команды — в «Настройки» → «Команда».
          </small>
        </label>

        {task && otherTasks.length > 0 && (
          <fieldset className="blockers">
            <legend>Блокируется задачами</legend>
            <div className="blockers-list">
              {otherTasks.map((item) => (
                <label key={item.id} className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={blockerIds.includes(item.id)}
                    onChange={() => toggleBlocker(item.id)}
                  />
                  <span>{item.title}</span>
                  <span className={`badge badge-muted`}>{TASK_STATUS_LABELS[item.status]}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {error && <p className="status status-error">{error}</p>}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Сохраняю…" : task ? "Сохранить" : "Создать"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
