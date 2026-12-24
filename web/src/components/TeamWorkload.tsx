import { useMemo, useState } from "react";
import {
  areAllStoryPhasesDone,
  isStoryPhasePassed,
  shiftDateKey,
  type Release,
  type Story,
  type StoryPhase,
  type TeamMember,
} from "@shared";
import { api } from "../api";
import { formatDate, todayStr } from "../utils/date";

/** Горизонт «сейчас и скоро»: сегодня + ближайшие 14 дней. */
const HORIZON_DAYS = 14;

const STATUS_LABELS: Record<WorkloadStatus, string> = {
  overdue: "Просрочено",
  now: "Сейчас",
  soon: "Скоро",
  later: "Позже",
  undated: "Без дат",
};

const STATUS_BADGES: Record<WorkloadStatus, string> = {
  overdue: "badge-error",
  now: "badge-info",
  soon: "badge-warn",
  later: "badge-muted",
  undated: "badge-muted",
};

const STATUS_ORDER: Record<WorkloadStatus, number> = {
  overdue: 0,
  now: 1,
  soon: 2,
  undated: 3,
  later: 4,
};

type WorkloadStatus = "overdue" | "now" | "soon" | "later" | "undated";

interface PhaseSpan {
  start: string;
  end: string;
}

interface WorkloadEntry {
  key: string;
  story: Story;
  phase: StoryPhase;
  span: PhaseSpan | null;
  status: WorkloadStatus;
  overlap: boolean;
}

interface WorkloadGroup {
  key: string;
  name: string;
  role: string | null;
  unowned: boolean;
  items: WorkloadEntry[];
  overloadDays: number;
}

// Даты — строки YYYY-MM-DD; для разницы дней считаем в UTC, чтобы не зависеть от пояса.
function dayNumber(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.floor(
    Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1) / 86_400_000,
  );
}

/** Интервал фазы на шкале: факт старта важнее плана, конец — плановый (или один день). */
function phaseSpan(phase: StoryPhase): PhaseSpan | null {
  const start = phase.actualStart ?? phase.plannedStart ?? phase.plannedEnd;
  if (!start) return null;
  const end =
    phase.plannedEnd && dayNumber(phase.plannedEnd) >= dayNumber(start)
      ? phase.plannedEnd
      : start;
  return { start, end };
}

function classifyPhase(
  phase: StoryPhase,
  span: PhaseSpan | null,
  today: string,
  horizonEnd: string,
): WorkloadStatus {
  if (phase.plannedEnd && phase.plannedEnd < today) return "overdue";
  if (!span) return "undated";
  if (span.start <= today && span.end >= today) return "now";
  if (phase.actualStart && phase.actualStart <= today) return "now";
  if (span.start > today) {
    return span.start <= horizonEnd ? "soon" : "later";
  }
  // План уже начался, но конец не задан или остался в прошлом — работа считается текущей.
  return "now";
}

