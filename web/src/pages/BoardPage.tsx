import { useCallback, useEffect, useRef, useState } from "react";
import {
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  type Sprint,
  type TaskStatus,
  type TaskWithRelations,
  type TeamMember,
} from "@shared";
import { api } from "../api";
import SprintProgress from "../components/SprintProgress";
import TaskCard from "../components/TaskCard";
import TaskForm from "../components/TaskForm";
import { todayStr } from "../utils/date";

/** Доска задач по статусам + выбор спринта и его прогресс. */
export default function BoardPage() {
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [selectedSprintId, setSelectedSprintId] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskWithRelations | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<TaskStatus | null>(null);
  const [showClosedSprints, setShowClosedSprints] = useState(false);
  const initializedRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const [sprintList, taskList, teamList] = await Promise.all([
        api.listSprints(),
        api.listTasks(),
        api.listTeam(),
      ]);
      setSprints(sprintList);
      setTasks(taskList);
      setTeam(teamList);
      setError(null);

      // При первой загрузке выбираем активный спринт, если он есть.
      if (!initializedRef.current) {
        initializedRef.current = true;
        const today = todayStr();
        const active = sprintList.find(
          (sprint) =>
            !sprint.closedAt && sprint.startDate <= today && today <= sprint.endDate,
        );
        if (active) setSelectedSprintId(active.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const openSprints = sprints.filter((sprint) => !sprint.closedAt);
  const closedSprints = sprints.filter((sprint) => sprint.closedAt !== null);
  const closedSprintIds = new Set(closedSprints.map((sprint) => sprint.id));

  const selectedSprint =
    selectedSprintId === "all" || selectedSprintId === "backlog"
      ? null
      : (sprints.find((sprint) => sprint.id === selectedSprintId) ?? null);

  const sprintTasks = selectedSprint
    ? tasks.filter((task) => task.sprintId === selectedSprint.id)
    : [];

  // "backlog" — задачи, не привязанные ни к одному спринту.
  // "all" по умолчанию скрывает задачи закрытых спринтов, пока не включён фильтр.
  const visibleTasks = selectedSprint
    ? sprintTasks
    : selectedSprintId === "backlog"
      ? tasks.filter((task) => task.sprintId === null)
      : showClosedSprints
        ? tasks
        : tasks.filter(
            (task) => task.sprintId === null || !closedSprintIds.has(task.sprintId),
          );

  async function changeStatus(task: TaskWithRelations, status: TaskStatus) {
    try {
      await api.updateTask(task.id, { status });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function removeTask(task: TaskWithRelations) {
    if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
    try {
      await api.deleteTask(task.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function openCreate() {
    setEditingTask(null);
    setFormOpen(true);
  }

  function openEdit(task: TaskWithRelations) {
    setEditingTask(task);
    setFormOpen(true);
  }

  function toggleClosedSprints(checked: boolean) {
    setShowClosedSprints(checked);
    if (!checked && selectedSprint?.closedAt) {
      setSelectedSprintId("all");
    }
  }

  return (
    <div className="page-section">
      <div className="toolbar">
        <label className="field-inline">
          <span className="muted">Спринт:</span>
          <select
            value={selectedSprintId}
            onChange={(event) => setSelectedSprintId(event.target.value)}
          >
            <option value="all">
              {showClosedSprints ? "Все задачи" : "Все открытые задачи"}
            </option>
            <option value="backlog">Бэклог (без спринта)</option>
            {openSprints.map((sprint) => (
              <option key={sprint.id} value={sprint.id}>
                {sprint.name}
              </option>
            ))}
            {showClosedSprints && closedSprints.length > 0 && (
              <optgroup label="Закрытые спринты">
                {closedSprints.map((sprint) => (
                  <option key={sprint.id} value={sprint.id}>
                    {sprint.name} (закрыт)
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <label className="checkbox-row muted">
          <input
            type="checkbox"
            checked={showClosedSprints}
            onChange={(event) => toggleClosedSprints(event.target.checked)}
          />
          <span>Показывать закрытые спринты</span>
        </label>
        <button className="btn" onClick={openCreate}>
          + Новая задача
        </button>
      </div>

      {selectedSprint && (
        <section className="card">
          <div className="sprint-head">
            <div>
              <div className="release-title">
                <h2>{selectedSprint.name}</h2>
                {selectedSprint.closedAt && <span className="badge badge-muted">Закрыт</span>}
              </div>
              {selectedSprint.goal && <p className="muted">{selectedSprint.goal}</p>}
            </div>
            <span className="muted">
              {selectedSprint.startDate} — {selectedSprint.endDate}
            </span>
          </div>
          <SprintProgress sprint={selectedSprint} tasks={sprintTasks} />
        </section>
      )}

      {error && <p className="status status-error">{error}</p>}
      {loading && <p className="muted">Загружаю задачи…</p>}

      {!loading && visibleTasks.length === 0 && (
        <div className="empty">
          <p>
            {selectedSprintId === "backlog" ? "В бэклоге пока пусто." : "Задач пока нет."}
          </p>
          <button className="btn" onClick={openCreate}>
            + Создать первую задачу
          </button>
        </div>
      )}

      {!loading && visibleTasks.length > 0 && (
        <div className="board">
          {TASK_STATUSES.map((status) => {
            const columnTasks = visibleTasks.filter((task) => task.status === status);
            return (
              <div
                key={status}
                className={`board-column${dragOverStatus === status ? " board-column-over" : ""}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dragOverStatus !== status) setDragOverStatus(status);
                }}
                onDragLeave={(event) => {
                  // Сбрасываем подсветку, только когда курсор реально покинул колонку.
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                    setDragOverStatus((current) => (current === status ? null : current));
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragOverStatus(null);
                  const taskId = event.dataTransfer.getData("text/plain");
                  const task = tasks.find((item) => item.id === taskId);
                  if (task && task.status !== status) {
                    void changeStatus(task, status);
                  }
                }}
              >
                <div className="board-column-head">
                  <span>{TASK_STATUS_LABELS[status]}</span>
                  <span className="badge badge-muted">{columnTasks.length}</span>
                </div>
                <div className="board-column-body">
                  {columnTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onEdit={openEdit}
                      onDelete={(item) => void removeTask(item)}
                      onChangeStatus={(item, next) => void changeStatus(item, next)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {formOpen && (
        <TaskForm
          task={editingTask}
          allTasks={tasks}
          sprints={sprints}
          team={team}
          defaultSprintId={selectedSprint?.id}
          onClose={() => setFormOpen(false)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}
