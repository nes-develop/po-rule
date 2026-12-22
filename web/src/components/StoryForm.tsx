import { useState, type FormEvent } from "react";
import {
  RELEASE_STATUS_LABELS,
  type Goal,
  type Release,
  type Sprint,
  type Story,
  type TaskWithRelations,
  type TeamMember,
} from "@shared";
import { api, type StoryInput, type StoryPhaseInput } from "../api";
import Modal from "./Modal";

interface PhaseDraft {
  id?: string;
  title: string;
  ownerId: string;
  plannedStart: string;
  plannedEnd: string;
  actualStart: string;
  actualEnd: string;
  skipped: boolean;
}

interface StoryFormProps {
  /** null — создаём новую Story. */
  story: Story | null;
  /** Задача-источник, если Story создаётся из личной задачи PO. */
  sourceTask?: TaskWithRelations | null;
  goals: Goal[];
  releases: Release[];
  sprints: Sprint[];
  team: TeamMember[];
  /** Шаблон фаз из настроек — для новой Story. */
  phaseTemplate: string[];
  onClose: () => void;
  onSaved: () => void;
}

function emptyPhase(title: string): PhaseDraft {
  return {
    title,
    ownerId: "",
    plannedStart: "",
    plannedEnd: "",
    actualStart: "",
    actualEnd: "",
    skipped: false,
  };
}

