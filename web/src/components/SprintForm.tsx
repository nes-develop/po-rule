import { useState, type FormEvent } from "react";
import type { Sprint } from "@shared";
import { api } from "../api";
import Modal from "./Modal";
import { todayStr } from "../utils/date";

interface SprintFormProps {
  /** null — создаём новый спринт. */
  sprint: Sprint | null;
  onClose: () => void;
  onSaved: () => void;
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00`);
  value.setDate(value.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

/** Форма создания/редактирования спринта. */
export default function SprintForm({ sprint, onClose, onSaved }: SprintFormProps) {
  const today = todayStr();
  const [name, setName] = useState(sprint?.name ?? "");
  const [goal, setGoal] = useState(sprint?.goal ?? "");
  const [startDate, setStartDate] = useState(sprint?.startDate ?? today);
  const [endDate, setEndDate] = useState(sprint?.endDate ?? addDays(today, 13));
  const [threshold, setThreshold] = useState(String(sprint?.deviationThreshold ?? 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        goal: goal.trim() || null,
        startDate,
        endDate,
        deviationThreshold: Number(threshold),
      };
      if (sprint) {
        await api.updateSprint(sprint.id, payload);
      } else {
        await api.createSprint(payload);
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
    <Modal title={sprint ? "Редактировать спринт" : "Новый спринт"} onClose={onClose}>
      <form className="form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Название *</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            autoFocus
            placeholder="Например: Спринт 1"
          />
        </label>

        <label className="field">
          <span>Цель спринта</span>
          <textarea
            value={goal}
            onChange={(event) => setGoal(event.target.value)}
            rows={2}
            placeholder="Что хотим получить к концу спринта?"
          />
        </label>

        <div className="form-row">
          <label className="field">
            <span>Начало *</span>
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Окончание *</span>
            <input
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              required
            />
          </label>
        </div>

        <label className="field">
          <span>Порог «выбиваемся», п.п. (0–100)</span>
          <input
            type="number"
            min={0}
            max={100}
            value={threshold}
            onChange={(event) => setThreshold(event.target.value)}
            required
          />
          <small className="muted">
            На сколько процентных пунктов факт может отставать от ожидаемого, прежде чем
            спринт подсветится как проблемный.
          </small>
        </label>

        {error && <p className="status status-error">{error}</p>}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Сохраняю…" : sprint ? "Сохранить" : "Создать"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
