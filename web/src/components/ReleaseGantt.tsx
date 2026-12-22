import { useState } from "react";
import {
  RELEASE_RISK_DAYS,
  RELEASE_STATUS_LABELS,
  areAllStoryPhasesDone,
  calcMilestoneStatus,
  getCurrentStoryPhase,
  isStoryPhaseOverdue,
  isStoryPhasePassed,
  type Release,
  type ReleaseMilestone,
  type Story,
  type StoryPhase,
} from "@shared";
import Modal from "./Modal";
import { formatDate, todayStr } from "../utils/date";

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

const ATTENTION_LABELS: Record<AttentionSignal["kind"], string> = {
  overdue: "Просрочка",
  stuck: "Зависло",
  blocker: "Блокер",
  milestone: "Риск по вехе",
};

// Даты храним строками YYYY-MM-DD; для арифметики переводим в номер дня (UTC),
// чтобы не зависеть от часового пояса браузера.
function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function dayNumber(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1) / 86_400_000);
}

function keyFromDay(day: number): string {
  const date = new Date(day * 86_400_000);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

function diffDays(a: string, b: string): number {
  return dayNumber(a) - dayNumber(b);
}

function formatRangeForReport(
  start: string | null | undefined,
  end?: string | null,
): string {
  const from = start ? formatDate(start) : null;
  const to = end ? formatDate(end) : null;
  if (from && to) return `${from} – ${to}`;
  return from ?? to ?? "—";
}

interface BarDates {
  start: string;
  end: string;
}

/** Даты полосы фазы: план, а если плана нет — факт. */
function phaseBarDates(phase: StoryPhase): BarDates | null {
  const start =
    phase.plannedStart ?? phase.actualStart ?? phase.plannedEnd ?? phase.actualEnd;
  const end = phase.plannedEnd ?? phase.actualEnd ?? start;
  if (!start || !end) return null;
  return start <= end ? { start, end } : { start: end, end: start };
}

/** Непройденная фаза пересекает ещё не пройденную веху — это риск. */
function crossingMilestone(
  phase: StoryPhase,
  bar: BarDates,
  milestones: ReleaseMilestone[],
): ReleaseMilestone | null {
  if (isStoryPhasePassed(phase)) return null;
  return (
    milestones.find(
      (milestone) =>
        !milestone.done &&
        milestone.plannedDate !== null &&
        bar.start <= milestone.plannedDate &&
        bar.end > milestone.plannedDate,
    ) ?? null
  );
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

interface AttentionSignal {
  kind: "overdue" | "stuck" | "blocker" | "milestone";
  text: string;
  owner: string;
  prompt: string;
}

function buildAttention(
  release: Release,
  stories: Story[],
  today: string,
): AttentionSignal[] {
  const signals: AttentionSignal[] = [];

  for (const story of stories) {
    const current = getCurrentStoryPhase(story);
    for (const phase of story.phases) {
      if (isStoryPhaseOverdue(phase)) {
        const days = diffDays(today, phase.plannedEnd!);
        signals.push({
          kind: "overdue",
          text: `Story «${story.title}», фаза «${phase.title}» просрочена на ${days} дн. (план до ${formatRangeForReport(phase.plannedEnd!)}).`,
          owner: phase.owner ? phase.owner.name : "не назначен",
          prompt: phase.owner
            ? `Поторопить: ${phase.owner.name}`
            : `Назначить владельца фазы «${phase.title}»`,
        });
      }
    }

    if (current && !current.skipped) {
      // Не начата вовремя: плановый старт прошёл ≥ 3 дней назад, а факта старта нет.
      if (!current.actualStart && current.plannedStart) {
        const daysLate = diffDays(today, current.plannedStart);
        if (daysLate >= 3) {
          signals.push({
            kind: "stuck",
            text: `Story «${story.title}»: фаза «${current.title}» не начата ${daysLate} дн. после планового старта.`,
            owner: current.owner ? current.owner.name : "не назначен",
            prompt: current.owner
              ? `Поторопить: ${current.owner.name}`
              : `Назначить владельца фазы «${current.title}»`,
          });
        }
      }
      // В работе ≥ 3 дней, но без планового окончания — непонятно, когда закончится.
      if (current.actualStart && !current.plannedEnd) {
        const daysInWork = diffDays(today, current.actualStart);
        if (daysInWork >= 3) {
          signals.push({
            kind: "stuck",
            text: `Story «${story.title}»: фаза «${current.title}» в работе уже ${daysInWork} дн., но плановый конец не задан.`,
            owner: current.owner ? current.owner.name : "не назначен",
            prompt: current.owner
              ? `Поторопить: ${current.owner.name}`
              : `Назначить владельца фазы «${current.title}»`,
          });
        }
      }
    }
  }

  for (const blocker of release.blockers) {
    if (!blocker.resolved) {
      signals.push({
        kind: "blocker",
        text: `Открытый блокер релиза: «${blocker.text}».`,
        owner: "PO",
        prompt: "Поторопить: снять блокер или перенести сроки",
      });
    }
  }

  const doneStories = stories.filter(areAllStoryPhasesDone).length;
  const incompleteStories = stories.length - doneStories;
  const ownerNames = [
    ...new Set(
      stories
        .filter((story) => !areAllStoryPhasesDone(story))
        .map((story) => getCurrentStoryPhase(story)?.owner?.name)
        .filter((name): name is string => Boolean(name)),
    ),
  ];
  const promptOwners =
    ownerNames.length > 0 ? `Поторопить: ${ownerNames.join(", ")}` : "Поторопить команду";

  for (const milestone of release.milestones) {
    if (milestone.done || !milestone.plannedDate) continue;
    const daysLeft = diffDays(milestone.plannedDate, today);
    if (daysLeft < 0) {
      signals.push({
        kind: "milestone",
        text: `Веха «${milestone.title}» просрочена на ${Math.abs(daysLeft)} дн.`,
        owner: ownerNames.length > 0 ? ownerNames.join(", ") : "не назначен",
        prompt: promptOwners,
      });
    } else if (daysLeft <= RELEASE_RISK_DAYS && incompleteStories > 0) {
      signals.push({
        kind: "milestone",
        text: `Веха «${milestone.title}» через ${daysLeft} дн., не завершено Story: ${incompleteStories} из ${stories.length}.`,
        owner: ownerNames.length > 0 ? ownerNames.join(", ") : "не назначен",
        prompt: promptOwners,
      });
    }
  }

  return signals;
}

function buildReport(
  release: Release,
  stories: Story[],
  signals: AttentionSignal[],
  today: string,
): string {
  const lines: string[] = [];
  const version = release.version ? ` (v${release.version})` : "";
  lines.push(`Отчёт по релизу «${release.name}»${version}`);
  lines.push(
    `Статус: ${RELEASE_STATUS_LABELS[release.status]}, плановая дата: ${formatRangeForReport(release.plannedDate)}`,
  );
  const doneStories = stories.filter(areAllStoryPhasesDone).length;
  lines.push(`Story: завершено ${doneStories} из ${stories.length}`);
  lines.push("");

  lines.push("В графике:");
  const activeStories = stories.filter((story) => !areAllStoryPhasesDone(story));
  if (activeStories.length === 0) {
    lines.push("- активных Story нет");
  } else {
    for (const story of activeStories) {
      const current = getCurrentStoryPhase(story);
      if (!current) {
        lines.push(`- «${story.title}»: все фазы пройдены`);
        continue;
      }
      const owner = current.owner ? current.owner.name : "владелец не назначен";
      const plan = formatRangeForReport(current.plannedStart, current.plannedEnd);
      lines.push(
        `- «${story.title}»: фаза «${current.title}», ${owner}, план: ${plan}`,
      );
    }
  }
  lines.push("");

  lines.push("Под риском / требует внимания:");
  if (signals.length === 0) {
    lines.push("- сигналов нет");
  } else {
    for (const signal of signals) {
      lines.push(
        `- [${ATTENTION_LABELS[signal.kind]}] ${signal.text} ${signal.prompt}.`,
      );
    }
  }
  lines.push("");

  lines.push("Вехи:");
  if (release.milestones.length === 0) {
    lines.push("- вехи не заданы");
  } else {
    for (const milestone of release.milestones) {
      const status = calcMilestoneStatus(milestone);
      if (!milestone.plannedDate) {
        lines.push(`- ${milestone.title}: дата не задана`);
      } else {
        lines.push(
          `- ${milestone.title}: ${formatRangeForReport(milestone.plannedDate)} — ${status.label}`,
        );
      }
    }
  }
  lines.push("");

  lines.push("Кто чем занят:");
  const workload = new Map<string, string[]>();
  for (const story of activeStories) {
    const current = getCurrentStoryPhase(story);
    if (!current) continue;
    const owner = current.owner ? current.owner.name : "Без владельца";
    const items = workload.get(owner) ?? [];
    items.push(`«${story.title}» (${current.title})`);
    workload.set(owner, items);
  }
  if (workload.size === 0) {
    lines.push("- активных фаз нет");
  } else {
    for (const [owner, items] of workload) {
      lines.push(`- ${owner}: ${items.join("; ")}`);
    }
  }
  lines.push("");
  lines.push(`Дата отчёта: ${formatRangeForReport(today)}`);
  return lines.join("\n");
}

interface ReleaseGanttProps {
  release: Release;
  /** Полные Story релиза (с фазами и владельцами). */
  stories: Story[];
  onOpenStory?: (storyId: string) => void;
}

/** Гант по Story на карточке релиза + секция «Требует внимания» и отчёт. */
export default function ReleaseGantt({
  release,
  stories,
  onOpenStory,
}: ReleaseGanttProps) {
  const [report, setReport] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const today = todayStr();

  const attention = buildAttention(release, stories, today);

  const rangeKeys: string[] = [today, release.plannedDate];
  for (const milestone of release.milestones) {
    if (milestone.plannedDate) rangeKeys.push(milestone.plannedDate);
  }
  for (const story of stories) {
    for (const phase of story.phases) {
      for (const key of [
        phase.plannedStart,
        phase.plannedEnd,
        phase.actualStart,
        phase.actualEnd,
      ]) {
        if (key) rangeKeys.push(key);
      }
    }
  }

  const minDay = Math.min(...rangeKeys.map(dayNumber));
  const maxDay = Math.max(...rangeKeys.map(dayNumber));
  const startDay = minDay - 2;
  const endDay = Math.max(maxDay + 2, startDay + 13);
  const totalDays = endDay - startDay + 1;
  const dayWidth =
    totalDays <= 45 ? 26 : totalDays <= 120 ? 18 : totalDays <= 240 ? 12 : 8;
  const chartWidth = totalDays * dayWidth;

  const labelStep = totalDays <= 45 ? 1 : totalDays <= 120 ? 7 : totalDays <= 240 ? 14 : 30;

  // Группы месяцев в шапке.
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

  const milestoneLines = release.milestones.filter(
    (milestone): milestone is ReleaseMilestone & { plannedDate: string } =>
      milestone.plannedDate !== null,
  );

  function generateReport() {
    setReport(buildReport(release, stories, attention, today));
    setCopied(false);
  }

  async function copyReport() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="gantt-section">
      <div className="gantt-section-head">
        <h3 className="release-section-title">Гант по Story</h3>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={generateReport}
        >
          Сгенерировать отчёт
        </button>
      </div>

      {stories.length === 0 ? (
        <p className="muted">Гант не построен: к релизу не привязано ни одной Story.</p>
      ) : (
        <>
          <div className="gantt">
            <div className="gantt-side">
              <div className="gantt-side-head">Story</div>
              {stories.map((story) => {
                const current = getCurrentStoryPhase(story);
                const done = areAllStoryPhasesDone(story);
                return (
                  <div key={story.id} className="gantt-side-row">
                    <button
                      type="button"
                      className="gantt-side-link"
                      title={story.title}
                      onClick={() => onOpenStory?.(story.id)}
                    >
                      {done ? "✓ " : ""}
                      {story.title}
                    </button>
                    <span className="gantt-side-sub">
                      {done
                        ? "завершена"
                        : current
                          ? `${current.title}${current.owner ? ` · ${current.owner.name}` : ""}`
                          : "нет фаз"}
                    </span>
                  </div>
                );
              })}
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
                          style={{ left: index * dayWidth, width: dayWidth * labelStep }}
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
                  {stories.map((story) => {
                    const current = getCurrentStoryPhase(story);
                    const visiblePhases = story.phases.filter((phase) => !phase.skipped);
                    const bars = visiblePhases
                      .map((phase) => ({ phase, bar: phaseBarDates(phase) }))
                      .filter(
                        (item): item is { phase: StoryPhase; bar: BarDates } =>
                          item.bar !== null,
                      );
                    return (
                      <div key={story.id} className="gantt-row">
                        {bars.length === 0 && (
                          <span className="muted gantt-no-dates">даты фаз не заданы</span>
                        )}
                        {bars.map(({ phase, bar }) => {
                          const overdue = isStoryPhaseOverdue(phase);
                          const cross = crossingMilestone(
                            phase,
                            bar,
                            release.milestones,
                          );
                          const done = phase.actualEnd !== null;
                          const isCurrent = current?.id === phase.id;
                          const flag = overdue || cross !== null;
                          const left = xForDate(bar.start);
                          const width = Math.max(
                            dayWidth,
                            (dayNumber(bar.end) - dayNumber(bar.start) + 1) * dayWidth - 2,
                          );
                          const colorIndex = (story.phases.findIndex((item) => item.id === phase.id) % 6 + 6) % 6;
                          const owner = phase.owner ? phase.owner.name : "не назначен";
                          const title = [
                            `${story.title} · ${phase.title}`,
                            `Владелец: ${owner}`,
                            `План: ${formatRangeForReport(phase.plannedStart, phase.plannedEnd)}`,
                            `Факт: ${formatRangeForReport(phase.actualStart, phase.actualEnd)}`,
                            `Отклонение: ${deviationText(phase, today)}`,
                            overdue
                              ? `⚠ Просрочена (план до ${formatRangeForReport(phase.plannedEnd!)})`
                              : "",
                            cross
                              ? `⚠ Пересекает веху «${cross.title}» (${formatRangeForReport(cross.plannedDate!)})`
                              : "",
                          ]
                            .filter(Boolean)
                            .join("\n");

                          return (
                            <button
                              key={phase.id}
                              type="button"
                              className={[
                                "gantt-bar",
                                `gantt-phase-${colorIndex}`,
                                done ? "gantt-bar-done" : "",
                                isCurrent ? "gantt-bar-current" : "",
                                flag ? "gantt-bar-overdue" : "",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                              style={{ left, width }}
                              title={title}
                              onClick={() => onOpenStory?.(story.id)}
                            >
                              <span className="gantt-bar-label">{phase.title}</span>
                              {flag && <span className="gantt-bar-flag">⚠</span>}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>

                {/* Вертикальные линии вех и «сегодня». */}
                {milestoneLines.map((milestone) => {
                  const left = xForDate(milestone.plannedDate);
                  return (
                    <div
                      key={milestone.id}
                      className={`gantt-line gantt-line-ms gantt-line-${milestone.key}${
                        milestone.done ? " gantt-line-done" : ""
                      }`}
                      style={{ left }}
                      title={`${milestone.title}: ${formatRangeForReport(milestone.plannedDate)}${
                        milestone.done ? " — выполнена" : ""
                      }`}
                    >
                      <span className="gantt-line-label">
                        {milestone.key === "nt"
                          ? "НТ"
                          : milestone.key === "psi"
                            ? "ПСИ"
                            : "ИФТ"}
                      </span>
                    </div>
                  );
                })}
                <div
                  className="gantt-line gantt-line-today"
                  style={{ left: xForDate(today) }}
                  title={`Сегодня: ${formatRangeForReport(today)}`}
                >
                  <span className="gantt-line-label">сегодня</span>
                </div>
              </div>
            </div>
          </div>

          <div className="gantt-legend">
            <span>
              <i className="gantt-legend-bar" /> фаза Story (цвет — фаза)
            </span>
            <span>
              <i className="gantt-legend-line" /> вехи НТ / ПСИ / ИФТ
            </span>
            <span>
              <i className="gantt-legend-today" /> сегодня
            </span>
            <span>⚠ — просрочка или фаза пересекает веху</span>
          </div>
        </>
      )}

      <div className="attention-block">
        <h3 className="release-section-title">
          Требует внимания ({attention.length})
        </h3>
        {attention.length === 0 ? (
          <p className="muted">Всё в графике — сигналов нет.</p>
        ) : (
          <ul className="attention-list">
            {attention.map((signal, index) => (
              <li key={`${signal.kind}-${index}`} className={`attention-item attention-${signal.kind}`}>
                <span className={`badge attention-badge attention-badge-${signal.kind}`}>
                  {ATTENTION_LABELS[signal.kind]}
                </span>
                <div>
                  <div>{signal.text}</div>
                  <div className="muted attention-meta">
                    Владелец: {signal.owner} · {signal.prompt}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {report !== null && (
        <Modal title={`Отчёт по релизу «${release.name}»`} onClose={() => setReport(null)}>
          <textarea
            className="report-textarea"
            value={report}
            readOnly
            rows={18}
          />
          <div className="form-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setReport(null)}
            >
              Закрыть
            </button>
            <button type="button" className="btn" onClick={() => void copyReport()}>
              {copied ? "Скопировано ✓" : "Скопировать"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
