import { useState, type FormEvent } from "react";
import {
  DEFAULT_RELEASE_CHECKLIST,
  DEFAULT_RELEASE_MILESTONES,
  RELEASE_STATUSES,
  RELEASE_STATUS_LABELS,
  TASK_STATUS_LABELS,
  type MilestoneKey,
  type Release,
  type ReleaseStatus,
  type TaskWithRelations,
} from "@shared";
import { api, type ReleaseInput } from "../api";
import Modal from "./Modal";
import { todayStr } from "../utils/date";

interface ReleaseFormProps {
  /** null — создаём новый релиз. */
  release: Release | null;
  allTasks: TaskWithRelations[];
  onClose: () => void;
  onSaved: () => void;
}

/** Форма создания/редактирования релиза: чек-лист, блокеры, связанные задачи. */
export default function ReleaseForm({ release, allTasks, onClose, onSaved }: ReleaseFormProps) {
  const [name, setName] = useState(release?.name ?? "");
  const [version, setVersion] = useState(release?.version ?? "");
  const [plannedDate, setPlannedDate] = useState(release?.plannedDate ?? todayStr());
  const [status, setStatus] = useState<ReleaseStatus>(release?.status ?? "planned");
  const [checklist, setChecklist] = useState<{ title: string; done: boolean }[]>(
    release
      ? release.checklist.map((item) => ({ title: item.title, done: item.done }))
      : DEFAULT_RELEASE_CHECKLIST.map((title) => ({ title, done: false })),
  );
  const [blockers, setBlockers] = useState<{ text: string; resolved: boolean }[]>(
    release ? release.blockers.map((item) => ({ text: item.text, resolved: item.resolved })) : [],
  );
  const [milestones, setMilestones] = useState<
    { key: MilestoneKey; title: string; plannedDate: string; done: boolean }[]
  >(
    release && release.milestones.length > 0
      ? release.milestones.map((item) => ({
          key: item.key,
          title: item.title,
          plannedDate: item.plannedDate ?? "",
          done: item.done,
        }))
      : DEFAULT_RELEASE_MILESTONES.map((item) => ({
          ...item,
          plannedDate: "",
          done: false,
        })),
  );
  const [taskIds, setTaskIds] = useState<string[]>(
    release ? release.tasks.map((task) => task.id) : [],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateChecklist(index: number, patch: Partial<{ title: string; done: boolean }>) {
    setChecklist((items) =>
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }

  function updateBlocker(index: number, patch: Partial<{ text: string; resolved: boolean }>) {
    setBlockers((items) =>
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }

  function updateMilestone(
    index: number,
    patch: Partial<{ plannedDate: string; done: boolean }>,
  ) {
    setMilestones((items) =>
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  }

  function toggleTask(id: string) {
    setTaskIds((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);

    // Пустые строки чек-листа/блокеров молча отбрасываем.
    const payload: ReleaseInput = {
      name: name.trim(),
      version: version.trim() || null,
      plannedDate,
      status,
      checklist: checklist
        .map((item) => ({ title: item.title.trim(), done: item.done }))
        .filter((item) => item.title.length > 0),
      blockers: blockers
        .map((item) => ({ text: item.text.trim(), resolved: item.resolved }))
        .filter((item) => item.text.length > 0),
      milestones: milestones.map((item) => ({
        key: item.key,
        title: item.title,
        plannedDate: item.plannedDate || null,
        done: item.done,
      })),
      taskIds,
    };

    try {
      if (release) {
        await api.updateRelease(release.id, payload);
      } else {
        await api.createRelease(payload);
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
    <Modal title={release ? "Редактировать релиз" : "Новый релиз"} onClose={onClose}>
      <form className="form" onSubmit={handleSubmit}>
        <div className="form-row">
          <label className="field">
            <span>Название *</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              autoFocus
              placeholder="Например: Релиз 2.0"
            />
          </label>
          <label className="field">
            <span>Версия</span>
            <input
              value={version}
              onChange={(event) => setVersion(event.target.value)}
              placeholder="2.0.0"
            />
          </label>
        </div>

        <div className="form-row">
          <label className="field">
            <span>Плановая дата *</span>
            <input
              type="date"
              value={plannedDate}
              onChange={(event) => setPlannedDate(event.target.value)}
              required
            />
          </label>
          <label className="field">
            <span>Статус</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as ReleaseStatus)}
            >
              {RELEASE_STATUSES.map((item) => (
                <option key={item} value={item}>
                  {RELEASE_STATUS_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <fieldset className="blockers">
          <legend>Вехи — обязательные шаги</legend>
          <div className="editor-list">
            {milestones.map((item, index) => (
              <div key={item.key} className={`milestone-edit milestone-${item.key}`}>
                <span className="milestone-key">{item.title}</span>
                <input
                  type="date"
                  value={item.plannedDate}
                  onChange={(event) =>
                    updateMilestone(index, { plannedDate: event.target.value })
                  }
                  aria-label={`Дата вехи ${item.title}`}
                />
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={(event) =>
                      updateMilestone(index, { done: event.target.checked })
                    }
                  />
                  <span>Пройдена</span>
                </label>
              </div>
            ))}
          </div>
          <small className="muted">
            НТ, ПСИ и ИФТ (регресс) идут параллельно с общим чек-листом. Даты вех
            помогают понять, успеваем ли мы к релизу.
          </small>
        </fieldset>

        <fieldset className="blockers">
          <legend>Чек-лист готовности</legend>
          <div className="editor-list">
            {checklist.map((item, index) => (
              <div key={index} className="editor-row">
                <input
                  type="checkbox"
                  checked={item.done}
                  onChange={(event) => updateChecklist(index, { done: event.target.checked })}
                  aria-label="Выполнено"
                />
                <input
                  value={item.title}
                  onChange={(event) => updateChecklist(index, { title: event.target.value })}
                  placeholder="Пункт чек-листа"
                />
                <button
                  type="button"
                  className="icon-btn danger"
                  title="Удалить пункт"
                  onClick={() => setChecklist((items) => items.filter((_, i) => i !== index))}
                >
                  ✕
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => setChecklist((items) => [...items, { title: "", done: false }])}
            >
              + Пункт
            </button>
          </div>
        </fieldset>

        <fieldset className="blockers">
          <legend>Блокеры</legend>
          <div className="editor-list">
            {blockers.map((item, index) => (
              <div key={index} className="editor-row">
                <input
                  type="checkbox"
                  checked={item.resolved}
                  onChange={(event) => updateBlocker(index, { resolved: event.target.checked })}
                  title="Снят"
                  aria-label="Снят"
                />
                <input
                  value={item.text}
                  onChange={(event) => updateBlocker(index, { text: event.target.value })}
                  placeholder="Что мешает выпустить релиз?"
                />
                <button
                  type="button"
                  className="icon-btn danger"
                  title="Удалить блокер"
                  onClick={() => setBlockers((items) => items.filter((_, i) => i !== index))}
                >
                  ✕
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => setBlockers((items) => [...items, { text: "", resolved: false }])}
            >
              + Блокер
            </button>
          </div>
        </fieldset>

        {allTasks.length > 0 && (
          <fieldset className="blockers">
            <legend>Связанные задачи</legend>
            <div className="blockers-list">
              {allTasks.map((task) => (
                <label key={task.id} className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={taskIds.includes(task.id)}
                    onChange={() => toggleTask(task.id)}
                  />
                  <span>{task.title}</span>
                  <span className="badge badge-muted">{TASK_STATUS_LABELS[task.status]}</span>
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
            {saving ? "Сохраняю…" : release ? "Сохранить" : "Создать"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