function datesLabel(phase: StoryPhase): string {
  const planFrom = phase.plannedStart;
  const planTo = phase.plannedEnd;
  const parts: string[] = [];
  if (planFrom || planTo) {
    if (planFrom && planTo) {
      parts.push(`план ${formatDate(planFrom)} – ${formatDate(planTo)}`);
    } else {
      parts.push(`план ${formatDate((planFrom ?? planTo)!)}`);
    }
  }
  if (phase.actualStart) {
    parts.push(`факт с ${formatDate(phase.actualStart)}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "даты не заданы";
}

interface ReleaseWorkloadProps {
  stories: Story[];
  releases: Release[];
  team: TeamMember[];
  onOpenStory?: (storyId: string) => void;
  onChanged?: () => void | Promise<void>;
}

/**
 * Общая загрузка команды по всем активным релизам: у кого какие фазы сейчас и
 * скоро, где перегруз, и возможность сразу перевесить фазу на другого человека.
 */
export default function TeamWorkload({
  stories,
  releases,
  team,
  onOpenStory,
  onChanged,
}: ReleaseWorkloadProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = todayStr();
  const horizonEnd = shiftDateKey(today, HORIZON_DAYS - 1);

  const groups = useMemo<WorkloadGroup[]>(() => {
    const activeReleaseIds = new Set(
      releases
        .filter(
          (release) =>
            release.status !== "released" && release.status !== "cancelled",
        )
        .map((release) => release.id),
    );
    const activeStories = stories.filter(
      (story) =>
        !areAllStoryPhasesDone(story) &&
        (story.releaseId === null || activeReleaseIds.has(story.releaseId)),
    );

    const byOwner = new Map<string, WorkloadEntry[]>();
    for (const story of activeStories) {
      const ordered = [...story.phases].sort((a, b) => a.order - b.order);
      for (const phase of ordered) {
        if (isStoryPhasePassed(phase)) continue;
        const span = phaseSpan(phase);
        const ownerKey = phase.ownerId ?? "unowned";
        const entries = byOwner.get(ownerKey) ?? [];
        entries.push({
          key: `${story.id}:${phase.id}`,
          story,
          phase,
          span,
          status: classifyPhase(phase, span, today, horizonEnd),
          overlap: false,
        });
        byOwner.set(ownerKey, entries);
      }
    }

    function buildGroup(
      key: string,
      name: string,
      role: string | null,
      unowned: boolean,
    ): WorkloadGroup {
      const items = byOwner.get(key) ?? [];
      const overloadKeys = new Set<string>();
      let overloadDays = 0;
      for (
        let day = dayNumber(today);
        day <= dayNumber(horizonEnd);
        day += 1
      ) {
        const covering = items.filter((entry) => {
          if (!entry.span) return false;
          return (
            dayNumber(entry.span.start) <= day && dayNumber(entry.span.end) >= day
          );
        });
        if (covering.length >= 2) {
          overloadDays += 1;
          for (const entry of covering) overloadKeys.add(entry.key);
        }
      }
      const withOverlap = items.map((entry) => ({
        ...entry,
        overlap: overloadKeys.has(entry.key),
      }));
      withOverlap.sort((a, b) => {
        const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
        if (byStatus !== 0) return byStatus;
        const aStart = a.span?.start ?? "9999-12-31";
        const bStart = b.span?.start ?? "9999-12-31";
        return aStart.localeCompare(bStart);
      });
      return {
        key,
        name,
        role,
        unowned,
        items: withOverlap,
        overloadDays,
      };
    }

    const result = team.map((member) =>
      buildGroup(member.id, member.name, member.role, false),
    );
    if ((byOwner.get("unowned") ?? []).length > 0) {
      result.unshift(buildGroup("unowned", "Без владельца", null, true));
    }
    return result;
  }, [stories, releases, team, today, horizonEnd]);

  const overloadedCount = groups.filter((group) => group.overloadDays > 0).length;
  const activeItemsCount = groups.reduce(
    (sum, group) => sum + group.items.filter((item) => item.status === "now" || item.status === "overdue").length,
    0,
  );

  async function reassign(entry: WorkloadEntry, ownerId: string) {
    setBusyKey(entry.key);
    setError(null);
    try {
      await api.updateStory(entry.story.id, {
        phases: [{ id: entry.phase.id, ownerId: ownerId || null }],
      });
      await onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyKey(null);
    }
  }

  function renderItems(items: WorkloadEntry[]) {
    return (
      <ul className="workload-items">
        {items.map((entry) => (
          <li
            key={entry.key}
            className={`workload-item workload-item-${entry.status}${
              entry.overlap ? " workload-item-overlap" : ""
            }`}
          >
            <div className="workload-item-main">
              <div className="workload-item-head">
                <span className={`badge ${STATUS_BADGES[entry.status]}`}>
                  {STATUS_LABELS[entry.status]}
                </span>
                <button
                  type="button"
                  className="workload-story-link"
                  title="Открыть Story"
                  onClick={() => onOpenStory?.(entry.story.id)}
                >
                  {entry.story.title}
                </button>
                {entry.overlap && (
                  <span
                    className="badge badge-error"
                    title={`Пересекается с другой фазой этого человека (загрузка на ${HORIZON_DAYS} дн.)`}
                  >
                    ⚠ пересечение
                  </span>
                )}
              </div>
              <div className="workload-item-meta">
                {entry.phase.title} · {datesLabel(entry.phase)}
                {entry.story.release && (
                  <span className="workload-release">
                    {" "}
                    · {entry.story.release.name}
                  </span>
                )}
              </div>
            </div>
            <select
              className="workload-owner-select"
              aria-label={`Владелец фазы «${entry.phase.title}» Story «${entry.story.title}»`}
              title="Перевесить фазу на другого"
              value={entry.phase.ownerId ?? ""}
              disabled={busyKey === entry.key}
              onChange={(event) => void reassign(entry, event.target.value)}
            >
              <option value="">— не назначен —</option>
              {team.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="card workload-panel">
      <div className="workload-head">
        <div>
          <h3 className="release-section-title workload-title">
            Загрузка команды
          </h3>
          <p className="muted workload-sub">
            По всем активным релизам и Story без релиза · ближайшие {HORIZON_DAYS} дн.
            {activeItemsCount > 0 && ` · сейчас в работе фаз: ${activeItemsCount}`}
            {overloadedCount > 0 && ` · перегруз у ${overloadedCount}`}
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? "Развернуть" : "Свернуть"}
        </button>
      </div>

      {error && <p className="status status-error">{error}</p>}

      {!collapsed && (
        <>
          {team.length === 0 && (
            <p className="muted">
              Справочник команды пуст — добавь людей в «Настройки» → «Команда».
            </p>
          )}
          {groups.length === 0 ? (
            <p className="muted">Активных фаз нет — все Story завершены или закрыты.</p>
          ) : (
            <div className="workload-grid">
              {groups.map((group) => {
                const primary = group.items.filter(
                  (item) => item.status !== "later",
                );
                const later = group.items.filter(
                  (item) => item.status === "later",
                );
                return (
                  <div
                    key={group.key}
                    className={`workload-person${
                      group.overloadDays > 0 ? " workload-person-overloaded" : ""
                    }${group.unowned ? " workload-person-unowned" : ""}`}
                  >
                    <div className="workload-person-head">
                      <div className="workload-person-name">
                        <strong>{group.name}</strong>
                        {group.role && (
                          <span className="muted"> · {group.role}</span>
                        )}
                      </div>
                      <div className="workload-person-badges">
                        {group.overloadDays > 0 && (
                          <span
                            className="badge badge-error"
                            title={`${HORIZON_DAYS} дн. с двумя и более фазами одновременно`}
                          >
                            Перегруз {group.overloadDays} дн.
                          </span>
                        )}
                        {group.items.length === 0 ? (
                          <span className="badge badge-ok">Свободен</span>
                        ) : (
                          <span className="badge badge-muted">
                            фаз: {group.items.length}
                          </span>
                        )}
                      </div>
                    </div>

                    {group.items.length === 0 ? (
                      <p className="muted workload-empty">
                        {group.unowned
                          ? "Нет фаз без владельца."
                          : "Активных фаз нет — можно передать задачу."}
                      </p>
                    ) : (
                      <>
                        {primary.length > 0 ? (
                          renderItems(primary)
                        ) : (
                          <p className="muted workload-empty">
                            Сейчас и в ближайшие {HORIZON_DAYS} дн. фаз нет.
                          </p>
                        )}
                        {later.length > 0 && (
                          <details className="workload-later">
                            <summary>
                              Позже ({later.length}) —{" "}
                              {formatDate(later[0]?.span?.start ?? today)}
                            </summary>
                            {renderItems(later)}
                          </details>
                        )}
                      </>
                    )}

                    {group.unowned && (
                      <p className="muted workload-hint">
                        Выбери владельца в списке справа от фазы — фаза сразу
                        перейдёт к нему.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
