import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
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
  type TeamMember,
} from "@shared";
import { api } from "../api";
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
  deadline: "Не успевает",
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

function shiftDateKey(dateKey: string, deltaDays: number): string {
  return keyFromDay(dayNumber(dateKey) + deltaDays);
}

function diffDays(a: string, b: string): number {
  return dayNumber(a) - dayNumber(b);
}

/**
 * Ограничение сдвига фазы по порядку: начало нельзя увести раньше следующего
 * дня после планового конца предыдущей непропущенной фазы. Исключение — обе
 * фазы ведёт один и тот же человек (сам сделал аналитику и начал разработку).
 * Возвращает минимально допустимый сдвиг (≤ 0) или null, если ограничений нет.
 */
function phaseOrderMinDelta(
  story: Story | undefined,
  phase: StoryPhase,
): number | null {
  if (!story || !phase.plannedStart) return null;
  const ordered = [...story.phases].sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((item) => item.id === phase.id);
  if (index <= 0) return null;
  for (let i = index - 1; i >= 0; i -= 1) {
    const previous = ordered[i];
    if (!previous || previous.skipped) continue;
    if (phase.ownerId && phase.ownerId === previous.ownerId) return null;
    // Если у предыдущей фазы нет планового конца, смотрим на более раннюю —
    // начало всё равно не должно уйти раньше уже запланированного предшественника.
    if (!previous.plannedEnd) continue;
    const allowed = diffDays(
      shiftDateKey(previous.plannedEnd, 1),
      phase.plannedStart,
    );
    // Если в данных фаза уже начинается раньше предыдущей, не двигаем её влево,
    // но и не подпрыгиваем вправо при первом же перетаскивании.
    return Math.min(0, allowed);
  }
  return null;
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

function isActiveRelease(release: Release): boolean {
  return release.status !== "released" && release.status !== "cancelled";
}

/** На сколько дней фаза выходит за плановую дату релиза (0 — успевает). */
function deadlineOverrun(
  phase: StoryPhase,
  bar: BarDates,
  release: Release,
): number {
  if (!isActiveRelease(release) || isStoryPhasePassed(phase)) return 0;
  return Math.max(0, diffDays(bar.end, release.plannedDate));
}

/** Нарушение срока: фаза заканчивается позже вехи или плановой даты релиза. */
interface DeadlineIssue {
  kind: "milestone" | "release";
  /** Плановая дата, к которой фаза не успевает. */
  date: string;
  /** Человекочитаемое название срока: «веха «НТ»» / «плановая дата релиза». */
  title: string;
  /** На сколько дней фаза выходит за срок. */
  overrun: number;
  milestoneId?: string;
  milestoneTitle?: string;
}

/** Все нарушенные сроки активного релиза для фазы (сначала самые ранние). */
function collectDeadlineIssues(
  phase: StoryPhase,
  release: Release,
  bar?: BarDates | null,
): DeadlineIssue[] {
  if (!isActiveRelease(release) || isStoryPhasePassed(phase)) return [];
  const range = bar ?? phaseBarDates(phase);
  if (!range) return [];
  const issues: DeadlineIssue[] = [];
  for (const milestone of release.milestones) {
    if (milestone.done || !milestone.plannedDate) continue;
    if (range.start <= milestone.plannedDate && range.end > milestone.plannedDate) {
      issues.push({
        kind: "milestone",
        date: milestone.plannedDate,
        title: `веха «${milestone.title}»`,
        overrun: diffDays(range.end, milestone.plannedDate),
        milestoneId: milestone.id,
        milestoneTitle: milestone.title,
      });
    }
  }
  if (range.end > release.plannedDate) {
    issues.push({
      kind: "release",
      date: release.plannedDate,
      title: "плановая дата релиза",
      overrun: diffDays(range.end, release.plannedDate),
    });
  }
  return issues.sort((a, b) => {
    const diff = dayNumber(a.date) - dayNumber(b.date);
    if (diff !== 0) return diff;
    return a.kind === "release" ? 1 : -1;
  });
}

interface CompressPlan {
  updates: { id: string; plannedStart: string; plannedEnd: string }[];
  newBar: BarDates;
  movedTitles: string[];
}

/**
 * План «Сжать предыдущие фазы»: двигает незавершённые предыдущие фазы Story
 * раньше (убирая простои и при необходимости укорачивая длительности до 1 дня),
 * чтобы освободить место для текущей фазы к сроку targetEndDay.
 */
function buildCompressPlan(
  story: Story,
  phaseId: string,
  currentBar: BarDates,
  targetEndDay: number,
  todayDay: number,
): CompressPlan | null {
  const ordered = [...story.phases].sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((phase) => phase.id === phaseId);
  if (index <= 0) return null;
  const current = ordered[index];
  if (!current) return null;
  const previous = ordered.slice(0, index).filter((phase) => !phase.skipped);
  if (previous.length === 0) return null;

  const duration = dayNumber(currentBar.end) - dayNumber(currentBar.start) + 1;
  const desiredStartDay = targetEndDay - duration + 1;

  // Завершённую предыдущую фазу сдвинуть нельзя — если она не даёт начать
  // раньше, сжатие не поможет (кроме случая, когда обе фазы у одного владельца).
  const lastPrev = previous[previous.length - 1];
  if (
    lastPrev &&
    lastPrev.actualEnd !== null &&
    lastPrev.plannedEnd &&
    current.ownerId !== lastPrev.ownerId &&
    dayNumber(lastPrev.plannedEnd) + 1 > desiredStartDay
  ) {
    return null;
  }

  const editable = previous.filter(
    (phase) =>
      phase.actualEnd === null && phase.plannedStart && phase.plannedEnd,
  );
  if (editable.length === 0) return null;

  const endLimit = desiredStartDay - 1;
  const durations = editable.map(
    (phase) =>
      dayNumber(phase.plannedEnd!) - dayNumber(phase.plannedStart!) + 1,
  );
  let total = durations.reduce((sum, value) => sum + value, 0);
  const available = endLimit - todayDay + 1;
  let finalDurations = [...durations];
  let startDay: number;

  if (available >= total) {
    // Места хватает: сохраняем длительности, просто убираем простои.
    startDay = endLimit - total + 1;
  } else if (available >= editable.length) {
    // Укорачиваем самые длинные фазы, но не меньше 1 дня, чтобы уложиться в окно.
    let excess = total - available;
    while (excess > 0) {
      let longest = -1;
      for (let i = 0; i < finalDurations.length; i += 1) {
        const value = finalDurations[i]!;
        if (value > 1 && (longest === -1 || value > finalDurations[longest]!)) {
          longest = i;
        }
      }
      if (longest === -1) break;
      finalDurations[longest] = finalDurations[longest]! - 1;
      excess -= 1;
    }
    total = finalDurations.reduce((sum, value) => sum + value, 0);
    startDay = endLimit - total + 1;
  } else {
    // Даже по 1 дню не влезает в окно с сегодняшнего дня — сжимаем впритык к сроку.
    finalDurations = editable.map(() => 1);
    startDay = endLimit - editable.length + 1;
  }

  const updates: CompressPlan["updates"] = [];
  const movedTitles: string[] = [];
  let cursor = startDay;
  editable.forEach((phase, i) => {
    const days = finalDurations[i] ?? 1;
    const plannedStart = keyFromDay(cursor);
    const plannedEnd = keyFromDay(cursor + days - 1);
    cursor += days;
    if (plannedStart !== phase.plannedStart || plannedEnd !== phase.plannedEnd) {
      updates.push({ id: phase.id, plannedStart, plannedEnd });
      movedTitles.push(phase.title);
    }
  });
  updates.push({
    id: phaseId,
    plannedStart: keyFromDay(desiredStartDay),
    plannedEnd: keyFromDay(targetEndDay),
  });
  return {
    updates,
    newBar: {
      start: keyFromDay(desiredStartDay),
      end: keyFromDay(targetEndDay),
    },
    movedTitles,
  };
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
  kind: "overdue" | "stuck" | "blocker" | "milestone" | "deadline";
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
      const bar = phaseBarDates(phase);
      if (bar) {
        const overrun = deadlineOverrun(phase, bar, release);
        if (overrun > 0) {
          signals.push({
            kind: "deadline",
            text: `Story «${story.title}», фаза «${phase.title}» не успевает к релизу: план до ${formatRangeForReport(bar.end)}, релиз ${formatRangeForReport(release.plannedDate)} (+${overrun} дн.).`,
            owner: phase.owner ? phase.owner.name : "не назначен",
            prompt: phase.owner
              ? `Поторопить: ${phase.owner.name} — сдвинуть план или пересмотреть дату релиза`
              : `Назначить владельца фазы «${phase.title}»`,
          });
        }
        const cross = crossingMilestone(phase, bar, release.milestones);
        if (cross && cross.plannedDate) {
          signals.push({
            kind: "deadline",
            text: `Story «${story.title}», фаза «${phase.title}» пересекает веху «${cross.title}» (${formatRangeForReport(cross.plannedDate)}) — не успевает к вехе.`,
            owner: phase.owner ? phase.owner.name : "не назначен",
            prompt: phase.owner
              ? `Поторопить: ${phase.owner.name} — сдвинуть план или пересмотреть веху`
              : `Назначить владельца фазы «${phase.title}»`,
          });
        }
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

// ---------------------------------------------------------------------------
// Строки Ганта: по Story и по людям
// ---------------------------------------------------------------------------

interface BarSource {
  story: Story;
  phase: StoryPhase;
  bar: BarDates;
}

interface ChartBar {
  key: string;
  storyId: string;
  storyTitle: string;
  phase: StoryPhase;
  bar: BarDates;
  colorIndex: number;
  plannedStart: string | null;
  plannedEnd: string | null;
  draggable: boolean;
  lane: number;
  overlap: boolean;
  isCurrent: boolean;
}

interface IdleSegment {
  start: string;
  end: string;
  days: number;
}

interface ChartRow {
  key: string;
  title: string;
  sub: string;
  storyId?: string;
  sideClass?: string;
  bars: ChartBar[];
  height: number;
  idleSegments: IdleSegment[];
}

/** Раскладывает пересекающиеся полосы по дорожкам внутри строки. */
function assignLanes(items: BarSource[]): { item: BarSource; lane: number }[] {
  const sorted = [...items].sort((a, b) => {
    const diff = dayNumber(a.bar.start) - dayNumber(b.bar.start);
    if (diff !== 0) return diff;
    return dayNumber(a.bar.end) - dayNumber(b.bar.end);
  });
  const laneEnds: number[] = [];
  return sorted.map((item) => {
    const start = dayNumber(item.bar.start);
    const end = dayNumber(item.bar.end);
    let lane = laneEnds.findIndex((laneEnd) => start > laneEnd);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else {
      laneEnds[lane] = end;
    }
    return { item, lane };
  });
}

function buildBars(items: BarSource[], detectOverlap: boolean): ChartBar[] {
  const currentByStory = new Map<string, string | null>();
  for (const item of items) {
    if (!currentByStory.has(item.story.id)) {
      currentByStory.set(
        item.story.id,
        getCurrentStoryPhase(item.story)?.id ?? null,
      );
    }
  }
  return assignLanes(items).map(({ item, lane }) => {
    const overlap =
      detectOverlap &&
      items.some(
        (other) =>
          other.phase.id !== item.phase.id &&
          dayNumber(other.bar.start) <= dayNumber(item.bar.end) &&
          dayNumber(item.bar.start) <= dayNumber(other.bar.end),
      );
    return {
      key: item.phase.id,
      storyId: item.story.id,
      storyTitle: item.story.title,
      phase: item.phase,
      bar: item.bar,
      colorIndex:
        ((item.story.phases.findIndex((phase) => phase.id === item.phase.id) % 6) + 6) %
        6,
      plannedStart: item.phase.plannedStart,
      plannedEnd: item.phase.plannedEnd,
      draggable: Boolean(item.phase.plannedStart && item.phase.plannedEnd),
      lane,
      overlap,
      isCurrent: currentByStory.get(item.story.id) === item.phase.id,
    };
  });
}

function rowHeightFor(bars: ChartBar[]): number {
  const lanes = bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0);
  return Math.max(46, 8 + lanes * 24 + 8);
}

/** Простой: дни горизонта без фаз; показываем только отрезки от 3 дней. */
function computeIdle(
  bars: ChartBar[],
  horizonStart: number,
  horizonEnd: number,
): { segments: IdleSegment[]; idleDays: number } {
  if (horizonStart > horizonEnd) return { segments: [], idleDays: 0 };
  const covered = new Set<number>();
  for (const bar of bars) {
    const start = Math.max(horizonStart, dayNumber(bar.bar.start));
    const end = Math.min(horizonEnd, dayNumber(bar.bar.end));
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

/** Дни горизонта, когда у человека 2+ фазы одновременно = перегруз. */
function computeOverloadDays(
  bars: ChartBar[],
  horizonStart: number,
  horizonEnd: number,
): number {
  if (horizonStart > horizonEnd) return 0;
  let count = 0;
  for (let day = horizonStart; day <= horizonEnd; day += 1) {
    const busy = bars.filter((bar) => {
      const start = dayNumber(bar.bar.start);
      const end = dayNumber(bar.bar.end);
      return day >= start && day <= end;
    }).length;
    if (busy >= 2) count += 1;
  }
  return count;
}

interface DragInfo {
  phaseId: string;
  storyId: string;
  storyTitle: string;
  phaseTitle: string;
  originalStart: string;
  originalEnd: string;
  startX: number;
  minDelta: number;
  maxDelta: number;
}

interface CascadeOffer {
  storyId: string;
  storyTitle: string;
  fromPhaseTitle: string;
  deltaDays: number;
  items: { id: string; title: string; plannedStart: string; plannedEnd: string }[];
}

interface DeadlineConflict {
  phaseId: string;
  storyId: string;
  storyTitle: string;
  phaseTitle: string;
  /** Плановые даты фазы до перетаскивания — для кнопки «Вернуть как было». */
  originalStart: string;
  originalEnd: string;
  /** Плановые даты фазы после перетаскивания. */
  bar: BarDates;
  issues: DeadlineIssue[];
}

interface ReleaseGanttProps {
  release: Release;
  /** Полные Story релиза (с фазами и владельцами). */
  stories: Story[];
  /** Справочник команды — строки в режиме «По людям». */
  team: TeamMember[];
  onOpenStory?: (storyId: string) => void;
  /** Перезагрузить Story после сдвига дат. */
  onStoriesChanged?: () => void | Promise<void>;
}

/** Гант релиза: по Story / по людям, «Требует внимания», отчёт. */
export default function ReleaseGantt({
  release,
  stories,
  team,
  onOpenStory,
  onStoriesChanged,
}: ReleaseGanttProps) {
  const [viewMode, setViewMode] = useState<"story" | "people">("story");
  const [report, setReport] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [dragInfo, setDragInfo] = useState<DragInfo | null>(null);
  const [dragDelta, setDragDelta] = useState(0);
  const [cascadeOffer, setCascadeOffer] = useState<CascadeOffer | null>(null);
  const [deadlineConflict, setDeadlineConflict] =
    useState<DeadlineConflict | null>(null);
  const [deadlineNote, setDeadlineNote] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const dragInfoRef = useRef<DragInfo | null>(null);
  const dragDeltaRef = useRef(0);
  const suppressClickRef = useRef(false);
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

  const labelStep =
    totalDays <= 45 ? 1 : totalDays <= 120 ? 7 : totalDays <= 240 ? 14 : 30;

  // Горизонт для перегруза/простоя в режиме «По людям»: от сегодня до релиза.
  const horizonStart = Math.max(dayNumber(today), startDay);
  const horizonEnd = Math.min(
    Math.max(dayNumber(release.plannedDate), dayNumber(today) + 6),
    endDay,
  );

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

  // Собираем строки диаграммы в зависимости от режима.
  let chartRows: ChartRow[] = [];
  if (viewMode === "story") {
    chartRows = stories.map((story) => {
      const items: BarSource[] = [];
      for (const phase of story.phases) {
        if (phase.skipped) continue;
        const bar = phaseBarDates(phase);
        if (bar) items.push({ story, phase, bar });
      }
      const bars = buildBars(items, false);
      const current = getCurrentStoryPhase(story);
      const done = areAllStoryPhasesDone(story);
      return {
        key: story.id,
        title: story.title,
        sub: done
          ? "завершена"
          : current
            ? `${current.title}${current.owner ? ` · ${current.owner.name}` : ""}`
            : "нет фаз",
        storyId: story.id,
        bars,
        height: rowHeightFor(bars),
        idleSegments: [],
      };
    });
  } else {
    const peopleRows: ChartRow[] = team.map((member) => {
      const items: BarSource[] = [];
      for (const story of stories) {
        for (const phase of story.phases) {
          if (phase.skipped || phase.ownerId !== member.id) continue;
          const bar = phaseBarDates(phase);
          if (bar) items.push({ story, phase, bar });
        }
      }
      const bars = buildBars(items, true);
      const { segments, idleDays } = computeIdle(bars, horizonStart, horizonEnd);
      const overloadDays = computeOverloadDays(bars, horizonStart, horizonEnd);
      const statusParts: string[] = [];
      if (overloadDays > 0) statusParts.push(`перегруз ${overloadDays} дн.`);
      if (bars.length === 0) statusParts.push("простой");
      else if (idleDays >= 3) statusParts.push(`простой ${idleDays} дн.`);
      if (statusParts.length === 0) statusParts.push(`фаз: ${bars.length}`);
      const rolePrefix = member.role ? `${member.role} · ` : "";
      const sideClass =
        overloadDays > 0
          ? "gantt-person-overloaded"
          : bars.length === 0 || idleDays >= 3
            ? "gantt-person-idle"
            : "";
      return {
        key: member.id,
        title: member.name,
        sub: `${rolePrefix}${statusParts.join(" · ")}`,
        sideClass,
        bars,
        height: rowHeightFor(bars),
        idleSegments: segments,
      };
    });

    // Фазы без владельца — отдельная строка, чтобы ничего не потерялось.
    const unownedItems: BarSource[] = [];
    for (const story of stories) {
      for (const phase of story.phases) {
        if (phase.skipped || phase.ownerId) continue;
        const bar = phaseBarDates(phase);
        if (bar) unownedItems.push({ story, phase, bar });
      }
    }
    if (unownedItems.length > 0) {
      const bars = buildBars(unownedItems, true);
      peopleRows.push({
        key: "unowned",
        title: "Без владельца",
        sub: `фаз: ${bars.length} · назначьте владельца`,
        sideClass: "gantt-side-warning",
        bars,
        height: rowHeightFor(bars),
        idleSegments: [],
      });
    }
    chartRows = peopleRows;
  }

  function startDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    bar: ChartBar,
  ) {
    if (event.button !== 0 || !bar.draggable || !bar.plannedStart || !bar.plannedEnd) {
      return;
    }
    const orderMin = phaseOrderMinDelta(
      stories.find((story) => story.id === bar.storyId),
      bar.phase,
    );
    const info: DragInfo = {
      phaseId: bar.phase.id,
      storyId: bar.storyId,
      storyTitle: bar.storyTitle,
      phaseTitle: bar.phase.title,
      originalStart: bar.plannedStart,
      originalEnd: bar.plannedEnd,
      startX: event.clientX,
      minDelta: Math.max(
        startDay - dayNumber(bar.plannedStart),
        orderMin ?? -Infinity,
      ),
      maxDelta: endDay - dayNumber(bar.plannedEnd),
    };
    dragInfoRef.current = info;
    dragDeltaRef.current = 0;
    setDragInfo(info);
    setDragDelta(0);
    setActionError(null);
    setDeadlineNote(null);
  }

  async function saveShift(info: DragInfo, delta: number) {
    setActionError(null);
    setDeadlineNote(null);
    try {
      const newStart = shiftDateKey(info.originalStart, delta);
      const newEnd = shiftDateKey(info.originalEnd, delta);
      await api.updateStory(info.storyId, {
        phases: [
          { id: info.phaseId, plannedStart: newStart, plannedEnd: newEnd },
        ],
      });
      await onStoriesChanged?.();

      const story = stories.find((item) => item.id === info.storyId);
      const phase = story?.phases.find((item) => item.id === info.phaseId);
      if (phase) {
        const newBar: BarDates = { start: newStart, end: newEnd };
        const issues = collectDeadlineIssues(
          { ...phase, plannedStart: newStart, plannedEnd: newEnd },
          release,
          newBar,
        );
        if (issues.length > 0) {
          setDeadlineConflict({
            phaseId: info.phaseId,
            storyId: info.storyId,
            storyTitle: info.storyTitle,
            phaseTitle: info.phaseTitle,
            originalStart: info.originalStart,
            originalEnd: info.originalEnd,
            bar: newBar,
            issues,
          });
        } else {
          setDeadlineConflict(null);
        }
      } else {
        setDeadlineConflict(null);
      }

      if (!story) {
        setCascadeOffer(null);
        return;
      }
      const ordered = [...story.phases].sort((a, b) => a.order - b.order);
      const index = ordered.findIndex((phase) => phase.id === info.phaseId);
      const later = ordered
        .slice(index + 1)
        .filter(
          (phase) =>
            !phase.skipped &&
            phase.actualEnd === null &&
            phase.plannedStart &&
            phase.plannedEnd,
        );
      if (later.length > 0) {
        setCascadeOffer({
          storyId: story.id,
          storyTitle: story.title,
          fromPhaseTitle: info.phaseTitle,
          deltaDays: delta,
          items: later.map((phase) => ({
            id: phase.id,
            title: phase.title,
            plannedStart: phase.plannedStart!,
            plannedEnd: phase.plannedEnd!,
          })),
        });
      } else {
        setCascadeOffer(null);
      }
    } catch (err) {
      setCascadeOffer(null);
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  async function applyCascade() {
    if (!cascadeOffer) return;
    setActionError(null);
    try {
      await api.updateStory(cascadeOffer.storyId, {
        phases: cascadeOffer.items.map((item) => ({
          id: item.id,
          plannedStart: shiftDateKey(item.plannedStart, cascadeOffer.deltaDays),
          plannedEnd: shiftDateKey(item.plannedEnd, cascadeOffer.deltaDays),
        })),
      });
      await onStoriesChanged?.();
      setCascadeOffer(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  function findConflictPhase(conflict: DeadlineConflict) {
    const story = stories.find((item) => item.id === conflict.storyId);
    const phase = story?.phases.find((item) => item.id === conflict.phaseId);
    return story && phase ? { story, phase } : null;
  }

  /** Пересчитать нарушения после действия и обновить/закрыть панель. */
  function applyConflictResult(
    conflict: DeadlineConflict,
    releaseAfter: Release,
    newBar: BarDates,
    phase: StoryPhase,
    note?: string,
  ) {
    const issues = collectDeadlineIssues(
      { ...phase, plannedStart: newBar.start, plannedEnd: newBar.end },
      releaseAfter,
      newBar,
    );
    if (issues.length > 0) {
      setDeadlineConflict({ ...conflict, bar: newBar, issues });
      setDeadlineNote(note ?? null);
    } else {
      setDeadlineConflict(null);
      setDeadlineNote(null);
    }
  }

  /** «Сдвинуть фазу раньше»: сдвигаем её к ближайшему нарушенному сроку, насколько даёт порядок фаз. */
  async function resolveShiftEarlier() {
    if (!deadlineConflict) return;
    const target = deadlineConflict.issues[0];
    const found = findConflictPhase(deadlineConflict);
    if (!target || !found) return;
    setActionError(null);
    setDeadlineNote(null);
    const targetEndDay = Math.max(dayNumber(target.date), dayNumber(today));
    const desiredDelta = targetEndDay - dayNumber(deadlineConflict.bar.end);
    const orderMin = phaseOrderMinDelta(found.story, {
      ...found.phase,
      plannedStart: deadlineConflict.bar.start,
      plannedEnd: deadlineConflict.bar.end,
    });
    const delta = Math.max(desiredDelta, orderMin ?? desiredDelta);
    if (delta >= 0) {
      setDeadlineNote(
        "Раньше сдвинуть нельзя: мешает порядок фаз. Сожми предыдущие фазы или перенеси срок.",
      );
      return;
    }
    try {
      const newBar: BarDates = {
        start: shiftDateKey(deadlineConflict.bar.start, delta),
        end: shiftDateKey(deadlineConflict.bar.end, delta),
      };
      await api.updateStory(deadlineConflict.storyId, {
        phases: [
          {
            id: deadlineConflict.phaseId,
            plannedStart: newBar.start,
            plannedEnd: newBar.end,
          },
        ],
      });
      await onStoriesChanged?.();
      setCascadeOffer(null);
      const partial = delta !== desiredDelta;
      applyConflictResult(
        deadlineConflict,
        release,
        newBar,
        found.phase,
        partial
          ? `Сдвинуто на ${Math.abs(delta)} дн. (до ${formatDate(newBar.start)} – ${formatDate(newBar.end)}), но порядок фаз не даёт сдвинуть ещё на ${Math.abs(desiredDelta - delta)} дн. — сожми предыдущие фазы или перенеси срок.`
          : undefined,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  /** «Сжать предыдущие фазы»: уплотняем незавершённые предыдущие фазы и двигаем текущую к сроку. */
  async function resolveCompressPrevious() {
    if (!deadlineConflict) return;
    const target = deadlineConflict.issues[0];
    const found = findConflictPhase(deadlineConflict);
    if (!target || !found) return;
    setActionError(null);
    setDeadlineNote(null);
    const targetEndDay = Math.max(dayNumber(target.date), dayNumber(today));
    const plan = buildCompressPlan(
      found.story,
      deadlineConflict.phaseId,
      deadlineConflict.bar,
      targetEndDay,
      dayNumber(today),
    );
    if (!plan) {
      setDeadlineNote(
        "Сжать нечего: предыдущие фазы уже завершены или их нет — перенеси веху/дату релиза.",
      );
      return;
    }
    try {
      await api.updateStory(deadlineConflict.storyId, { phases: plan.updates });
      await onStoriesChanged?.();
      setCascadeOffer(null);
      applyConflictResult(
        deadlineConflict,
        release,
        plan.newBar,
        found.phase,
        plan.movedTitles.length > 0
          ? `Сжаты фазы: ${plan.movedTitles.join(", ")}.`
          : undefined,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  /** «Перенести веху»: ставим веху (и следующие за ней, если нужно сохранить порядок) на конец фазы. */
  async function resolveMoveMilestone(issue: DeadlineIssue) {
    if (!deadlineConflict || issue.kind !== "milestone" || !issue.milestoneId) {
      return;
    }
    const conflict = deadlineConflict;
    const found = findConflictPhase(conflict);
    const newDate = conflict.bar.end;
    const targetIndex = release.milestones.findIndex(
      (milestone) => milestone.id === issue.milestoneId,
    );
    if (!found || targetIndex === -1) return;
    setActionError(null);
    setDeadlineNote(null);
    try {
      const updatedMilestones = release.milestones.map((milestone) => ({
        ...milestone,
      }));
      const shiftedTitles: string[] = [];
      for (let i = targetIndex; i < updatedMilestones.length; i += 1) {
        const milestone = updatedMilestones[i]!;
        if (milestone.done) continue;
        const shouldMove =
          i === targetIndex ||
          (milestone.plannedDate !== null && milestone.plannedDate < newDate);
        if (!shouldMove || milestone.plannedDate === newDate) continue;
        await api.updateMilestone(release.id, milestone.id, {
          plannedDate: newDate,
        });
        milestone.plannedDate = newDate;
        shiftedTitles.push(milestone.title);
      }
      await onStoriesChanged?.();
      applyConflictResult(
        conflict,
        { ...release, milestones: updatedMilestones },
        conflict.bar,
        found.phase,
        shiftedTitles.length > 1
          ? `Вместе с вехой сдвинуты: ${shiftedTitles.join(", ")}.`
          : undefined,
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  /** «Перенести дату релиза» на конец фазы. */
  async function resolveMoveRelease() {
    if (!deadlineConflict) return;
    const conflict = deadlineConflict;
    const found = findConflictPhase(conflict);
    if (!found) return;
    const newDate = conflict.bar.end;
    setActionError(null);
    setDeadlineNote(null);
    try {
      await api.updateRelease(release.id, { plannedDate: newDate });
      await onStoriesChanged?.();
      applyConflictResult(
        conflict,
        { ...release, plannedDate: newDate },
        conflict.bar,
        found.phase,
        "Дата релиза перенесена. Если фаза ещё пересекает веху — перенеси её отдельно.",
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  /** «Вернуть как было»: откатить перетаскивание фазы. */
  async function resolveUndoShift() {
    if (!deadlineConflict) return;
    const conflict = deadlineConflict;
    setActionError(null);
    setDeadlineNote(null);
    try {
      await api.updateStory(conflict.storyId, {
        phases: [
          {
            id: conflict.phaseId,
            plannedStart: conflict.originalStart,
            plannedEnd: conflict.originalEnd,
          },
        ],
      });
      await onStoriesChanged?.();
      setDeadlineConflict(null);
      setCascadeOffer(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    }
  }

  // Перетаскивание полосы: двигаем плановые даты с шагом в один день.
  useEffect(() => {
    if (!dragInfo) return;

    function handleMove(event: PointerEvent) {
      const info = dragInfoRef.current;
      if (!info) return;
      const rawDelta = Math.round((event.clientX - info.startX) / dayWidth);
      const delta = Math.max(info.minDelta, Math.min(info.maxDelta, rawDelta));
      dragDeltaRef.current = delta;
      setDragDelta(delta);
    }

    function finish(cancelled: boolean) {
      const info = dragInfoRef.current;
      const delta = dragDeltaRef.current;
      dragInfoRef.current = null;
      dragDeltaRef.current = 0;
      setDragInfo(null);
      setDragDelta(0);
      if (!info || cancelled || delta === 0) return;
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 50);
      void saveShift(info, delta);
    }

    const handleUp = () => finish(false);
    const handleCancel = () => finish(true);
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragInfo, dayWidth]);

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

  const personCount = team.length;

  // Данные для панели разрешения конфликта по сроку после перетаскивания.
  const conflictFound = deadlineConflict
    ? findConflictPhase(deadlineConflict)
    : null;
  const conflictTarget = deadlineConflict?.issues[0] ?? null;
  const conflictDeadlinePast = conflictTarget
    ? dayNumber(conflictTarget.date) < dayNumber(today)
    : false;
  const conflictTargetEndDay = conflictTarget
    ? Math.max(dayNumber(conflictTarget.date), dayNumber(today))
    : 0;
  let conflictShiftDelta = 0;
  if (deadlineConflict && conflictFound) {
    const desiredDelta =
      conflictTargetEndDay - dayNumber(deadlineConflict.bar.end);
    const orderMin = phaseOrderMinDelta(conflictFound.story, {
      ...conflictFound.phase,
      plannedStart: deadlineConflict.bar.start,
      plannedEnd: deadlineConflict.bar.end,
    });
    conflictShiftDelta = Math.max(desiredDelta, orderMin ?? desiredDelta);
  }
  const conflictCompressPlan =
    deadlineConflict && conflictFound && !conflictDeadlinePast
      ? buildCompressPlan(
          conflictFound.story,
          conflictFound.phase.id,
          deadlineConflict.bar,
          conflictTargetEndDay,
          dayNumber(today),
        )
      : null;
  const conflictMilestoneIssues =
    deadlineConflict?.issues.filter(
      (issue): issue is DeadlineIssue & { milestoneId: string } =>
        issue.kind === "milestone" && Boolean(issue.milestoneId),
    ) ?? [];
  const conflictHasReleaseIssue =
    deadlineConflict?.issues.some((issue) => issue.kind === "release") ?? false;

  return (
    <div className="gantt-section">
      <div className="gantt-section-head">
        <h3 className="release-section-title">
          {viewMode === "story"
            ? `Гант по Story (${stories.length})`
            : `Гант по людям (${personCount})`}
        </h3>
        <div className="gantt-head-actions">
          {stories.length > 0 && (
            <div className="segmented">
              <button
                type="button"
                className={
                  viewMode === "story" ? "seg-btn seg-btn-active" : "seg-btn"
                }
                onClick={() => {
                  setViewMode("story");
                  setCascadeOffer(null);
                  setDeadlineConflict(null);
                  setDeadlineNote(null);
                }}
              >
                По Story
              </button>
              <button
                type="button"
                className={
                  viewMode === "people" ? "seg-btn seg-btn-active" : "seg-btn"
                }
                onClick={() => {
                  setViewMode("people");
                  setCascadeOffer(null);
                  setDeadlineConflict(null);
                  setDeadlineNote(null);
                }}
              >
                По людям
              </button>
            </div>
          )}
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={generateReport}
          >
            Сгенерировать отчёт
          </button>
        </div>
      </div>

      {dragInfo && (
        <p className="gantt-drag-info">
          Сдвиг «{dragInfo.phaseTitle}»:{" "}
          {formatDate(shiftDateKey(dragInfo.originalStart, dragDelta))} –{" "}
          {formatDate(shiftDateKey(dragInfo.originalEnd, dragDelta))} (
          {dragDelta > 0 ? `+${dragDelta}` : dragDelta} дн.)
        </p>
      )}

      {actionError && <p className="status status-error">{actionError}</p>}

      {stories.length === 0 ? (
        <p className="muted">Гант не построен: к релизу не привязано ни одной Story.</p>
      ) : (
        <>
          {viewMode === "people" && personCount === 0 && (
            <p className="muted">
              Справочник команды пуст — добавь людей в «Настройки» → «Команда».
            </p>
          )}
          <div className={`gantt${dragInfo ? " gantt-dragging" : ""}`}>
            <div className="gantt-side">
              <div className="gantt-side-head">
                {viewMode === "story" ? "Story" : "Человек"}
              </div>
              {chartRows.map((row) => (
                <div
                  key={row.key}
                  className={`gantt-side-row${row.sideClass ? ` ${row.sideClass}` : ""}`}
                  style={{ height: row.height }}
                >
                  {row.storyId ? (
                    <button
                      type="button"
                      className="gantt-side-link"
                      title={row.title}
                      onClick={() => onOpenStory?.(row.storyId!)}
                    >
                      {row.title}
                    </button>
                  ) : (
                    <span className="gantt-side-name" title={row.title}>
                      {row.title}
                    </span>
                  )}
                  <span className="gantt-side-sub" title={row.sub}>
                    {row.sub}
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
                  {chartRows.map((row) => (
                    <div
                      key={row.key}
                      className="gantt-row"
                      style={{ height: row.height }}
                    >
                      {row.bars.length === 0 &&
                        row.idleSegments.length === 0 && (
                          <span className="muted gantt-no-dates">
                            {viewMode === "people"
                              ? "нет фаз"
                              : "даты фаз не заданы"}
                          </span>
                        )}

                      {row.idleSegments.map((segment) => (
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
                            height: row.height - 12,
                          }}
                          title={`Простой: ${formatRangeForReport(segment.start, segment.end)} (${segment.days} дн.)`}
                        />
                      ))}

                      {row.bars.map((bar) => {
                        const overdue = isStoryPhaseOverdue(bar.phase);
                        const cross = crossingMilestone(
                          bar.phase,
                          bar.bar,
                          release.milestones,
                        );
                        const done = bar.phase.actualEnd !== null;
                        const lateDays = deadlineOverrun(
                          bar.phase,
                          bar.bar,
                          release,
                        );
                        const flag =
                          overdue || cross !== null || lateDays > 0 || bar.overlap;
                        const left = xForDate(bar.bar.start);
                        const width = Math.max(
                          dayWidth,
                          (dayNumber(bar.bar.end) - dayNumber(bar.bar.start) + 1) *
                            dayWidth -
                            2,
                        );
                        const isDragging = dragInfo?.phaseId === bar.phase.id;
                        const owner = bar.phase.owner
                          ? bar.phase.owner.name
                          : "не назначен";
                        const title = [
                          `${bar.storyTitle} · ${bar.phase.title}`,
                          `Владелец: ${owner}`,
                          `План: ${formatRangeForReport(bar.phase.plannedStart, bar.phase.plannedEnd)}`,
                          `Факт: ${formatRangeForReport(bar.phase.actualStart, bar.phase.actualEnd)}`,
                          `Отклонение: ${deviationText(bar.phase, today)}`,
                          overdue
                            ? `⚠ Просрочена (план до ${formatRangeForReport(bar.phase.plannedEnd!)})`
                            : "",
                          cross
                            ? `⚠ Пересекает веху «${cross.title}» (${formatRangeForReport(cross.plannedDate!)})`
                            : "",
                          lateDays > 0
                            ? `⚠ Не успевает к релизу: план фазы до ${formatRangeForReport(bar.bar.end)}, релиз ${formatRangeForReport(release.plannedDate)} (+${lateDays} дн.)`
                            : "",
                          bar.overlap
                            ? "⚠ Перегруз: пересекается с другой фазой этого человека"
                            : "",
                          bar.draggable
                            ? "Перетащить влево/вправо, чтобы сдвинуть план (начало — не раньше конца предыдущей фазы; для одного исполнителя пересечение разрешено)"
                            : "Нет плановых дат — перетаскивание недоступно",
                        ]
                          .filter(Boolean)
                          .join("\n");

                        return (
                          <button
                            key={bar.key}
                            type="button"
                            className={[
                              "gantt-bar",
                              `gantt-phase-${bar.colorIndex}`,
                              done ? "gantt-bar-done" : "",
                              bar.isCurrent ? "gantt-bar-current" : "",
                              flag ? "gantt-bar-overdue" : "",
                              bar.overlap ? "gantt-bar-overlap" : "",
                              bar.draggable ? "gantt-bar-draggable" : "",
                              isDragging ? "gantt-bar-dragging" : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            style={{
                              left,
                              width,
                              top: 8 + bar.lane * 24,
                              ...(isDragging
                                ? {
                                    transform: `translateX(${dragDelta * dayWidth}px)`,
                                  }
                                : {}),
                            }}
                            title={title}
                            onPointerDown={(event) => startDrag(event, bar)}
                            onClick={() => {
                              if (suppressClickRef.current) return;
                              onOpenStory?.(bar.storyId);
                            }}
                          >
                            <span className="gantt-bar-label">
                              {viewMode === "story"
                                ? bar.phase.title
                                : `${bar.storyTitle} · ${bar.phase.title}`}
                            </span>
                            {flag && <span className="gantt-bar-flag">⚠</span>}
                          </button>
                        );
                      })}
                    </div>
                  ))}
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
                {isActiveRelease(release) && (
                  <div
                    className="gantt-line gantt-line-release"
                    style={{ left: xForDate(release.plannedDate) }}
                    title={`Плановая дата релиза: ${formatRangeForReport(release.plannedDate)}`}
                  >
                    <span className="gantt-line-label">
                      релиз {formatDate(release.plannedDate)}
                    </span>
                  </div>
                )}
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

          {deadlineConflict && (
            <div className="deadline-offer" role="alert">
              <div className="deadline-offer-head">
                <strong>
                  ⚠ Фаза «{deadlineConflict.phaseTitle}» не успевает
                </strong>
                <span className="muted">
                  Story «{deadlineConflict.storyTitle}» · новый план{" "}
                  {formatRangeForReport(
                    deadlineConflict.bar.start,
                    deadlineConflict.bar.end,
                  )}
                </span>
              </div>
              <ul className="deadline-issues">
                {deadlineConflict.issues.map((issue, index) => (
                  <li key={`${issue.kind}-${issue.milestoneId ?? index}`}>
                    {issue.title} — {formatDate(issue.date)}: фаза заканчивается
                    позже на {issue.overrun} дн.
                  </li>
                ))}
              </ul>
              <div className="cascade-actions">
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={
                    conflictDeadlinePast || conflictShiftDelta >= 0
                  }
                  title={
                    conflictDeadlinePast
                      ? "Срок уже прошёл — сдвиг фазы раньше не поможет, перенеси веху или дату релиза"
                      : conflictShiftDelta >= 0
                        ? "Мешает порядок фаз — нажми «Сжать предыдущие фазы»"
                        : "Сдвинуть фазу так, чтобы она закончилась к сроку"
                  }
                  onClick={() => void resolveShiftEarlier()}
                >
                  Сдвинуть фазу раньше
                  {conflictShiftDelta < 0
                    ? ` на ${Math.abs(conflictShiftDelta)} дн.`
                    : ""}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={!conflictCompressPlan}
                  title={
                    conflictDeadlinePast
                      ? "Срок уже прошёл"
                      : conflictCompressPlan
                        ? "Уплотнить предыдущие незавершённые фазы и сдвинуть их раньше"
                        : "Незавершённых предыдущих фаз для сжатия нет"
                  }
                  onClick={() => void resolveCompressPrevious()}
                >
                  Сжать предыдущие фазы
                </button>
                {conflictMilestoneIssues.map((issue) => (
                  <button
                    key={issue.milestoneId}
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => void resolveMoveMilestone(issue)}
                  >
                    Перенести веху «{issue.milestoneTitle}» на{" "}
                    {formatDate(deadlineConflict.bar.end)}
                  </button>
                ))}
                {conflictHasReleaseIssue && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    onClick={() => void resolveMoveRelease()}
                  >
                    Перенести дату релиза на{" "}
                    {formatDate(deadlineConflict.bar.end)}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => void resolveUndoShift()}
                >
                  Вернуть как было
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => {
                    setDeadlineConflict(null);
                    setDeadlineNote(null);
                  }}
                >
                  Оставить как есть
                </button>
              </div>
              {conflictDeadlinePast && (
                <p className="muted deadline-note">
                  Срок уже прошёл — сдвинуть фазу/сжать предыдущие не выйдет.
                  Перенеси веху или дату релиза.
                </p>
              )}
              {deadlineNote && (
                <p className="muted deadline-note">{deadlineNote}</p>
              )}
            </div>
          )}

          {!deadlineConflict && cascadeOffer && (
            <div className="cascade-offer">
              <span>
                Фаза «{cascadeOffer.fromPhaseTitle}» в Story «
                {cascadeOffer.storyTitle}» сдвинута на{" "}
                {cascadeOffer.deltaDays > 0
                  ? `+${cascadeOffer.deltaDays}`
                  : cascadeOffer.deltaDays}{" "}
                дн. Сдвинуть следующие фазы (
                {cascadeOffer.items.map((item) => item.title).join(", ")}) тоже на{" "}
                {Math.abs(cascadeOffer.deltaDays)} дн.?
              </span>
              <div className="cascade-actions">
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => void applyCascade()}
                >
                  Сдвинуть следующие
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => setCascadeOffer(null)}
                >
                  Не надо
                </button>
              </div>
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
              <i className="gantt-legend-release" /> дата релиза
            </span>
            <span>
              <i className="gantt-legend-today" /> сегодня
            </span>
            <span>
              ⚠ — просрочка, пересечение вехи, выход за дату релиза или перегруз
            </span>
            {viewMode === "people" && (
              <>
                <span>
                  <i className="gantt-legend-overload" /> перегруз (фазы пересекаются)
                </span>
                <span>
                  <i className="gantt-legend-idle" /> простой (≥ 3 дн. без фаз)
                </span>
              </>
            )}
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
              <li
                key={`${signal.kind}-${index}`}
                className={`attention-item attention-${signal.kind}`}
              >
                <span
                  className={`badge attention-badge attention-badge-${signal.kind}`}
                >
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
