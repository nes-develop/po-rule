import { Bot } from "grammy";

/**
 * Каркас Telegram-бота. Полноценные уведомления — на итерации 4.
 * Пока проверяем, что бот запускается и отвечает на /start.
 */
const token = process.env.BOT_TOKEN;

if (!token) {
  console.log(
    "BOT_TOKEN не задан. Скопируй bot/.env.example в bot/.env и вставь токен от @BotFather — бот запустится после этого.",
  );
  process.exit(0);
}

const bot = new Bot(token);

bot.command("start", (ctx) =>
  ctx.reply("PO-панель на связи. Уведомления подключим на итерации 4."),
);

bot.start();
console.log("Бот запущен");
