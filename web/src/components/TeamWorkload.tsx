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

const MONTH_NAMES = [
  "янв",
  "фев",
  "мар",
  "апр",
  "май",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
];

type WorkloadStatus = "overdue" | "now" | "soon" | "later" | "undated";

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

interface PhaseSpan {
  start: string;
  end: string;
}

interface IdleSegment {
  start: string;
  end: string;
  days: number;
}

interface WorkloadEntry {
  key: string;
  story: Story;
  phase: StoryPhase;
  span: PhaseSpan | null;
  status: WorkloadStatus;
  overlap: boolean;
  lane: number;
  colorIndex: number;
  releaseName: string | null;
  releasePlannedDate: string | null;
  lateReleaseDays: number;
  ownerName: string | null;
}

interface WorkloadGroup {
  key: string;
  name: string;
  role: string | null;
  unowned: boolean;
  entries: WorkloadEntry[];
  overloadDays: number;
  idleDays: number;
  idleSegments: IdleSegment[];
  rowHeight: number;
  sub: string;
  sideClass: string;
}

// Даты — строки YYYY-MM-DD; для арифметики переводим в номер дня (UTC),
// чтобы не зависеть от часового пояса браузера.
function dayNumber(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.floor(
    Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1) / 86_400_000,
  );
}

function keyFromDay(day: number): string {
  const date = new Date(day * 86_400_000);
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dayOfMonth = String(date.getUTCDate()).padStart(2, "0");
  return `${date.getUTCFullYear()}-${month}-${dayOfMonth}`;
}

function diffDays(a: string, b: string): number {
  return dayNumber(a) - dayNumber(b);
}

/** Подходит ли роль сотрудника к фазе Story (для подсказки «кому перевесить»). */
function roleMatchesPhaseRole(role: string | null, phaseTitle: string): boolean {
  if (!role) return false;
  const r = role.toLowerCase();
  const p = phaseTitle.toLowerCase();
  if (p.includes("аналит")) return r.includes("аналит");
  if (p.includes("разраб")) {
    return (
      r.includes("разраб") || r.includes("программ") || r.includes("dev")
    );
  }
  if (p.includes("тест")) return r.includes("тест") || r.includes("qa");
  if (p.includes("дизайн")) return r.includes("дизайн");
  // Незнакомая фаза — роль не ограничиваем.
  return true;
}

/** Интервал фазы на шкале: факт старта важнее плана, конец — плановый. */
function phaseSpan(phase: StoryPhase): PhaseSpan | null {
  const start = phase.actualStart ?? phase.plannedStart ?? phase.plannedEnd;
  if (!start) return null;
  const rawEnd = phase.plannedEnd ?? phase.plannedStart ?? phase.actualEnd;
  const end =
    rawEnd && dayNumber(rawEnd) >= dayNumber(start) ? rawEnd : start;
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
  return "now";
}

function datesLabel(phase: StoryPhase): string {
  const parts: string[] = [];
  const planFrom = phase.plannedStart ? formatDate(phase.plannedStart) : null;
  const planTo = phase.plannedEnd ? formatDate(phase.plannedEnd) : null;
  if (planFrom && planTo) {
    parts.push(`план ${planFrom} – ${planTo}`);
  } else if (planFrom ?? planTo) {
    parts.push(`план ${planFrom ?? planTo}`);
  }
  if (phase.actualStart) {
    parts.push(`факт с ${formatDate(phase.actualStart)}`);
  }
  return parts.length > 0 ? parts.join(" · ") : "даты не заданы";
}

function formatRange(
  start: string | null | undefined,
  end?: string | null,
): string {
  const from = start ? formatDate(start) : null;
  const to = end ? formatDate(end) : null;
  if (from && to) return `${from} – ${to}`;
  return from ?? to ?? "—";
}

function deviationText(phase: StoryPhase, today: string): string {
  if (phase.actualEnd && phase.plannedEnd) {
    const diff = diffDays(phase.actualEnd, phase.plannedEnd);
    if (diff === 0) return "точно в срок";
    return diff > 0 ? `+${diff} дн. к плану` : `${diff} дн. раньше плана`;
  }
  if (!phase.actualEnd && phase.plannedEnd) {
    const diff = diffDays(today, phase.plannedEnd);
    if (diff > 0) return `просрочка ${diff} дн.`;
    if (diff === 0) return "план заканчивается сегодня";
    return `до планового конца ${Math.abs(diff)} дн.`;
  }
  return "отклонение не посчитать (нет дат)";
}

