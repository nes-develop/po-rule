/** Сегодняшняя дата в локальном часовом поясе как YYYY-MM-DD. */
export function todayStr(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** YYYY-MM-DD → DD.MM.YYYY (для показа пользователю). */
export function formatDate(date: string): string {
  const [year, month, day] = date.split("-");
  return year && month && day ? `${day}.${month}.${year}` : date;
}
