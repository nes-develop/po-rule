import { useState, type FormEvent } from "react";
import { GOAL_STATUS_LABELS, type Goal, type GoalStatus } from "@shared";
import { api, type GoalInput } from "../api";
import Modal from "./Modal";

const GOAL_STATUSES: GoalStatus[] = ["active", "at_risk", "done", "cancelled"];

interface GoalFormProps {
  /** null — создаём новую цель. */
  goal: Goal | null;
  onClose: () => void;
  onSaved: () => void;
}

/** Форма создания/редактирования цели. */
export default function GoalForm({ goal, onClose, onSaved }: GoalFormProps) {
  const [title, setTitle] = useState(goal?.title ?? "");
  const [description, setDescription] = useState(goal?.description ?? "");
  const [dueDate, setDueDate] = useState(goal?.dueDate ?? "");
  const [status, setStatus] = useState<GoalStatus>(goal?.status ?? "active");
  const [progress, setProgress] = useState(goal?.progress ?? 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: GoalInput = {
        title: title.trim(),
        description: description.trim() || null,
        dueDate: dueDate || null,
        status,
        progress,
      };
      if (goal) {
        await api.updateGoal(goal.id, payload);
      } else {
        await api.createGoal(payload);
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
    <Modal title={goal ? "Редактировать цель" : "Новая цель"} onClose={onClose}>
      <form className="form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Название *</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            autoFocus
            placeholder="Например: Поднять управляемость релизами"
          />
        </label>

        <label className="field">
          <span>Описание</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            placeholder="Что значит «цель достигнута»?"
          />
        </label>

        <div className="form-row">
          <label className="field">
            <span>Срок</span>
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </label>

          <label className="field">
            <span>Статус</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as GoalStatus)}
            >
              {GOAL_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {GOAL_STATUS_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="field">
          <span>Прогресс: {progress}%</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={progress}
            onChange={(event) => setProgress(Number(event.target.value))}
          />
          <input
            type="number"
            min={0}
            max={100}
            value={progress}
            onChange={(event) => setProgress(Number(event.target.value))}
            aria-label="Прогресс в процентах"
          />
        </label>

        {error && <p className="status status-error">{error}</p>}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Сохраняю…" : goal ? "Сохранить" : "Создать"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
