import { useCallback, useEffect, useState } from "react";
import { ITERATIONS, PROJECT_NAME, type HealthResponse } from "@shared";

interface HealthState {
  loading: boolean;
  data: HealthResponse | null;
  error: string | null;
}

export default function App() {
  const [health, setHealth] = useState<HealthState>({
    loading: true,
    data: null,
    error: null,
  });

  const checkHealth = useCallback(async () => {
    setHealth({ loading: true, data: null, error: null });
    try {
      const response = await fetch("/api/health");
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as HealthResponse;
      setHealth({ loading: false, data, error: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setHealth({ loading: false, data: null, error: message });
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const apiOk = health.data?.status === "ok" && health.data?.db === "ok";

  return (
    <div className="page">
      <header className="header">
        <div>
          <h1>{PROJECT_NAME}</h1>
          <p className="subtitle">
            Задачи, спринты, релизы, цели и заметки — в одном месте
          </p>
        </div>
        <span className="badge badge-muted">Итерация 0 · каркас</span>
      </header>

      <section className="card">
        <div className="card-head">
          <h2>Состояние системы</h2>
          <button className="btn" onClick={() => void checkHealth()} disabled={health.loading}>
            {health.loading ? "Проверяю…" : "Проверить"}
          </button>
        </div>

        {health.loading && <p className="muted">Подключаюсь к API…</p>}

        {!health.loading && health.error && (
          <p className="status status-error">
            API недоступен: {health.error}. Запущен ли <code>npm run dev:api</code>?
          </p>
        )}

        {!health.loading && health.data && (
          <ul className="status-list">
            <li className={`status ${apiOk ? "status-ok" : "status-warn"}`}>
              API: {health.data.status === "ok" ? "работает" : "ошибка"}
            </li>
            <li className={`status ${health.data.db === "ok" ? "status-ok" : "status-error"}`}>
              База данных: {health.data.db === "ok" ? "работает" : "недоступна"}
            </li>
            <li className="status status-muted">
              Время ответа: {new Date(health.data.time).toLocaleTimeString("ru-RU")}
            </li>
          </ul>
        )}
      </section>

      <section className="card">
        <h2>План итераций</h2>
        <ol className="iterations">
          {ITERATIONS.map((iteration) => (
            <li key={iteration.id} className={iteration.done ? "iteration iteration-done" : "iteration"}>
              <span className="iteration-num">{iteration.id}</span>
              <div className="iteration-body">
                <strong>{iteration.title}</strong>
                <span className="muted">{iteration.description}</span>
              </div>
              <span className={`badge ${iteration.done ? "badge-ok" : "badge-muted"}`}>
                {iteration.done ? "готово" : "впереди"}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
