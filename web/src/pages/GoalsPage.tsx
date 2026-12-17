import { useCallback, useEffect, useMemo, useState } from "react";
import {
  GOAL_STATUS_LABELS,
  buildGoalsReport,
  type Goal,
  type GoalStatus,
} from "@shared";
import { api } from "../api";
import GoalForm from "../components/GoalForm";
import { formatDate, todayStr } from "../utils/date";

const STATUS_BADGE: Record<GoalStatus, string> = {
  active: "badge-info",
  at_risk: "badge-warn",
  done: "badge-ok",
  cancelled: "badge-muted",
};

/** Страница целей: список, ручной прогресс и отчёт для чек-ина. */
export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [view, setView] = useState<"active" | "closed">("active");

  const load = useCallback(async () => {
    try {
      const list = await api.listGoals();
      setGoals(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  // Отчёт пересчитывается при любом изменении целей.
  const report = useMemo(() => buildGoalsReport(goals), [goals]);

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      setError(`Не удалось скопировать: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async function changeProgress(goal: Goal, delta: number) {
    const next = Math.min(100, Math.max(0, goal.progress + delta));
    if (next === goal.progress) return;
    try {
      await api.updateGoal(goal.id, { progress: next });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  // Быстрый перевод цели в "Достигнута" (с прогрессом 100%) и возврат в работу.
  async function toggleDone(goal: Goal) {
    try {
      if (goal.status === "done") {
        await api.updateGoal(goal.id, { status: "active" });
      } else {
        await api.updateGoal(goal.id, { status: "done", progress: 100 });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function removeGoal(goal: Goal) {
    if (!window.confirm(`Удалить цель «${goal.title}»?`)) return;
    try {
      await api.deleteGoal(goal.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function openCreate() {
    setEditingGoal(null);
    setFormOpen(true);
  }

  function openEdit(goal: Goal) {
    setEditingGoal(goal);
    setFormOpen(true);
  }

  const activeGoals = goals.filter(
    (goal) => goal.status === "active" || goal.status === "at_risk",
  );
  const closedGoals = goals.filter(
    (goal) => goal.status === "done" || goal.status === "cancelled",
  );
  const visibleGoals = view === "closed" ? closedGoals : activeGoals;

  return (
    <div className="page-section">
      <div className="toolbar">
        <h2>Цели</h2>
        <div className="toolbar-right">
          <div className="segmented">
            <button
              className={view === "active" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("active")}
            >
              Активные ({activeGoals.length})
            </button>
            <button
              className={view === "closed" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("closed")}
            >
              Закрытые ({closedGoals.length})
            </button>
          </div>
          <button className="btn" onClick={openCreate}>
            + Новая цель
          </button>
        </div>
      </div>

      {error && <p className="status status-error">{error}</p>}
      {message && <p className="status status-ok">{message}</p>}

      <section className="card">
        <div className="card-head">
          <h2>Отчёт по целям (для чек-ина)</h2>
          <button className="btn btn-secondary btn-small" onClick={() => void copyReport()}>
            {copied ? "Скопировано ✓" : "Скопировать отчёт"}
          </button>
        </div>
        <pre className="report-text">{report}</pre>
      </section>

      {loading && <p className="muted">Загружаю цели…</p>}

      {!loading && goals.length === 0 && (
        <div className="empty">
          <p>Целей пока нет.</p>
          <button className="btn" onClick={openCreate}>
            + Добавить первую цель
          </button>
        </div>
      )}

      {!loading && goals.length > 0 && visibleGoals.length === 0 && (
        <div className="empty">
          <p>
            {view === "closed"
              ? "Закрытых целей пока нет. Достигнутые и отменённые цели будут лежать здесь."
              : "Активных целей нет. Создай новую или загляни в закрытые."}
          </p>
        </div>
      )}

      {visibleGoals.map((goal) => {
        const overdue =
          goal.dueDate !== null &&
          goal.dueDate < todayStr() &&
          goal.status !== "done" &&
          goal.status !== "cancelled";

        return (
          <section key={goal.id} className="card">
            <div className="sprint-head">
              <div>
                <div className="release-title">
                  <h2>{goal.title}</h2>
                  <span className={`badge ${STATUS_BADGE[goal.status]}`}>
                    {GOAL_STATUS_LABELS[goal.status]}
                  </span>
                </div>
                {goal.description && <p className="muted">{goal.description}</p>}
                {goal.dueDate && (
                  <p className={overdue ? "overdue-text" : "muted"}>
                    Срок: {formatDate(goal.dueDate)}
                    {overdue ? " · просрочено" : ""}
                  </p>
                )}
              </div>
              <div className="sprint-head-right">
                <button
                  className="icon-btn"
                  title="Редактировать"
                  onClick={() => openEdit(goal)}
                >
                  ✎
                </button>
                <button
                  className="icon-btn danger"
                  title="Удалить"
                  onClick={() => void removeGoal(goal)}
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="goal-progress-row">
              <div className="progress-bar goal-bar">
                <div className="progress-fill" style={{ width: `${goal.progress}%` }} />
              </div>
              <strong className="goal-percent">{goal.progress}%</strong>
            </div>

            <div className="goal-actions">
              <button
                className="btn btn-secondary btn-small"
                onClick={() => void changeProgress(goal, -10)}
              >
                −10%
              </button>
              <button
                className="btn btn-secondary btn-small"
                onClick={() => void changeProgress(goal, 10)}
              >
                +10%
              </button>
              {goal.status === "done" ? (
                <button
                  className="btn btn-secondary btn-small"
                  onClick={() => void toggleDone(goal)}
                >
                  ↩ Вернуть в работу
                </button>
              ) : (
                <button
                  className="btn btn-secondary btn-small"
                  onClick={() => void toggleDone(goal)}
                >
                  ✓ Достигнута
                </button>
              )}
            </div>
          </section>
        );
      })}

      {formOpen && (
        <GoalForm
          goal={editingGoal}
          onClose={() => setFormOpen(false)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}