/** Форма создания/редактирования Story: привязки и фазы с владельцами и датами. */
export default function StoryForm({
  story,
  sourceTask,
  goals,
  releases,
  sprints,
  team,
  phaseTemplate,
  onClose,
  onSaved,
}: StoryFormProps) {
  const [title, setTitle] = useState(story?.title ?? sourceTask?.title ?? "");
  const [description, setDescription] = useState(
    story?.description ?? sourceTask?.description ?? "",
  );
  const [goalId, setGoalId] = useState(story?.goalId ?? "");
  const [releaseId, setReleaseId] = useState(story?.releaseId ?? "");
  const [sprintId, setSprintId] = useState(story?.sprintId ?? "");
  const [phases, setPhases] = useState<PhaseDraft[]>(() =>
    story
      ? story.phases.map((phase) => ({
          id: phase.id,
          title: phase.title,
          ownerId: phase.ownerId ?? "",
          plannedStart: phase.plannedStart ?? "",
          plannedEnd: phase.plannedEnd ?? "",
          actualStart: phase.actualStart ?? "",
          actualEnd: phase.actualEnd ?? "",
          skipped: phase.skipped,
        }))
      : phaseTemplate.map(emptyPhase),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // В выпадающих списках — только активные сущности плюс уже выбранная (чтобы можно было отвязать).
  const goalOptions = goals.filter(
    (goal) =>
      (goal.status !== "done" && goal.status !== "cancelled") || goal.id === goalId,
  );
  const releaseOptions = releases.filter(
    (release) =>
      (release.status !== "released" && release.status !== "cancelled") ||
      release.id === releaseId,
  );
  const sprintOptions = sprints.filter(
    (sprint) => sprint.closedAt === null || sprint.id === sprintId,
  );

  function updatePhase(index: number, patch: Partial<PhaseDraft>) {
    setPhases((current) =>
      current.map((phase, i) => (i === index ? { ...phase, ...patch } : phase)),
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const phaseInputs: StoryPhaseInput[] = phases.map((phase) => ({
        ...(phase.id ? { id: phase.id } : {}),
        title: phase.title.trim(),
        ownerId: phase.ownerId || null,
        plannedStart: phase.plannedStart || null,
        plannedEnd: phase.plannedEnd || null,
        actualStart: phase.skipped ? null : phase.actualStart || null,
        actualEnd: phase.skipped ? null : phase.actualEnd || null,
        skipped: phase.skipped,
      }));

      const payload: StoryInput = {
        title: title.trim(),
        description: description.trim() || null,
        goalId: goalId || null,
        releaseId: releaseId || null,
        sprintId: sprintId || null,
        phases: phaseInputs,
      };

      if (!story) {
        payload.sourceTaskId = sourceTask?.id ?? null;
        await api.createStory(payload);
      } else {
        await api.updateStory(story.id, payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={story ? "Редактировать Story" : "Новая Story"}
      onClose={onClose}
    >
      <form className="form" onSubmit={handleSubmit}>
        {sourceTask && !story && (
          <p className="muted">
            Создаём из задачи: <strong>{sourceTask.title}</strong>. Задача останется
            в личном списке PO с пометкой «→ Story создана».
          </p>
        )}

        <label className="field">
          <span>Название *</span>
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            autoFocus
            placeholder="Что уходит команде?"
          />
        </label>

        <label className="field">
          <span>Описание</span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            placeholder="Суть Story, критерии готовности…"
          />
        </label>

        <div className="form-row">
          <label className="field">
            <span>Цель / Epic</span>
            <select value={goalId} onChange={(event) => setGoalId(event.target.value)}>
              <option value="">— без цели —</option>
              {goalOptions.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Релиз</span>
            <select
              value={releaseId}
              onChange={(event) => setReleaseId(event.target.value)}
            >
              <option value="">— без релиза (бэклог) —</option>
              {releaseOptions.map((release) => (
                <option key={release.id} value={release.id}>
                  {release.name} ({RELEASE_STATUS_LABELS[release.status]})
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="field">
          <span>Спринт</span>
          <select value={sprintId} onChange={(event) => setSprintId(event.target.value)}>
            <option value="">— без спринта —</option>
            {sprintOptions.map((sprint) => (
              <option key={sprint.id} value={sprint.id}>
                {sprint.name}
              </option>
            ))}
          </select>
        </label>

        <div className="story-phases-edit">
          <span className="story-phases-edit-title">Фазы Story</span>
          {phases.map((phase, index) => (
            <fieldset key={phase.id ?? index} className="story-phase-edit">
              <legend>
                Фаза {index + 1}
                {!story ? " · шаблон из настроек" : ""}
              </legend>

              <label className="field">
                <span>Название фазы</span>
                <input
                  value={phase.title}
                  onChange={(event) =>
                    updatePhase(index, { title: event.target.value })
                  }
                  required
                />
              </label>

              <label className="field">
                <span>Владелец</span>
                <select
                  value={phase.ownerId}
                  onChange={(event) =>
                    updatePhase(index, { ownerId: event.target.value })
                  }
                >
                  <option value="">— не назначен —</option>
                  {team.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                      {member.role ? ` — ${member.role}` : ""}
                    </option>
                  ))}
                </select>
              </label>

              <label className="checkbox-row story-phase-skip">
                <input
                  type="checkbox"
                  checked={phase.skipped}
                  onChange={(event) =>
                    updatePhase(
                      index,
                      event.target.checked
                        ? { skipped: true, actualStart: "", actualEnd: "" }
                        : { skipped: false },
                    )
                  }
                />
                <span>
                  Пропустить фазу (не нужна в этой Story — например, аналитика для
                  тех. задачи)
                </span>
              </label>

              <div className="story-phase-dates">
                <label className="field">
                  <span>План: начало</span>
                  <input
                    type="date"
                    value={phase.plannedStart}
                    onChange={(event) =>
                      updatePhase(index, { plannedStart: event.target.value })
                    }
                  />
                </label>
                <label className="field">
                  <span>План: конец</span>
                  <input
                    type="date"
                    value={phase.plannedEnd}
                    onChange={(event) =>
                      updatePhase(index, { plannedEnd: event.target.value })
                    }
                  />
                </label>
                <label className="field">
                  <span>Факт: начало</span>
                  <input
                    type="date"
                    value={phase.actualStart}
                    disabled={phase.skipped}
                    onChange={(event) =>
                      updatePhase(index, { actualStart: event.target.value })
                    }
                  />
                </label>
                <label className="field">
                  <span>Факт: конец</span>
                  <input
                    type="date"
                    value={phase.actualEnd}
                    disabled={phase.skipped}
                    onChange={(event) =>
                      updatePhase(index, { actualEnd: event.target.value })
                    }
                  />
                </label>
              </div>
            </fieldset>
          ))}
        </div>

        {error && <p className="status status-error">{error}</p>}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn" disabled={saving}>
            {saving ? "Сохраняю…" : story ? "Сохранить" : "Создать"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