/** Раскладывает пересекающиеся полосы по дорожкам внутри строки. */
function assignLanes(entries: WorkloadEntry[]): Map<string, number> {
  const sorted = entries
    .filter((entry): entry is WorkloadEntry & { span: PhaseSpan } =>
      Boolean(entry.span),
    )
    .sort((a, b) => {
      const diff = dayNumber(a.span.start) - dayNumber(b.span.start);
      if (diff !== 0) return diff;
      return dayNumber(a.span.end) - dayNumber(b.span.end);
    });
  const laneEnds: number[] = [];
  const lanes = new Map<string, number>();
  for (const entry of sorted) {
    const start = dayNumber(entry.span.start);
    const end = dayNumber(entry.span.end);
    let lane = laneEnds.findIndex((laneEnd) => start > laneEnd);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    lanes.set(entry.key, lane);
  }
  return lanes;
}

/** Простой в горизонте: дни без фаз; отрезки от 3 дней рисуются на диаграмме. */
function computeIdle(
  entries: WorkloadEntry[],
  horizonStart: number,
  horizonEnd: number,
): { segments: IdleSegment[]; idleDays: number } {
  const covered = new Set<number>();
  for (const entry of entries) {
    if (!entry.span) continue;
    const start = Math.max(horizonStart, dayNumber(entry.span.start));
    const end = Math.min(horizonEnd, dayNumber(entry.span.end));
    for (let day = start; day <= end; day += 1) covered.add(day);
  }
  const segments: IdleSegment[] = [];
  let idleDays = 0;
  let gapStart: number | null = null;
  for (let day = horizonStart; day <= horizonEnd + 1; day += 1) {
    const idle = day <= horizonEnd && !covered.has(day);
    if (idle) {
      if (gapStart === null) gapStart = day;
      idleDays += 1;
    } else if (gapStart !== null) {
      const days = day - gapStart;
      if (days >= 3) {
        segments.push({
          start: keyFromDay(gapStart),
          end: keyFromDay(day - 1),
          days,
        });
      }
      gapStart = null;
    }
  }
  return { segments, idleDays };
}

interface TeamWorkloadProps {
  stories: Story[];
  releases: Release[];
  team: TeamMember[];
  onOpenStory?: (storyId: string) => void;
  onChanged?: () => void | Promise<void>;
}

/**
 * Общая загрузка команды по всем активным релизам в виде диаграммы Ганта:
 * строки — люди, полосы — незавершённые фазы Story. Клик по полосе выбирает
 * фазу, в панели под диаграммой её можно перевесить на другого человека.
 */
