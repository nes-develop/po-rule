import { useCallback, useEffect, useState } from "react";
import type { Sprint, TaskWithRelations } from "@shared";
import { api } from "../api";
import SprintForm from "../components/SprintForm";
import SprintProgress from "../components/SprintProgress";
import { formatDate } from "../utils/date";

/** Список спринтов с прогрессом и редактированием порога. */
export default function SprintsPage() {
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingSprint, setEditingSprint] = useState<Sprint | null>(null);
  const [closingSprint, setClosingSprint] = useState<Sprint | null>(null);
  // "keep" — оставить незакрытые задачи в спринте, "backlog" — в бэклог, иначе id спринта.
  const [moveTarget, setMoveTarget] = useState<string>("backlog");
  const [closing, setClosing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [sprintList, taskList] = await Promise.all([
        api.listSprints(),
        api.listTasks(),
      ]);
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

  async function removeSprint(sprint: Sprint) {
    if (
      !window.confirm(
        `Удалить спринт «${sprint.name}»? Задачи не удалятся, но перестанут быть привязаны к спринту.`,
      )
    ) {
      return;
    }
    try {
      await api.deleteSprint(sprint.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function openCreate() {
    setEditingSprint(null);
    setFormOpen(true);
  }

  function openEdit(sprint: Sprint) {
    setEditingSprint(sprint);
    setFormOpen(true);
  }

  function openClose(sprint: Sprint) {
    setClosingSprint(sprint);
    setMoveTarget("backlog");
    setError(null);
  }

  async function confirmClose() {
    if (!closingSprint) return;
    setClosing(true);
    setError(null);
    try {
      const moveTo =
        moveTarget === "keep" ? undefined : moveTarget === "backlog" ? null : moveTarget;
      await api.closeSprint(closingSprint.id, moveTo);
      setClosingSprint(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setClosing(false);
    }
  }

  return (
    <div className="page-section">
      <div className="toolbar">
        <h2>Спринты</h2>
        <button className="btn" onClick={openCreate}>
          + Новый спринт
        </button>
      </div>

      {error && <p className="status status-error">{error}</p>}
      {loading && <p className="muted">Загружаю спринты…</p>}

      {!loading && sprints.length === 0 && (
        <div className="empty">
          <p>Спринтов пока нет.</p>
          <button className="btn" onClick={openCreate}>
            + Создать первый спринт
          </button>
        </div>
      )}

      {sprints.map((sprint) => {
        const sprintTasks = tasks.filter((task) => task.sprintId === sprint.id);
        const notDone = sprintTasks.filter((task) => task.status !== "done").length;
        const otherOpenSprints = sprints.filter(
          (item) => item.id !== sprint.id && !item.closedAt,
        );
        const isClosed = sprint.closedAt !== null;

        return (
          <section key={sprint.id} className="card">
            <div className="sprint-head">
              <div>
                <div className="release-title">
                  <h2>{sprint.name}</h2>
                  {isClosed && <span className="badge badge-muted">Закрыт</span>}
                </div>
                {sprint.goal && <p className="muted">{sprint.goal}</p>}
                {isClosed && sprint.closedAt && (
                  <p className="muted">
                    Закрыт: {new Date(sprint.closedAt).toLocaleString("ru-RU")}
                  </p>
                )}
              </div>
              <div className="sprint-head-right">
                <span className="muted">
                  {formatDate(sprint.startDate)} — {formatDate(sprint.endDate)}
                </span>
                {!isClosed && (
                  <button
                    className="btn btn-secondary btn-small"
                    title="Закрыть спринт"
                    onClick={() => openClose(sprint)}
                  >
                    Закрыть спринт
                  </button>
                )}
                <button className="icon-btn" title="Редактировать" onClick={() => openEdit(sprint)}>
                  ✎
                </button>
                <button
                  className="icon-btn danger"
                  title="Удалить"
                  onClick={() => void removeSprint(sprint)}
                >
                  ✕
                </button>
              </div>
            </div>

            {closingSprint?.id === sprint.id && (
              <div className="close-panel">
                <p>
                  В спринте не закрыто задач: <strong>{notDone}</strong> из{" "}
                  {sprintTasks.length}.
                </p>
                {notDone > 0 && (
                  <label className="field">
                    <span>Что сделать с незакрытыми задачами?</span>
                    <select
                      value={moveTarget}
                      onChange={(event) => setMoveTarget(event.target.value)}
                    >
                      <option value="backlog">Перенести в бэклог (без спринта)</option>
                      {otherOpenSprints.map((item) => (
                        <option key={item.id} value={item.id}>
                          Перенести в «{item.name}»
                        </option>
                      ))}
                      <option value="keep">Оставить в этом спринте</option>
                    </select>
                  </label>
                )}
                <div className="form-actions">
                  <button
                    className="btn btn-secondary"
                    onClick={() => setClosingSprint(null)}
                    disabled={closing}
                  >
                    Отмена
                  </button>
                  <button
                    className="btn"
                    onClick={() => void confirmClose()}
                    disabled={closing}
                  >
                    {closing ? "Закрываю…" : "Подтвердить закрытие"}
                  </button>
                </div>
              </div>
            )}

            <SprintProgress sprint={sprint} tasks={sprintTasks} />
          </section>
        );
      })}

      {formOpen && (
        <SprintForm
          sprint={editingSprint}
          onClose={() => setFormOpen(false)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}
