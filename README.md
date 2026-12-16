# PO-панель

Внутренний инструмент Product Owner'а: задачи, спринты, релизы, цели и заметки.
Веб-интерфейс + API + Telegram-бот.

Бриф проекта и план итераций — в `BRIEF.md` (локальный файл, в git не попадает).

## Структура

```
open_code/
├── web/      # React + Vite + TypeScript
├── api/      # Fastify + TypeScript + Prisma (SQLite)
├── bot/      # Telegram-бот (grammY)
├── shared/   # общие типы и константы
└── BRIEF.md  # бриф (в .gitignore)
```

## Требования

- Node.js 22+
- npm 10+

## Первый запуск

```bash
npm install          # один раз, ставит зависимости всех воркспейсов
npm run db:migrate   # создаёт SQLite-базу и таблицы
```

## Запуск в разработке

Нужны два терминала:

**Терминал 1 — API** (порт 3000):

```bash
npm run dev:api
```

**Терминал 2 — веб** (порт 5173):

```bash
npm run dev:web
```

Открыть: http://localhost:5173

Веб обращается к API через прокси `/api` → `http://127.0.0.1:3000`.

Проверка API напрямую: http://127.0.0.1:3000/api/health

## Telegram-бот (позже)

```bash
cd bot
cp .env.example .env   # вписать BOT_TOKEN от @BotFather
npm run dev:bot        # из корня проекта
```

## Полезное

```bash
npm run typecheck    # проверка типов в api и web
npm run db:studio    # Prisma Studio — посмотреть данные в браузере
```

## Итерации

| # | Что | Статус |
|---|---|---|
| 0 | Каркас: структура, Fastify, React, Prisma, health-check | готово |
| 1 | Задачи и спринты, доска, зависимости | готово |
| 2 | Релизы, чек-лист, блокеры | готово |
| 3 | Цели и заметки | готово |
| 4 | Telegram-бот и уведомления | — |
