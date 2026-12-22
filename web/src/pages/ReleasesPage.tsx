import { useCallback, useEffect, useRef, useState } from "react";
import {
  RELEASE_STATUS_LABELS,
  TASK_STATUS_LABELS,
  calcMilestoneStatus,
  calcReleaseReadiness,
  type Release,
  type ReleaseStatus,
  type Story,
  type TaskWithRelations,
} from "@shared";
import { api } from "../api";
import ReleaseForm from "../components/ReleaseForm";
import ReleaseGantt from "../components/ReleaseGantt";
import { formatDate } from "../utils/date";

const STATUS_BADGE: Record<ReleaseStatus, string> = {
  planned: "badge-muted",
  in_progress: "badge-info",
  nt: "badge-purple",
  released: "badge-ok",
  cancelled: "badge-muted",
};

const isClosedRelease = (release: Release) =>
  release.status === "released" || release.status === "cancelled";

interface ReleasesPageProps {
  /** Релиз, на который нужно перейти с другой вкладки (например, с карточки Story). */
  focusReleaseId?: string | null;
  /** Сообщить наверх, что фокус обработан. */
  onFocusHandled?: () => void;
  /** Перейти на вкладку «Story» и показать нужную Story. */
  onOpenStory?: (storyId: string) => void;
}

