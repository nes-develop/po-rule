import { useEffect, useState } from "react";
import {
  GOAL_STATUS_LABELS,
  RELEASE_STATUS_LABELS,
  TASK_STATUS_LABELS,
  getMeetingType,
  type SearchResults,
} from "@shared";
import { api } from "../api";
import type { Tab } from "../navigation";
import { formatDate } from "../utils/date";

interface GlobalSearchProps {
  onNavigate: (tab: Tab) => void;
}

/** Сквозной поиск по всем разделам — поле в шапке приложения. */
export default function GlobalSearch({ onNavigate }: GlobalSearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const text = query.trim();
    if (text.length === 0) {
      setResults(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    // Небольшая задержка, чтобы не дёргать API на каждую букву.
    const timer = window.setTimeout(() => {
      api
        .search(text)
        .then((data) => {
          if (!cancelled) setResults(data);
        })
        .catch(() => {
          if (!cancelled) setResults(null);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  function go(tab: Tab) {
    onNavigate(tab);
    setQuery("");
    setResults(null);
  }

  const hasAnything =
    results !== null &&
    results.tasks.length +
      results.notes.length +
      results.goals.length +
      results.releases.length +
      results.sprints.length >
      0;

  return (
    <div className="global-search">
      <div className="global-search-input-wrap">
        <input
          className="global-search-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setQuery("");
              setResults(null);
            }
          }}
          placeholder="Поиск по всем разделам…"
          aria-label="Сквозной поиск"
        />
        {query.length > 0 && (
          <button
            className="icon-btn"
            title="Очистить"
            onClick={() => {
              setQuery("");
              setResults(null);
            }}
          >
            ×
          </button>
        )}
      </div>

      {query.trim().length > 0 && (
        <div className="global-search-results">
          {loading && <p className="muted global-search-empty">Ищу…</p>}
          {!loading && results && !hasAnything && (
            <p className="muted global-search-empty">Ничего не найдено.</p>
          )}

          {!loading && results && results.tasks.length > 0 && (
            <div className="search-group">
              <div className="search-group-title">Задачи</div>
              {results.tasks.map((task) => (
                <button
                  key={task.id}
                  className="search-result"
                  onClick={() => go("board")}
                >
                  <span>{task.title}</span>
                  <span className="badge badge-muted">{TASK_STATUS_LABELS[task.status]}</span>
                </button>
              ))}
            </div>
          )}

          {!loading && results && results.notes.length > 0 && (
            <div className="search-group">
              <div className="search-group-title">Заметки и встречи</div>
              {results.notes.map((note) => {
                const meetingType =
                  note.kind === "meeting" ? getMeetingType(note.tags) : null;
                return (
                  <button
                    key={note.id}
                    className="search-result"
                    onClick={() => go(note.kind === "meeting" ? "meetings" : "notes")}
                  >
                    <span>{note.title}</span>
                    <span className="search-result-badges">
                      {meetingType ? (
                        <span
                          className={`badge badge-meeting-type badge-meeting-${meetingType.key}`}
                        >
                          {meetingType.label}
                        </span>
                      ) : note.kind === "meeting" ? (
                        <span className="badge badge-meeting">Встреча</span>
                      ) : null}
                      {note.archived && <span className="badge badge-muted">Архив</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {!loading && results && results.goals.length > 0 && (
            <div className="search-group">
              <div className="search-group-title">Цели</div>
              {results.goals.map((goal) => (
                <button
                  key={goal.id}
                  className="search-result"
                  onClick={() => go("goals")}
                >
                  <span>{goal.title}</span>
                  <span className="badge badge-muted">
                    {goal.progress}% · {GOAL_STATUS_LABELS[goal.status]}
                  </span>
                </button>
              ))}
            </div>
          )}

          {!loading && results && results.releases.length > 0 && (
            <div className="search-group">
              <div className="search-group-title">Релизы</div>
              {results.releases.map((release) => (
                <button
                  key={release.id}
                  className="search-result"
                  onClick={() => go("releases")}
                >
                  <span>
                    {release.name}
                    {release.version ? ` v${release.version}` : ""}
                  </span>
                  <span className="badge badge-muted">
                    {formatDate(release.plannedDate)} ·{" "}
                    {RELEASE_STATUS_LABELS[release.status]}
                  </span>
                </button>
              ))}
            </div>
          )}

          {!loading && results && results.sprints.length > 0 && (
            <div className="search-group">
              <div className="search-group-title">Спринты</div>
              {results.sprints.map((sprint) => (
                <button
                  key={sprint.id}
                  className="search-result"
                  onClick={() => go("sprints")}
                >
                  <span>{sprint.name}</span>
                  <span className="badge badge-muted">
                    {formatDate(sprint.startDate)} — {formatDate(sprint.endDate)}
                    {sprint.closedAt ? " · закрыт" : ""}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
