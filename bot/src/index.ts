import { Bot } from "grammy";
import {
  buildDailyReport,
  buildDailySummary,
  buildGoalsReport,
  buildWeeklyReport,
  calcReleaseReadiness,
  extractHashtags,
  getMeetingType,
  TASK_STATUS_LABELS,
} from "@po-panel/shared";
import { api } from "./api";
import { buildDigest, buildReleaseRisks, localDate, parseDailyDateArg } from "./messages";
import { createState, runTick } from "./scheduler";

const token = process.env.BOT_TOKEN;
const chatId = process.env.CHAT_ID;

if (!token) {
  console.log(
    "BOT_TOKEN не задан. Скопируй bot/.env.example в bot/.env и вставь токен от @BotFather.",
  );
  process.exit(0);
}

const bot = new Bot(token);

const HELP = [
  "PO-панель на связи.",
  "",
  "Команды:",
  "/digest — сводка на сегодня",
  "/daily [ДД.ММ.ГГГГ] — дейли на дату (без даты — сегодня): вчерашние встречи, задачи из них и что обсудить",
  "/meeting [#тип] + текст — сохранить встречу (можно многострочно)",
  "/report — недельный отчёт для руководителя кластера",
  "/goals — отчёт по целям",
  "/releases — риски релизов",
  "/status — краткий статус по задачам",
  "/chatid — ID этого чата (для CHAT_ID в bot/.env)",
  "",
  "Любой обычный текст (не команда) сохраняется как заметка —",
  "потом из её строк на вкладке «Заметки» можно сделать задачи.",
  "",
  "Встречи сохраняются на вкладке «Встречи» (разделы «Дейли», «Активные», «Архив»).",
  "Хэштеги-типы встреч: #дейли, #планирование, #груминг,",
  "#синк-аналитиков, #синк-кластера. Остальные хэштеги (#релиз) — обычные теги.",
  "Пример: /meeting #груминг",
  "Обсудили бэклог",
  "Разбить эпик на задачи",
  "Без хэштега встреча останется без типа — тег можно добавить в панели кнопкой ✎.",
].join("\n");

