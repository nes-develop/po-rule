import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_STORY_PHASES,
  RELEASE_STATUS_LABELS,
  TASK_STATUS_LABELS,
  areAllStoryPhasesDone,
  calcStoryProgress,
  getCurrentStoryPhase,
  isStoryAwaitingRelease,
  isStoryDone,
  isStoryPhaseOverdue,
  isStoryPhasePassed,
  type Goal,
  type Release,
  type Sprint,
  type Story,
  type StoryPhase,
  type TaskWithRelations,
  type TeamMember,
} from "@shared";
import { api } from "../api";
import StoryForm from "../components/StoryForm";
import Modal from "../components/Modal";
import { formatDate } from "../utils/date";

function formatRange(start: string | null, end: string | null): string {
  if (start && end) return `${formatDate(start)} – ${formatDate(end)}`;
  if (start) return `с ${formatDate(start)}`;
  if (end) return `до ${formatDate(end)}`;
  return "—";
}

function phaseActualRange(phase: StoryPhase): string {
  return formatRange(phase.actualStart, phase.actualEnd);
}

interface StoriesPageProps {
  /** Перейти на вкладку «Релизы» и показать нужный релиз. */
  onOpenRelease?: (releaseId: string) => void;
  /** Story, на которую нужно перейти из релиза. */
  focusStoryId?: string | null;
  /** Сообщить наверх, что фокус обработан. */
  onFocusHandled?: () => void;
}

