import {
  TASK_STATUS_LABELS,
  calcReleaseReadiness,
  calcSprintProgress,
  type AppSettings,
  type Release,
  type Sprint,
  type TaskWithRelations,
} from "@po-panel/shared";

const pad = (value: number) => String(value).padStart(2, "0");

export function localDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Проверяет дату и возвращает YYYY-MM-DD или null, если дата невалидна. */
function makeDateKey(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * Разбирает аргумент команды /daily:
 * пусто — вчера, "18.12.2026" / "18.12" — русский формат, "2026-12-18" — ISO.
 * Возвращает YYYY-MM-DD или null для непонятной даты.
 */
export function parseDailyDateArg(arg: string, now: Date = new Date()): string | null {
  const text = arg.trim();
  if (text.length === 0) {
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    return localDate(yesterday);
  }

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  if (iso) return makeDateKey(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const full = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  if (full) return makeDateKey(Number(full[3]), Number(full[2]), Number(full[1]));

  const short = /^(\d{1,2})\.(\d{1,2})$/.exec(text);
  if (short) return makeDateKey(now.getFullYear(), Number(short[2]), Number(short[1]));

  return null;
}

export function formatDate(date: string): string {
  const [year, month, day] = date.split("-");
  return year && month && day ? `${day}.${month}.${year}` : date;
}

/** 1 — понедельник … 7 — воскресенье. */
export function weekdayIndex(date: Date): number {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

function isFinalRelease(release: Release): boolean {
  return release.status === "released" || release.status === "cancelled";
}

function daysText(daysLeft: number): string {
  if (daysLeft === 0) return "релиз сегодня";
  if (daysLeft > 0) return `через ${daysLeft} дн.`;
  return `просрочен на ${Math.abs(daysLeft)} дн.`;
}

/** 1. Утренний дайджест. */
export function buildDigest(params: {
  sprints: Sprint[];
  tasks: TaskWithRelations[];
  now: Date;
}): string {
  const { sprints, tasks, now } = params;
  const today = localDate(now);
  const lines: string[] = [`PO-панель · сводка на ${formatDate(today)}`];

  const active = sprints.find(
    (sprint) => sprint.startDate <= today && today <= sprint.endDate,
  );

  if (active) {
    const progress = calcSprintProgress(
      active,
      tasks.filter((task) => task.sprintId === active.id),
      now,
    );
    let state = "в графике";
    if (progress.phase === "upcoming") state = "ещё не начался";
    else if (progress.phase === "finished") state = "завершён";
    else if (progress.isBehind) state = `отстаём на ${Math.abs(progress.deviation)} п.п.`;

    lines.push(
      `Спринт «${active.name}»: ${progress.actualPercent}% (${progress.done}/${progress.total}), ожидается ${progress.expectedPercent}% — ${state}`,
    );
  } else {
    lines.push("Активного спринта нет.");
  }

  const inProgress = tasks.filter((task) => task.status === "in_progress");
  lines.push(
    `В работе: ${inProgress.length}` +
      (inProgress.length > 0
        ? `\n${inProgress
            .slice(0, 5)
            .map((task) => `• ${task.title}`)
            .join("\n")}`
        : ""),
  );

  const dueToday = tasks.filter(
    (task) => task.status !== "done" && task.dueDate === today,
  );
  lines.push(
    `На сегодня по сроку: ${dueToday.length}` +
      (dueToday.length > 0
        ? `\n${dueToday
            .slice(0, 5)
            .map((task) => `• ${task.title}`)
            .join("\n")}`
        : ""),
  );

  const overdue = tasks.filter(
    (task) =>
      task.status !== "done" && task.dueDate !== null && task.dueDate < today,
  );
  lines.push(
    `Просрочено: ${overdue.length}` +
      (overdue.length > 0
        ? `\n${overdue
            .slice(0, 5)
            .map((task) => `• ${task.title} (${formatDate(task.dueDate!)})`)
            .join("\n")}`
        : ""),
  );

  return lines.join("\n");
}

/** 3. Риски релизов (T−N дней и повтор за 2 дня). */
export function buildReleaseRisks(
  releases: Release[],
  settings: AppSettings,
  now: Date,
): string | null {
  const risky = releases
    .filter((release) => !isFinalRelease(release))
    .map((release) => ({ release, readiness: calcReleaseReadiness(release, now) }))
    .filter(({ readiness }) => {
      const inWindow = readiness.daysLeft <= settings.releaseRiskDays;
      return (
        readiness.overdueMilestones > 0 ||
        (inWindow &&
          (!readiness.checklistReady || readiness.hasOpenBlockers || readiness.daysLeft < 0))
      );
    });

  if (risky.length === 0) return null;

  const lines = ["⚠ Риски релизов:"];
  for (const { release, readiness } of risky) {
    const reasons: string[] = [];
    if (readiness.hasOpenBlockers) {
      const open = release.blockers.filter((blocker) => !blocker.resolved).length;
      reasons.push(`открытых блокеров: ${open}`);
    }
    if (!readiness.checklistReady) {
      reasons.push(`чек-лист ${readiness.checklistDone}/${readiness.checklistTotal}`);
    }
    if (readiness.daysLeft < 0) reasons.push("срок прошёл");
    if (readiness.overdueMilestones > 0) {
      reasons.push(`просрочено вех: ${readiness.overdueMilestones}`);
    }

    const urgent = readiness.daysLeft <= 2 ? " — T−2, напоминаю повторно" : "";
    lines.push(
      `• ${release.name}${release.version ? ` v${release.version}` : ""}: ${daysText(readiness.daysLeft)}${urgent}. ${reasons.join(", ")}`,
    );
  }

  return lines.join("\n");
}

/** 2. Алерт о задачах, которые долго висят в статусе "Заблокирована". */
export function buildBlockersAlert(
  tasks: TaskWithRelations[],
  hours: number,
  now: Date,
  alreadyAlerted: Set<string>,
  todayKey: string,
): { ids: string[]; text: string | null } {
  const threshold = hours * 3_600_000;
  const blocked = tasks.filter(
    (task) =>
      task.status === "blocked" &&
      !alreadyAlerted.has(`${todayKey}:${task.id}`) &&
      now.getTime() - new Date(task.updatedAt).getTime() >= threshold,
  );

  if (blocked.length === 0) return { ids: [], text: null };

  const lines = ["⛔ Заблокированные задачи:"];
  for (const task of blocked) {
    const hoursStuck = Math.floor(
      (now.getTime() - new Date(task.updatedAt).getTime()) / 3_600_000,
    );
    lines.push(`• ${task.title} — без движения ${hoursStuck} ч`);
  }

  return { ids: blocked.map((task) => task.id), text: lines.join("\n") };
}

/** 4. Итоги спринта в последний день. */
export function buildSprintSummary(
  sprint: Sprint,
  tasks: TaskWithRelations[],
  now: Date,
): string {
  const progress = calcSprintProgress(sprint, tasks, now);
  const remaining = tasks.filter((task) => task.status !== "done");

  const lines = [
    `🏁 Итоги спринта «${sprint.name}»`,
    `Готово ${progress.done} из ${progress.total} (${progress.actualPercent}%)`,
  ];

  if (remaining.length > 0) {
    lines.push("Не закрыто:");
    for (const task of remaining.slice(0, 10)) {
      lines.push(`• ${task.title} (${TASK_STATUS_LABELS[task.status]})`);
    }
  } else if (progress.total > 0) {
    lines.push("Всё закрыто — можно закрывать спринт.");
  }

  return lines.join("\n");
}

/**
 * 6. Сдвиг срока у задачи, которая кого-то блокирует.
 * Сравниваем с прошлым состоянием (хранится в памяти процесса бота).
 */
export function buildDependencyAlerts(
  tasks: TaskWithRelations[],
  knownDueDates: Map<string, string | null>,
): { messages: string[]; next: Map<string, string | null> } {
  const next = new Map<string, string | null>();
  const messages: string[] = [];

  for (const task of tasks) {
    const previous = knownDueDates.get(task.id);
    next.set(task.id, task.dueDate);

    const changed = previous !== undefined && previous !== task.dueDate;
    if (changed && task.blocks.length > 0) {
      const from = previous ? formatDate(previous) : "без срока";
      const to = task.dueDate ? formatDate(task.dueDate) : "без срока";
      messages.push(
        `🔗 Срок задачи «${task.title}» изменился: ${from} → ${to}.\nОна блокирует: ${task.blocks
          .map((blocked) => blocked.title)
          .join(", ")}`,
      );
    }
  }

  return { messages, next };
}
