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
        return (
          <section key={sprint.id} className="card">
            <div className="sprint-head">
              <div>
                <h2>{sprint.name}</h2>
                {sprint.goal && <p className="muted">{sprint.goal}</p>}
              </div>
              <div className="sprint-head-right">
                <span className="muted">
                  {formatDate(sprint.startDate)} — {formatDate(sprint.endDate)}
                </span>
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
