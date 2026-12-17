import { useCallback, useEffect, useMemo, useState } from "react";
import {
  buildWeeklyReport,
  type Goal,
  type Release,
  type Sprint,
  type TaskWithRelations,
} from "@shared";
import { api } from "../api";

/** Еженедельный отчёт для руководителя кластера: статусы, релизы, вехи, цели. */
export default function ReportPage() {
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [releases, setReleases] = useState<Release[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const [sprintList, taskList, releaseList, goalList] = await Promise.all([
        api.listSprints(),
        api.listTasks(),
        api.listReleases(),
        api.listGoals(),
      ]);
      setSprints(sprintList);
      setTasks(taskList);
      setReleases(releaseList);
      setGoals(goalList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const report = useMemo(
    () => buildWeeklyReport({ sprints, tasks, releases, goals }),
    [sprints, tasks, releases, goals],
  );

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      setError(
        `Не удалось скопировать: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return (
    <div className="page-section">
      <div className="toolbar">
        <h2>Еженедельный отчёт</h2>
        <button className="btn btn-secondary btn-small" onClick={() => void load()}>
          Обновить
        </button>
      </div>

      <p className="muted">
        Отчёт для руководителя кластера: спринт, статусы задач, блокеры, релизы с
        вехами и цели. Бот присылает его в Telegram по расписанию из вкладки
        «Настройки» (по умолчанию — по средам в 12:00).
      </p>

      {error && <p className="status status-error">{error}</p>}
      {loading && <p className="muted">Собираю отчёт…</p>}

      {!loading && (
        <section className="card">
          <div className="card-head">
            <h2>Текст отчёта</h2>
            <button className="btn btn-secondary btn-small" onClick={() => void copyReport()}>
              {copied ? "Скопировано ✓" : "Скопировать отчёт"}
            </button>
          </div>
          <pre className="report-text">{report}</pre>
        </section>
      )}
    </div>
  );
}
