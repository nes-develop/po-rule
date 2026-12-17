import type { Bot } from "grammy";
import {
  buildDailyReport,
  buildDailySummary,
  buildWeeklyReport,
  localDateKey,
  shiftDateKey,
} from "@po-panel/shared";
import { api } from "./api";
import {
  buildBlockersAlert,
  buildDependencyAlerts,
  buildDigest,
  buildReleaseRisks,
  buildSprintSummary,
  localDate,
  weekdayIndex,
} from "./messages";

export interface SchedulerState {
  lastDigestDate: string | null;
  lastCheckinDate: string | null;
  /** `${дата}:${id задачи}` — чтобы не спамить одним и тем же блокером. */
  alertedBlockers: Set<string>;
  /** Прошлые сроки задач — для алертов о сдвиге блокирующих задач. */
  dueDates: Map<string, string | null>;
}

export function createState(): SchedulerState {
  return {
    lastDigestDate: null,
    lastCheckinDate: null,
    alertedBlockers: new Set(),
    dueDates: new Map(),
  };
}

async function send(bot: Bot, chatId: string, text: string): Promise<void> {
  try {
    await bot.api.sendMessage(chatId, text);
  } catch (error) {
    console.error("Не удалось отправить сообщение в Telegram:", error);
  }
}

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * Один "тик" планировщика. Вызывается раз в минуту.
 * Проверки идемпотентны: за день дайджест и чек-ин уходят один раз.
 */
export async function runTick(
  bot: Bot,
  chatId: string,
  state: SchedulerState,
): Promise<void> {
  const now = new Date();
  const today = localDate(now);
  const hhmm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

  const settings = await api.settings();
  const tasks = await api.tasks();

  // 2. Блокеры — проверяем каждый тик.
  const blockers = buildBlockersAlert(
    tasks,
    settings.blockerAlertHours,
    now,
    state.alertedBlockers,
    today,
  );
  if (blockers.text) {
    await send(bot, chatId, blockers.text);
    for (const id of blockers.ids) state.alertedBlockers.add(`${today}:${id}`);
  }

  // 6. Сдвиг срока у блокирующих задач.
  const dependencies = buildDependencyAlerts(tasks, state.dueDates);
  if (dependencies.messages.length > 0) {
    await send(bot, chatId, dependencies.messages.join("\n\n"));
  }
  state.dueDates = dependencies.next;

  // 1, 3, 4 — утренний блок в настроенное время.
  if (hhmm === settings.digestTime && state.lastDigestDate !== today) {
    state.lastDigestDate = today;

    const [sprints, releases, notes] = await Promise.all([
      api.sprints(),
      api.releases(),
      api.notes(),
    ]);

    await send(bot, chatId, buildDigest({ sprints, tasks, now }));

    // Утром собираем «Дейли» из вчерашних встреч — если они были.
    const yesterday = shiftDateKey(localDateKey(now), -1);
    const daily = buildDailySummary(notes, tasks, yesterday);
    if (daily.meetings.length > 0) {
      await send(bot, chatId, buildDailyReport(daily));
    }

    const risks = buildReleaseRisks(releases, settings, now);
    if (risks) await send(bot, chatId, risks);

    const endingSprint = sprints.find((sprint) => sprint.endDate === today);
    if (endingSprint) {
      const sprintTasks = tasks.filter((task) => task.sprintId === endingSprint.id);
      await send(bot, chatId, buildSprintSummary(endingSprint, sprintTasks, now));
    }
  }

  // 5. Еженедельный отчёт для руководителя кластера (по умолчанию — среда 12:00).
  if (
    weekdayIndex(now) === settings.goalsCheckinDay &&
    hhmm === settings.goalsCheckinTime &&
    state.lastCheckinDate !== today
  ) {
    state.lastCheckinDate = today;
    const [sprints, releases, goals] = await Promise.all([
      api.sprints(),
      api.releases(),
      api.goals(),
    ]);
    await send(
      bot,
      chatId,
      buildWeeklyReport({ sprints, tasks, releases, goals }, now),
    );
  }
}