function autoTitle(prefix: string, now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${prefix} ${pad(now.getDate())}.${pad(now.getMonth() + 1)} ${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
}

bot.command("start", (ctx) => ctx.reply(HELP));
bot.command("help", (ctx) => ctx.reply(HELP));
bot.command("chatid", (ctx) => ctx.reply(`ID этого чата: ${ctx.chat.id}`));

bot.command("digest", async (ctx) => {
  const [sprints, tasks] = await Promise.all([api.sprints(), api.tasks()]);
  await ctx.reply(buildDigest({ sprints, tasks, now: new Date() }));
});

bot.command("daily", async (ctx) => {
  const dateKey = parseDailyDateArg(ctx.match ?? "", new Date());
  if (!dateKey) {
    await ctx.reply(
      "Не понял дату. Формат: /daily 18.12.2026, /daily 18.12 или /daily 2026-12-18. Без даты — сегодня (встречи за вчера).",
    );
    return;
  }
  const [notes, tasks] = await Promise.all([api.notes(), api.tasks()]);
  const summary = buildDailySummary(notes, tasks, dateKey);
  await ctx.reply(buildDailyReport(summary));
});

bot.command("meeting", async (ctx) => {
  const text = (ctx.match ?? "").trim();
  if (text.length === 0) {
    await ctx.reply(
      "Напиши текст встречи после команды, например:\n/meeting #груминг\nОбсудили бэклог\nНужно уточнить сроки ПСИ",
    );
    return;
  }

  const { tags, body } = extractHashtags(text);
  const now = new Date();
  const title = autoTitle("Встреча", now);
  const meetingType = getMeetingType(tags);
  const tagLine = tags.length > 0 ? `Теги: ${tags.map((tag) => `#${tag}`).join(" ")}\n` : "";

  try {
    const note = await api.createNote({
      title,
      body,
      tags,
      kind: "meeting",
      meetingDate: localDate(now),
    });
    const lineCount = body.split("\n").filter((line) => line.trim()).length;
    await ctx.reply(
      `📅 Встреча «${note.title}» сохранена (${lineCount} строк).\n` +
        (meetingType ? `Тип: ${meetingType.label}.\n` : "") +
        tagLine +
        "Строки можно превратить в задачи на вкладке «Встречи», а утром пришлю её в «Дейли».",
    );
  } catch (error) {
    console.error("Не удалось сохранить встречу:", error);
    await ctx.reply("Не удалось сохранить встречу — проверь, запущен ли API.");
  }
});

bot.command("report", async (ctx) => {
  const [sprints, tasks, releases, goals] = await Promise.all([
    api.sprints(),
    api.tasks(),
    api.releases(),
    api.goals(),
  ]);
  await ctx.reply(buildWeeklyReport({ sprints, tasks, releases, goals }));
});

bot.command("goals", async (ctx) => {
  const goals = await api.goals();
  await ctx.reply(buildGoalsReport(goals));
});

bot.command("releases", async (ctx) => {
  const [releases, settings] = await Promise.all([api.releases(), api.settings()]);
  const text = buildReleaseRisks(releases, settings, new Date());
  await ctx.reply(text ?? "Рисков по релизам нет.");
});

bot.command("status", async (ctx) => {
  const [tasks, releases] = await Promise.all([api.tasks(), api.releases()]);
  const today = localDate(new Date());

  const counts = new Map<string, number>();
  for (const task of tasks) {
    counts.set(task.status, (counts.get(task.status) ?? 0) + 1);
  }

  const byStatus = Object.entries(TASK_STATUS_LABELS)
    .map(([status, label]) => `${label}: ${counts.get(status) ?? 0}`)
    .join("\n");

  const overdue = tasks.filter(
    (task) => task.status !== "done" && task.dueDate !== null && task.dueDate < today,
  ).length;

  const riskyReleases = releases.filter((release) => {
    if (release.status === "released" || release.status === "cancelled") return false;
    return calcReleaseReadiness(release).isAtRisk;
  }).length;

  await ctx.reply(
    [
      `Задач всего: ${tasks.length}`,
      byStatus,
      `Просрочено: ${overdue}`,
      `Релизов с риском: ${riskyReleases}`,
    ].join("\n"),
  );
});

// Любой текст вне команд сохраняем как заметку.
// Заголовок — дата и время, текст — полностью, построчно (каждая строка → задача).
bot.on("message:text", async (ctx) => {
  const text = ctx.message.text.trim();
  if (text.length === 0) return;

  const { tags, body } = extractHashtags(text);
  const title = autoTitle("Заметка", new Date());
  const tagLine = tags.length > 0 ? `Теги: ${tags.map((tag) => `#${tag}`).join(" ")}\n` : "";

  try {
    const note = await api.createNote({ title, body, tags });
    const lineCount = body.split("\n").filter((line) => line.trim()).length;
    await ctx.reply(
      `📝 Заметка «${note.title}» сохранена (${lineCount} строк).\n` +
        tagLine +
        "Открой вкладку «Заметки» в PO-панели — из строк можно делать задачи.",
    );
  } catch (error) {
    console.error("Не удалось сохранить заметку:", error);
    await ctx.reply("Не удалось сохранить заметку — проверь, запущен ли API.");
  }
});

void bot.start();
console.log("Бот запущен");

// Планировщик работает только когда известен чат для уведомлений.
if (chatId) {
  const state = createState();
  setInterval(() => {
    runTick(bot, chatId, state).catch((error) => {
      console.error("Ошибка планировщика:", error);
    });
  }, 60_000);
  console.log(`Планировщик запущен, уведомления в чат ${chatId}`);
} else {
  console.log(
    "CHAT_ID не задан — планировщик выключен. Напиши боту /chatid и добавь ID в bot/.env.",
  );
}