/** Страница Story: список, фазы с владельцами и датами, «продвинуть фазу». */
export default function StoriesPage({
  onOpenRelease,
  focusStoryId,
  onFocusHandled,
}: StoriesPageProps) {
  const [stories, setStories] = useState<Story[]>([]);
  const [highlightStoryId, setHighlightStoryId] = useState<string | null>(null);
  const focusTimers = useRef<{ scroll?: number; highlight?: number }>({});
  const [goals, setGoals] = useState<Goal[]>([]);
  const [releases, setReleases] = useState<Release[]>([]);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [phaseTemplate, setPhaseTemplate] = useState<string[]>(DEFAULT_STORY_PHASES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingStory, setEditingStory] = useState<Story | null>(null);
  const [sourceTask, setSourceTask] = useState<TaskWithRelations | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [view, setView] = useState<"active" | "done">("active");

  const load = useCallback(async () => {
    try {
      const [storyList, goalList, releaseList, sprintList, teamList, taskList, settings] =
        await Promise.all([
          api.listStories(),
          api.listGoals(),
          api.listReleases(),
          api.listSprints(),
          api.listTeam(),
          api.listTasks(),
          api.getSettings(),
        ]);
      setStories(storyList);
      setGoals(goalList);
      setReleases(releaseList);
      setSprints(sprintList);
      setTeam(teamList);
      setTasks(taskList);
      setPhaseTemplate(settings.storyPhases);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  // Таймеры подсветки живут до следующего перехода или размонтирования,
  // чтобы сброс фокуса наверху не отменял прокрутку.
  useEffect(
    () => () => {
      window.clearTimeout(focusTimers.current.scroll);
      window.clearTimeout(focusTimers.current.highlight);
    },
    [],
  );

  // Переход на конкретную Story из релиза: выбираем нужный сегмент, скроллим и подсвечиваем.
  useEffect(() => {
    if (!focusStoryId || loading) return;
    const target = stories.find((story) => story.id === focusStoryId);
    if (!target) {
      onFocusHandled?.();
      return;
    }
    window.clearTimeout(focusTimers.current.scroll);
    window.clearTimeout(focusTimers.current.highlight);
    setView(isStoryDone(target) ? "done" : "active");
    setHighlightStoryId(focusStoryId);
    onFocusHandled?.();
    focusTimers.current.scroll = window.setTimeout(() => {
      document
        .getElementById(`story-${focusStoryId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
    focusTimers.current.highlight = window.setTimeout(
      () => setHighlightStoryId(null),
      3400,
    );
  }, [focusStoryId, loading, stories, onFocusHandled]);

  function openCreate() {
    setEditingStory(null);
    setSourceTask(null);
    setFormOpen(true);
  }

  function openCreateFromTask(task: TaskWithRelations) {
    setEditingStory(null);
    setSourceTask(task);
    setPickerOpen(false);
    setFormOpen(true);
  }

  function openEdit(story: Story) {
    setEditingStory(story);
    setSourceTask(null);
    setFormOpen(true);
  }

  async function removeStory(story: Story) {
    if (!window.confirm(`Удалить Story «${story.title}»?`)) return;
    try {
      await api.deleteStory(story.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function advancePhase(story: Story) {
    setError(null);
    try {
      const updated = await api.advanceStoryPhase(story.id);
      const done = isStoryDone(updated);
      const awaitingRelease = isStoryAwaitingRelease(updated);
      setMessage(
        done
          ? `Story «${updated.title}» завершена — все фазы пройдены.`
          : awaitingRelease
            ? `Story «${updated.title}»: все фазы пройдены, но релиз не привязан — Story не закрыта.`
            : `Фаза «${getCurrentStoryPhase(updated)?.title ?? ""}» стала текущей.`,
      );
      window.setTimeout(() => setMessage(null), 3000);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  const activeStories = stories.filter((story) => !isStoryDone(story));
  const doneStories = stories.filter((story) => isStoryDone(story));
  const visibleStories = view === "done" ? doneStories : activeStories;
  // Личные задачи, из которых ещё не создана Story.
  const freeTasks = tasks.filter((task) => task.storyId === null);

  return (
    <div className="page-section">
      <div className="toolbar">
        <h2>Story</h2>
        <div className="toolbar-right">
          <div className="segmented">
            <button
              className={view === "active" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("active")}
            >
              В работе ({activeStories.length})
            </button>
            <button
              className={view === "done" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("done")}
            >
              Завершённые ({doneStories.length})
            </button>
          </div>
          <button
            className="btn btn-secondary"
            onClick={() => setPickerOpen(true)}
            disabled={freeTasks.length === 0}
            title={
              freeTasks.length === 0
                ? "Все задачи уже связаны со Story"
                : "Создать Story из личной задачи"
            }
          >
            Из задачи
          </button>
          <button className="btn" onClick={openCreate}>
            + Новая Story
          </button>
        </div>
      </div>

      {error && <p className="status status-error">{error}</p>}
      {message && <p className="status status-ok">{message}</p>}

      {team.length === 0 && !loading && (
        <p className="muted">
          Справочник команды пуст — владельцев фаз можно добавить во вкладке
          «Настройки» → «Команда».
        </p>
      )}

      {loading && <p className="muted">Загружаю Story…</p>}

      {!loading && stories.length === 0 && (
        <div className="empty">
          <p>Story пока нет. Story — то, что уходит команде: аналитика → разработка → тестирование.</p>
          <button className="btn" onClick={openCreate}>
            + Добавить первую Story
          </button>
        </div>
      )}

      {!loading && stories.length > 0 && visibleStories.length === 0 && (
        <div className="empty">
          <p>
            {view === "done"
              ? "Завершённых Story пока нет."
              : "Все Story завершены — новых в работе нет."}
          </p>
        </div>
      )}

      {visibleStories.map((story) => {
        const current = getCurrentStoryPhase(story);
        const allPhasesDone = areAllStoryPhasesDone(story);
        const done = isStoryDone(story);
        const awaitingRelease = isStoryAwaitingRelease(story);
        const progress = calcStoryProgress(story);

        return (
          <section
            key={story.id}
            id={`story-${story.id}`}
            className={`card story-card${
              highlightStoryId === story.id ? " card-focus" : ""
            }`}
          >
            <div className="sprint-head">
              <div>
                <div className="release-title">
                  <h2>{story.title}</h2>
                  {done && <span className="badge badge-ok">Завершена</span>}
                  {awaitingRelease && (
                    <span className="badge badge-warn">Фазы пройдены · нужен релиз</span>
                  )}
                  {story.goal && (
                    <span className="badge badge-info">🎯 {story.goal.title}</span>
                  )}
                  {story.release && (
                    <button
                      type="button"
                      className="badge badge-purple"
                      title="Открыть релиз и посмотреть его связи"
                      onClick={() =>
                        story.releaseId && onOpenRelease?.(story.releaseId)
                      }
                    >
                      🚀 {story.release.name} ·{" "}
                      {RELEASE_STATUS_LABELS[story.release.status]} →
                    </button>
                  )}
                  {story.sprint && (
                    <span className="badge badge-muted">🏃 {story.sprint.name}</span>
                  )}
                </div>
                {story.description && <p className="muted">{story.description}</p>}
              </div>
              <div className="sprint-head-right">
                <button
                  className="icon-btn"
                  title="Редактировать"
                  onClick={() => openEdit(story)}
                >
                  ✎
                </button>
                <button
                  className="icon-btn danger"
                  title="Удалить"
                  onClick={() => void removeStory(story)}
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="goal-progress-row">
              <div className="progress-bar goal-bar">
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <strong className="goal-percent">{progress}%</strong>
            </div>

            <div className="story-current-line">
              {done ? (
                <span className="muted">Все фазы пройдены. Story завершена.</span>
              ) : awaitingRelease ? (
                <span className="muted">
                  Все фазы пройдены, но Story не привязана к релизу — добавь
                  релиз в ✎, чтобы завершить.
                </span>
              ) : current ? (
                <span>
                  Текущая фаза: <strong>{current.title}</strong>
                  {current.owner ? ` · ${current.owner.name}` : " · владелец не назначен"}
                  {isStoryPhaseOverdue(current) && (
                    <span className="overdue-text"> · просрочена</span>
                  )}
                </span>
              ) : null}
            </div>

            <div className="story-phases">
              {story.phases.map((phase) => {
                const phaseDone = phase.actualEnd !== null;
                const phasePassed = isStoryPhasePassed(phase);
                const isCurrent = current?.id === phase.id;
                const overdue = isStoryPhaseOverdue(phase);
                const stateClass = phasePassed
                  ? " story-phase-done"
                  : isCurrent
                    ? " story-phase-current"
                    : "";

                return (
                  <div key={phase.id} className={`story-phase${stateClass}`}>
                    <div className="story-phase-head">
                      <span className="story-phase-title">
                        {phase.order + 1}. {phase.title}
                        {phase.skipped && " · пропущена"}
                      </span>
                      <span
                        className={`badge ${
                          phase.skipped
                            ? "badge-muted"
                            : phaseDone
                              ? "badge-ok"
                              : isCurrent
                                ? "badge-info"
                                : "badge-muted"
                        }`}
                      >
                        {phase.skipped
                          ? "Пропущена"
                          : phaseDone
                            ? "Пройдена"
                            : isCurrent
                              ? "Текущая"
                              : "Ожидает"}
                      </span>
                    </div>
                    <div className="story-phase-meta">
                      <span>
                        👤 {phase.owner ? phase.owner.name : "не назначен"}
                      </span>
                      <span className="muted">
                        План: {formatRange(phase.plannedStart, phase.plannedEnd)}
                      </span>
                      <span className="muted">
                        Факт: {phaseActualRange(phase)}
                      </span>
                      {overdue && (
                        <span className="overdue-text">
                          ⚠ Просрочена (план до {formatDate(phase.plannedEnd!)})
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="goal-actions">
              <button
                className="btn btn-secondary btn-small"
                onClick={() => void advancePhase(story)}
                disabled={allPhasesDone}
              >
                {allPhasesDone
                  ? done
                    ? "Все фазы пройдены"
                    : "Ждёт привязки к релизу"
                  : "Продвинуть фазу →"}
              </button>
            </div>
          </section>
        );
      })}

      {formOpen && (
        <StoryForm
          story={editingStory}
          sourceTask={sourceTask}
          goals={goals}
          releases={releases}
          sprints={sprints}
          team={team}
          phaseTemplate={phaseTemplate}
          onClose={() => setFormOpen(false)}
          onSaved={() => void load()}
        />
      )}

      {pickerOpen && (
        <Modal title="Story из задачи" onClose={() => setPickerOpen(false)}>
          <p className="muted">
            Задача останется в личном списке PO и получит пометку «→ Story создана».
          </p>
          {freeTasks.length === 0 ? (
            <p className="muted">Свободных задач нет.</p>
          ) : (
            <div className="story-task-picker">
              {freeTasks.map((task) => (
                <button
                  key={task.id}
                  className="story-task-option"
                  onClick={() => openCreateFromTask(task)}
                >
                  <span>{task.title}</span>
                  <span className="badge badge-muted">
                    {TASK_STATUS_LABELS[task.status]}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