export default function TeamWorkload({
  stories,
  releases,
  team,
  onOpenStory,
  onChanged,
}: TeamWorkloadProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const today = todayStr();
  const horizonEnd = shiftDateKey(today, HORIZON_DAYS - 1);

  const activeReleases = useMemo(
    () =>
      releases.filter(
        (release) =>
          release.status !== "released" && release.status !== "cancelled",
      ),
    [releases],
  );

  const groups = useMemo<WorkloadGroup[]>(() => {
    const activeReleaseIds = new Set(
      activeReleases.map((release) => release.id),
    );
    const activeReleaseById = new Map(
      activeReleases.map((release) => [release.id, release]),
    );
    const activeStories = stories.filter(
      (story) =>
        !areAllStoryPhasesDone(story) &&
        (story.releaseId === null || activeReleaseIds.has(story.releaseId)),
    );

    const byOwner = new Map<string, WorkloadEntry[]>();
    for (const story of activeStories) {
      const ordered = [...story.phases].sort((a, b) => a.order - b.order);
      const release = story.releaseId
        ? (activeReleaseById.get(story.releaseId) ?? null)
        : null;
      const releaseName =
        release?.name ?? story.release?.name ?? null;
      for (const phase of ordered) {
        if (isStoryPhasePassed(phase)) continue;
        const span = phaseSpan(phase);
        const ownerKey = phase.ownerId ?? "unowned";
        const phaseIndex = story.phases.findIndex(
          (item) => item.id === phase.id,
        );
        const lateReleaseDays =
          release && span
            ? Math.max(0, diffDays(span.end, release.plannedDate))
            : 0;
        const entries = byOwner.get(ownerKey) ?? [];
        entries.push({
          key: `${story.id}:${phase.id}`,
          story,
          phase,
          span,
          status: classifyPhase(phase, span, today, horizonEnd),
          overlap: false,
          lane: 0,
          colorIndex: (phaseIndex >= 0 ? phaseIndex : 0) % 6,
          releaseName,
          releasePlannedDate: release?.plannedDate ?? null,
          lateReleaseDays,
          ownerName: phase.owner?.name ?? null,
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
      const rawEntries = byOwner.get(key) ?? [];
      const overloadKeys = new Set<string>();
      let overloadDays = 0;
      for (
        let day = dayNumber(today);
        day <= dayNumber(horizonEnd);
        day += 1
      ) {
        const covering = rawEntries.filter((entry) => {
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
      const entries = rawEntries.map((entry) => ({
        ...entry,
        overlap: overloadKeys.has(entry.key),
      }));
      const lanes = assignLanes(entries);
      for (const entry of entries) {
        entry.lane = lanes.get(entry.key) ?? 0;
      }
      const { segments, idleDays } = computeIdle(
        entries,
        dayNumber(today),
        dayNumber(horizonEnd),
      );
      const laneCount = entries.reduce(
        (max, entry) => Math.max(max, entry.lane + 1),
        0,
      );
      const rowHeight = Math.max(46, 8 + laneCount * 24 + 8);

      const parts: string[] = [];
      if (entries.length === 0) {
        parts.push("свободен");
      } else {
        if (overloadDays > 0) parts.push(`перегруз ${overloadDays} дн.`);
        if (idleDays >= 3) parts.push(`простой ${idleDays} дн.`);
        if (parts.length === 0) parts.push(`фаз: ${entries.length}`);
      }
      if (unowned) parts.push("назначьте владельца");
      const sideClass =
        overloadDays > 0
          ? "gantt-person-overloaded"
          : unowned
            ? "gantt-side-warning"
            : entries.length === 0
              ? "gantt-person-free"
              : idleDays >= 3
                ? "gantt-person-idle"
                : "";

      return {
        key,
        name,
        role,
        unowned,
        entries,
        overloadDays,
        idleDays,
        idleSegments: segments,
        rowHeight,
        sub: role ? `${role} · ${parts.join(" · ")}` : parts.join(" · "),
        sideClass,
      };
    }

    const result = team.map((member) =>
      buildGroup(member.id, member.name, member.role, false),
    );
    if ((byOwner.get("unowned") ?? []).length > 0) {
      result.unshift(buildGroup("unowned", "Без владельца", null, true));
    }
    return result;
  }, [stories, activeReleases, team, today, horizonEnd]);

  // Диапазон шкалы: сегодня + все активные фазы, вехи и даты релизов + отступ.
  const spanKeys: string[] = [today];
  const allEntries = groups.flatMap((group) => group.entries);
  for (const entry of allEntries) {
    if (!entry.span) continue;
    spanKeys.push(entry.span.start, entry.span.end);
  }
  for (const release of activeReleases) {
    spanKeys.push(release.plannedDate);
    for (const milestone of release.milestones) {
      if (milestone.plannedDate) spanKeys.push(milestone.plannedDate);
    }
  }
  const minDay = Math.min(...spanKeys.map(dayNumber));
  const maxDay = Math.max(...spanKeys.map(dayNumber));
  const startDay = minDay - 2;
  const endDay = Math.max(maxDay + 2, startDay + 13);
  const totalDays = endDay - startDay + 1;
  const dayWidth =
    totalDays <= 45 ? 26 : totalDays <= 120 ? 18 : totalDays <= 240 ? 12 : 8;
  const chartWidth = totalDays * dayWidth;
  const labelStep =
    totalDays <= 45 ? 1 : totalDays <= 120 ? 7 : totalDays <= 240 ? 14 : 30;

  const monthGroups: { label: string; start: number; days: number }[] = [];
  for (let i = 0; i < totalDays; i += 1) {
    const key = keyFromDay(startDay + i);
    const [year, month] = key.split("-").map(Number);
    const label = `${MONTH_NAMES[(month ?? 1) - 1] ?? ""} ${String(year ?? "").slice(2)}`;
    const last = monthGroups[monthGroups.length - 1];
    if (last && last.label === label) last.days += 1;
    else monthGroups.push({ label, start: i, days: 1 });
  }

  function xForDate(dateKey: string): number {
    return (dayNumber(dateKey) - startDay) * dayWidth;
  }

  const selectedEntry =
    allEntries.find((entry) => entry.key === selectedKey) ?? null;
  const undatedEntries = allEntries.filter((entry) => !entry.span);
  const overloadedCount = groups.filter(
    (group) => group.overloadDays > 0,
  ).length;

  function loadOfMember(memberId: string) {
    const memberGroup = groups.find((group) => group.key === memberId);
    const count = memberGroup?.entries.length ?? 0;
    const overloaded = Boolean(memberGroup && memberGroup.overloadDays > 0);
    return {
      count,
      overloaded,
      label:
        count === 0
          ? "свободен"
          : `фаз: ${count}${overloaded ? " ⚠" : ""}`,
    };
  }

  const sortedTeam = [...team].sort((a, b) => {
    const la = loadOfMember(a.id);
    const lb = loadOfMember(b.id);
    if (la.count !== lb.count) return la.count - lb.count;
    return Number(la.overloaded) - Number(lb.overloaded);
  });
  const selectedPhaseTitle = selectedEntry?.phase.title ?? "";
  const compatibleMembers = sortedTeam.filter((member) =>
    roleMatchesPhaseRole(member.role, selectedPhaseTitle),
  );
  const otherMembers = sortedTeam.filter(
    (member) => !roleMatchesPhaseRole(member.role, selectedPhaseTitle),
  );
  const freeCompatible = compatibleMembers.filter(
    (member) => loadOfMember(member.id).count === 0,
  );
  const suggestion =
    freeCompatible.length > 0
      ? `Свободны по роли: ${freeCompatible
          .map((member) => member.name)
          .join(", ")}`
      : compatibleMembers.length > 0
        ? `Подходят по роли: ${compatibleMembers
            .map((member) => `${member.name} (${loadOfMember(member.id).label})`)
            .join(", ")}`
        : "В команде нет сотрудника с подходящей ролью — можно выбрать любого";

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

  return (
    <section className="card workload-panel">
      <div className="workload-head">
        <div>
          <h3 className="release-section-title workload-title">
            Загрузка команды
          </h3>
          <p className="muted workload-sub">
            Все активные релизы и Story без релиза · перегруз и простой считаются
            на {HORIZON_DAYS} дн. вперёд · клик по полосе — выбрать фазу и
            перевесить на другого
          </p>
        </div>
        <div className="workload-person-badges">
          <span className="badge badge-muted">
            активных фаз: {allEntries.length}
          </span>
          {overloadedCount > 0 && (
            <span className="badge badge-error">
              перегруз у {overloadedCount}
            </span>
          )}
        </div>
      </div>

      {error && <p className="status status-error">{error}</p>}

      {allEntries.length === 0 ? (
        <p className="muted">
          Активных фаз нет — все Story завершены или привязаны только к закрытым
          релизам.
        </p>
      ) : (
        <>
          {team.length === 0 && (
            <p className="muted">
              Справочник команды пуст — добавь людей в «Настройки» → «Команда».
            </p>
          )}

          <div className="gantt workload-gantt">
            <div className="gantt-side">
              <div className="gantt-side-head">Человек</div>
              {groups.map((group) => (
                <div
                  key={group.key}
                  className={`gantt-side-row${
                    group.sideClass ? ` ${group.sideClass}` : ""
                  }`}
                  style={{ height: group.rowHeight }}
                >
                  <span className="gantt-side-name" title={group.name}>
                    {group.name}
                  </span>
                  <span className="gantt-side-sub" title={group.sub}>
                    {group.sub}
                  </span>
                </div>
              ))}
            </div>

            <div className="gantt-scroll">
              <div className="gantt-canvas" style={{ width: chartWidth }}>
                <div className="gantt-header">
                  <div className="gantt-header-months">
                    {monthGroups.map((group) => (
                      <div
                        key={`${group.label}-${group.start}`}
                        className="gantt-month"
                        style={{
                          left: group.start * dayWidth,
                          width: group.days * dayWidth,
                        }}
                      >
                        {group.label}
                      </div>
                    ))}
                  </div>
                  <div className="gantt-header-days">
                    {Array.from({ length: totalDays }, (_, index) => {
                      if (index % labelStep !== 0) return null;
                      const key = keyFromDay(startDay + index);
                      const [, month, day] = key.split("-");
                      return (
                        <span
                          key={key}
                          className="gantt-day-label"
                          style={{
                            left: index * dayWidth,
                            width: dayWidth * labelStep,
                          }}
                        >
                          {labelStep === 1 ? Number(day) : `${day}.${month}`}
                        </span>
                      );
                    })}
                  </div>
                </div>

                <div
                  className="gantt-rows"
                  style={{
                    backgroundImage: `linear-gradient(to right, var(--border) 1px, transparent 1px)`,
                    backgroundSize: `${dayWidth}px 100%`,
                    backgroundPosition: `${dayWidth / 2}px 0`,
                  }}
                >
                  {groups.map((group) => (
                    <div
                      key={group.key}
                      className="gantt-row"
                      style={{ height: group.rowHeight }}
                    >
                      {group.entries.length === 0 &&
                        group.idleSegments.length === 0 && (
                          <span className="muted gantt-no-dates">
                            нет активных фаз
                          </span>
                        )}

                      {group.idleSegments.map((segment) => (
                        <div
                          key={`${segment.start}-${segment.end}`}
                          className="gantt-idle"
                          style={{
                            left: xForDate(segment.start),
                            width:
                              (dayNumber(segment.end) -
                                dayNumber(segment.start) +
                                1) *
                                dayWidth -
                              2,
                            top: 6,
                            height: group.rowHeight - 12,
                          }}
                          title={
                            group.entries.length === 0
                              ? `Свободен: ${formatRange(segment.start, segment.end)} (${segment.days} дн.)`
                              : `Простой: ${formatRange(segment.start, segment.end)} (${segment.days} дн.)`
                          }
                        />
                      ))}

                      {group.entries.map((entry) => {
                        if (!entry.span) return null;
                        const overdue = entry.status === "overdue";
                        const lateRelease = entry.lateReleaseDays > 0;
                        const flag = overdue || entry.overlap || lateRelease;
                        const left = xForDate(entry.span.start);
                        const width = Math.max(
                          dayWidth,
                          (dayNumber(entry.span.end) -
                            dayNumber(entry.span.start) +
                            1) *
                            dayWidth -
                            2,
                        );
                        const owner = entry.phase.owner?.name ?? "не назначен";
                        const title = [
                          `${entry.story.title} · ${entry.phase.title}`,
                          `Релиз: ${entry.releaseName ?? "без релиза"}`,
                          `Владелец: ${owner}`,
                          `План: ${formatRange(entry.phase.plannedStart, entry.phase.plannedEnd)}`,
                          `Факт: ${formatRange(entry.phase.actualStart, entry.phase.actualEnd)}`,
                          `Отклонение: ${deviationText(entry.phase, today)}`,
                          overdue
                            ? `⚠ Просрочена (план до ${formatRange(entry.phase.plannedEnd)})`
                            : "",
                          entry.overlap
                            ? "⚠ Перегруз: пересекается с другой фазой этого человека"
                            : "",
                          lateRelease && entry.span
                            ? `⚠ Не успевает к релизу: план фазы до ${formatDate(entry.span.end)}, релиз ${formatDate(entry.releasePlannedDate!)} (+${entry.lateReleaseDays} дн.)`
                            : "",
                          selectedKey === entry.key
                            ? "Выбрана — владельца можно сменить под диаграммой"
                            : "Клик — выбрать фазу и перевесить",
                        ]
                          .filter(Boolean)
                          .join("\n");

                        return (
                          <button
                            key={entry.key}
                            type="button"
                            className={[
                              "gantt-bar",
                              `gantt-phase-${entry.colorIndex}`,
                              entry.status === "now" ? "gantt-bar-current" : "",
                              flag ? "gantt-bar-overdue" : "",
                              entry.overlap ? "gantt-bar-overlap" : "",
                              selectedKey === entry.key
                                ? "gantt-bar-selected"
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            style={{
                              left,
                              width,
                              top: 8 + entry.lane * 24,
                            }}
                            title={title}
                            onClick={() => setSelectedKey(entry.key)}
                          >
                            <span className="gantt-bar-label">
                              {entry.story.title} · {entry.phase.title}
                            </span>
                            {flag && (
                              <span className="gantt-bar-flag">⚠</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>

                {/* Вехи и даты активных релизов на шкале загрузки. */}
                {activeReleases.flatMap((release) =>
                  release.milestones
                    .filter(
                      (
                        milestone,
                      ): milestone is typeof milestone & {
                        plannedDate: string;
                      } => !milestone.done && milestone.plannedDate !== null,
                    )
                    .map((milestone) => (
                      <div
                        key={`${release.id}-${milestone.id}`}
                        className={`gantt-line gantt-line-ms gantt-line-${milestone.key}`}
                        style={{ left: xForDate(milestone.plannedDate) }}
                        title={`${release.name} · ${milestone.title}: ${formatRange(milestone.plannedDate)}`}
                      >
                        <span className="gantt-line-label">
                          {milestone.title}
                        </span>
                      </div>
                    )),
                )}
                {activeReleases.map((release) => (
                  <div
                    key={`release-${release.id}`}
                    className="gantt-line gantt-line-release"
                    style={{ left: xForDate(release.plannedDate) }}
                    title={`${release.name} · плановая дата релиза: ${formatRange(release.plannedDate)}`}
                  >
                    <span className="gantt-line-label">
                      релиз · {release.name}
                    </span>
                  </div>
                ))}
                <div
                  className="gantt-line gantt-line-today"
                  style={{ left: xForDate(today) }}
                  title={`Сегодня: ${formatRange(today)}`}
                >
                  <span className="gantt-line-label">сегодня</span>
                </div>
              </div>
            </div>
          </div>

          {selectedEntry && (
            <div className="workload-selection">
              <div className="workload-selection-info">
                <div className="workload-selection-title">
                  <span
                    className={`badge ${STATUS_BADGES[selectedEntry.status]}`}
                  >
                    {STATUS_LABELS[selectedEntry.status]}
                  </span>
                  <strong>{selectedEntry.story.title}</strong>
                  {" · "}
                  {selectedEntry.phase.title}
                </div>
                <div className="muted workload-selection-meta">
                  {selectedEntry.releaseName
                    ? `Релиз: ${selectedEntry.releaseName}`
                    : "Без релиза"}{" "}
                  · {datesLabel(selectedEntry.phase)}
                  {selectedEntry.overlap && " · ⚠ пересекается с другой фазой"}
                  {selectedEntry.lateReleaseDays > 0 &&
                    selectedEntry.span &&
                    ` · ⚠ не успевает к релизу (+${selectedEntry.lateReleaseDays} дн.)`}
                </div>
                <div className="muted workload-suggest">
                  Подсказка: {suggestion}
                </div>
              </div>
              <div className="workload-selection-actions">
                <label className="field-inline workload-owner-field">
                  <span className="muted">Перевесить:</span>
                  <select
                    className="workload-owner-select"
                    value={selectedEntry.phase.ownerId ?? ""}
                    disabled={busyKey === selectedEntry.key}
                    onChange={(event) =>
                      void reassign(selectedEntry, event.target.value)
                    }
                  >
                    <option value="">— не назначен —</option>
                    {compatibleMembers.length > 0 && (
                      <optgroup label="Подходят по роли">
                        {compatibleMembers.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name} · {loadOfMember(member.id).label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {otherMembers.length > 0 && (
                      <optgroup
                        label={
                          compatibleMembers.length > 0
                            ? "Другие роли"
                            : "Все сотрудники"
                        }
                      >
                        {otherMembers.map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name} · {loadOfMember(member.id).label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => onOpenStory?.(selectedEntry.story.id)}
                >
                  Открыть Story
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Снять выбор"
                  onClick={() => setSelectedKey(null)}
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {undatedEntries.length > 0 && (
            <div className="workload-undated">
              <span className="muted">Без дат ({undatedEntries.length}):</span>
              {undatedEntries.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className={`badge badge-muted workload-undated-chip${
                    selectedKey === entry.key
                      ? " workload-undated-chip-active"
                      : ""
                  }`}
                  title={`${entry.releaseName ?? "Без релиза"} · клик — выбрать фазу`}
                  onClick={() => setSelectedKey(entry.key)}
                >
                  {entry.story.title} · {entry.phase.title} ·{" "}
                  {entry.ownerName ?? "без владельца"}
                </button>
              ))}
            </div>
          )}

          <div className="gantt-legend">
            <span>
              <i className="gantt-legend-bar" /> фаза Story (цвет — фаза)
            </span>
            <span>
              <i className="gantt-legend-line" /> вехи НТ / ПСИ / ИФТ
            </span>
            <span>
              <i className="gantt-legend-release" /> даты релизов
            </span>
            <span>
              <i className="gantt-legend-today" /> сегодня
            </span>
            <span>
              <i className="gantt-legend-overload" /> перегруз (фазы пересекаются)
            </span>
            <span>
              <i className="gantt-legend-idle" /> простой (≥ 3 дн., ближайшие{" "}
              {HORIZON_DAYS} дн.)
            </span>
            <span>
              ⚠ — просрочка, пересечение фаз или выход за дату релиза
            </span>
          </div>
        </>
      )}
    </section>
  );
}
