import {
  PRIORITY_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  type TaskStatus,
  type TaskWithRelations,
} from "@shared";
import { formatDate, todayStr } from "../utils/date";

interface TaskCardProps {
  task: TaskWithRelations;
  onEdit: (task: TaskWithRelations) => void;
  onDelete: (task: TaskWithRelations) => void;
  onChangeStatus: (task: TaskWithRelations, status: TaskStatus) => void;
}

/** Карточка задачи на доске. */
export default function TaskCard({ task, onEdit, onDelete, onChangeStatus }: TaskCardProps) {
  const isOverdue = task.dueDate !== null && task.dueDate < todayStr() && task.status !== "done";

  return (
    <article
      className={`task-card${task.status === "blocked" ? " task-card-blocked" : ""}`}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", task.id);
        event.dataTransfer.effectAllowed = "move";
      }}
    >
      <div className="task-card-top">
        <span className={`priority priority-${task.priority}`}>
          {PRIORITY_LABELS[task.priority]}
        </span>
        <div className="task-card-actions">
          <button className="icon-btn" title="Редактировать" onClick={() => onEdit(task)}>
            ✎
          </button>
          <button
            className="icon-btn danger"
            title="Удалить"
            onClick={() => onDelete(task)}
          >
            ✕
          </button>
        </div>
      </div>

      {task.storyId && (
        <div className="task-story-link" title="Story создана из этой задачи">
          → Story создана
        </div>
      )}

      <h3 className="task-title">{task.title}</h3>
      {task.description && <p className="task-desc">{task.description}</p>}

      {task.blockedBy.length > 0 && (
        <div
          className="task-blocked"
          title={`Блокируется задачами: ${task.blockedBy.map((t) => t.title).join(", ")}`}
        >
          ⛔ Блокируется: {task.blockedBy.map((t) => t.title).join(", ")}
        </div>
      )}
      {task.blocks.length > 0 && (
        <div className="task-blocks" title="Какие задачи блокирует эта задача">
          Блокирует: {task.blocks.map((t) => t.title).join(", ")}
        </div>
      )}

      <div className="task-meta">
        {task.assignee && <span>👤 {task.assignee}</span>}
        {task.dueDate && (
          <span className={isOverdue ? "overdue" : ""}>
            📅 {formatDate(task.dueDate)}
          </span>
        )}
        {task.status === "done" && task.completedAt && (
          <span className="task-completed">
            ✓ Закрыта: {formatDate(task.completedAt.slice(0, 10))}
          </span>
        )}
      </div>

      <select
        className="status-select"
        value={task.status}
        aria-label="Статус задачи"
        onChange={(event) => onChangeStatus(task, event.target.value as TaskStatus)}
      >
        {TASK_STATUSES.map((status) => (
          <option key={status} value={status}>
            {TASK_STATUS_LABELS[status]}
          </option>
        ))}
      </select>
    </article>
  );
}