/** Страница релизов: статус, чек-лист, блокеры, задачи, Story, риск. */
export default function ReleasesPage({
  focusReleaseId,
  onFocusHandled,
  onOpenStory,
}: ReleasesPageProps) {
  const [releases, setReleases] = useState<Release[]>([]);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const focusTimers = useRef<{ scroll?: number; highlight?: number }>({});
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingRelease, setEditingRelease] = useState<Release | null>(null);
  const [view, setView] = useState<"active" | "archive">("active");

  const load = useCallback(async () => {
    try {
      const [releaseList, taskList, storyList] = await Promise.all([
        api.listReleases(),
        api.listTasks(),
        api.listStories(),
      ]);
      setReleases(releaseList);
      setTasks(taskList);
      setStories(storyList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  useEffect(
    () => () => {
      window.clearTimeout(focusTimers.current.scroll);
      window.clearTimeout(focusTimers.current.highlight);
    },
    [],
  );

  // Переход на конкретный релиз: выбираем нужную вкладку, скроллим и подсвечиваем.
  useEffect(() => {
    if (!focusReleaseId || loading) return;
    const target = releases.find((release) => release.id === focusReleaseId);
    if (!target) {
      onFocusHandled?.();
      return;
    }
    window.clearTimeout(focusTimers.current.scroll);
    window.clearTimeout(focusTimers.current.highlight);
    setView(isClosedRelease(target) ? "archive" : "active");
    setHighlightId(focusReleaseId);
    onFocusHandled?.();
    focusTimers.current.scroll = window.setTimeout(() => {
      document
        .getElementById(`release-${focusReleaseId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
    focusTimers.current.highlight = window.setTimeout(
      () => setHighlightId(null),
      3400,
    );
  }, [focusReleaseId, loading, releases, onFocusHandled]);

  // Быстрое переключение пункта чек-листа прямо из карточки релиза.
  async function toggleChecklistItem(release: Release, itemId: string) {
    const checklist = release.checklist.map((item) => ({
      title: item.title,
      done: item.id === itemId ? !item.done : item.done,
    }));
    try {
      await api.updateRelease(release.id, { checklist });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  // Быстрое переключение "снят/не снят" у блокера.
  async function toggleBlocker(release: Release, blockerId: string) {
    const blockers = release.blockers.map((blocker) => ({
      text: blocker.text,
      resolved: blocker.id === blockerId ? !blocker.resolved : blocker.resolved,
    }));
    try {
      await api.updateRelease(release.id, { blockers });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function toggleMilestone(release: Release, milestoneId: string, done: boolean) {
    try {
      await api.updateMilestone(release.id, milestoneId, { done });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function changeMilestoneDate(
    release: Release,
    milestoneId: string,
    plannedDate: string,
  ) {
    try {
      await api.updateMilestone(release.id, milestoneId, {
        plannedDate: plannedDate || null,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function removeRelease(release: Release) {
    if (!window.confirm(`Удалить релиз «${release.name}»?`)) return;
    try {
      await api.deleteRelease(release.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function openCreate() {
    setEditingRelease(null);
    setFormOpen(true);
  }

  function openEdit(release: Release) {
    setEditingRelease(release);
    setFormOpen(true);
  }

  const activeReleases = releases.filter((release) => !isClosedRelease(release));
  const archivedReleases = releases.filter(isClosedRelease);
  const visibleReleases = view === "archive" ? archivedReleases : activeReleases;

  return (
    <div className="page-section">
      <div className="toolbar">
        <h2>Релизы</h2>
        <div className="toolbar-right">
          <div className="segmented">
            <button
              className={view === "active" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("active")}
            >
              Активные ({activeReleases.length})
            </button>
            <button
              className={view === "archive" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("archive")}
            >
              Архив ({archivedReleases.length})
            </button>
          </div>
          <button className="btn" onClick={openCreate}>
            + Новый релиз
          </button>
        </div>
      </div>

      {error && <p className="status status-error">{error}</p>}
      {loading && <p className="muted">Загружаю релизы…</p>}

      {!loading && releases.length === 0 && (
        <div className="empty">
          <p>Релизов пока нет.</p>
          <button className="btn" onClick={openCreate}>
            + Создать первый релиз
          </button>
        </div>
      )}

      {!loading && releases.length > 0 && visibleReleases.length === 0 && (
        <div className="empty">
          <p>
            {view === "archive"
              ? "В архиве пока пусто. Выпущенные и отменённые релизы будут появляться здесь."
              : "Активных релизов нет. Создай новый или загляни в архив."}
          </p>
        </div>
      )}

      {visibleReleases.map((release) => {
        const readiness = calcReleaseReadiness(release);

        let daysLabel: string;
        if (readiness.daysLeft === 0) daysLabel = "релиз сегодня";
        else if (readiness.daysLeft > 0) daysLabel = `до релиза ${readiness.daysLeft} дн.`;
        else daysLabel = `просрочен на ${Math.abs(readiness.daysLeft)} дн.`;

        // Расшифровка, почему релиз помечен как рискованный.
        const riskReasons: string[] = [];
        if (readiness.hasOpenBlockers) {
          const openCount = release.blockers.filter((blocker) => !blocker.resolved).length;
          riskReasons.push(`открытые блокеры: ${openCount}`);
        }
        if (!readiness.checklistReady) riskReasons.push("чек-лист не закрыт");
        if (readiness.daysLeft < 0) riskReasons.push("срок релиза прошёл");
        if (readiness.overdueMilestones > 0) {
          riskReasons.push(`просрочено вех: ${readiness.overdueMilestones}`);
        }

        return (
          <section
            key={release.id}
            id={`release-${release.id}`}
            className={`card${highlightId === release.id ? " card-focus" : ""}`}
          >
            <div className="sprint-head">
              <div>
                <div className="release-title">
                  <h2>{release.name}</h2>
                  {release.version && (
                    <span className="badge badge-muted">v{release.version}</span>
                  )}
                  <span className={`badge ${STATUS_BADGE[release.status]}`}>
                    {RELEASE_STATUS_LABELS[release.status]}
                  </span>
                  {readiness.isAtRisk && <span className="badge badge-error">Риск релиза</span>}
                </div>
                <p className="muted">
                  Плановая дата: {formatDate(release.plannedDate)} · {daysLabel}
                </p>
              </div>
              <div className="sprint-head-right">
                <button
                  className="icon-btn"
                  title="Редактировать"
                  onClick={() => openEdit(release)}
                >
                  ✎
                </button>
                <button
                  className="icon-btn danger"
                  title="Удалить"
                  onClick={() => void removeRelease(release)}
                >
                  ✕
                </button>
              </div>
            </div>

            {readiness.isAtRisk && riskReasons.length > 0 && (
              <p className="status status-error">
                Риск релиза: {riskReasons.join(" · ")}
              </p>
            )}

            <div className="milestone-block">
              <h3 className="release-section-title">Вехи</h3>
              {release.milestones.length === 0 ? (
                <p className="muted">Вехи не заданы.</p>
              ) : (
                <div className="milestone-grid">
                  {release.milestones.map((milestone) => {
                    const status = calcMilestoneStatus(milestone);
                    return (
                      <div
                        key={milestone.id}
                        className={`milestone-card milestone-${milestone.key} milestone-state-${status.state}`}
                      >
                        <div className="milestone-card-head">
                          <label className="checkbox-row">
                            <input
                              type="checkbox"
                              checked={milestone.done}
                              onChange={(event) =>
                                void toggleMilestone(
                                  release,
                                  milestone.id,
                                  event.target.checked,
                                )
                              }
                            />
                            <strong className={milestone.done ? "done-text" : ""}>
                              {milestone.title}
                            </strong>
                          </label>
                          <span className={`badge badge-ms-${status.state}`}>
                            {status.label}
                          </span>
                        </div>
                        <input
                          type="date"
                          className="milestone-date"
                          value={milestone.plannedDate ?? ""}
                          onChange={(event) =>
                            void changeMilestoneDate(
                              release,
                              milestone.id,
                              event.target.value,
                            )
                          }
                          aria-label={`Дата вехи ${milestone.title}`}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="release-stories">
              <h3 className="release-section-title">
                Story релиза ({release.stories.length})
              </h3>
              {release.stories.length === 0 ? (
                <p className="muted">
                  Story не привязаны. Привязать можно в форме Story (поле «Релиз»).
                </p>
              ) : (
                <ul className="check-list">
                  {release.stories.map((story) => (
                    <li key={story.id} className="release-story">
                      <button
                        type="button"
                        className="release-story-link"
                        title="Открыть Story"
                        onClick={() => onOpenStory?.(story.id)}
                      >
                        {story.title} →
                      </button>
                      {story.sprint && (
                        <span className="muted release-story-sprint">
                          {story.sprint.name}
                        </span>
                      )}
                      <span className="release-story-badges">
                        <span className="badge badge-muted">
                          {story.phasesDone}/{story.phasesTotal} фаз
                        </span>
                        {story.phasesCompleted ? (
                          <span className="badge badge-ok">✓ Завершена</span>
                        ) : (
                          <span className="badge badge-info">В работе</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <ReleaseGantt
              release={release}
              stories={stories.filter((story) => story.releaseId === release.id)}
              onOpenStory={onOpenStory}
            />

            <div className="release-grid">
              <div>
                <h3 className="release-section-title">
                  Чек-лист ({readiness.checklistDone}/{readiness.checklistTotal})
                </h3>
                {release.checklist.length === 0 ? (
                  <p className="muted">Чек-лист пуст.</p>
                ) : (
                  <ul className="check-list">
                    {release.checklist.map((item) => (
                      <li key={item.id}>
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={item.done}
                            onChange={() => void toggleChecklistItem(release, item.id)}
                          />
                          <span className={item.done ? "done-text" : ""}>{item.title}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="release-section-title">Блокеры</h3>
                {release.blockers.length === 0 ? (
                  <p className="muted">Блокеров нет.</p>
                ) : (
                  <ul className="check-list">
                    {release.blockers.map((blocker) => (
                      <li key={blocker.id}>
                        <label className="checkbox-row">
                          <input
                            type="checkbox"
                            checked={blocker.resolved}
                            onChange={() => void toggleBlocker(release, blocker.id)}
                          />
                          <span className={blocker.resolved ? "done-text" : ""}>
                            {blocker.text}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="release-section-title">Связанные задачи</h3>
                {release.tasks.length === 0 ? (
                  <p className="muted">Задач нет.</p>
                ) : (
                  <ul className="check-list">
                    {release.tasks.map((task) => (
                      <li key={task.id} className="release-task">
                        <span>{task.title}</span>
                        <span className="badge badge-muted">{TASK_STATUS_LABELS[task.status]}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        );
      })}

      {formOpen && (
        <ReleaseForm
          release={editingRelease}
          allTasks={tasks}
          onClose={() => setFormOpen(false)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}
