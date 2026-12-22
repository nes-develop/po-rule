/** Вкладки приложения — вынесены отдельно, чтобы поиск мог на них переключать. */
export type Tab =
  | "board"
  | "sprints"
  | "stories"
  | "releases"
  | "goals"
  | "notes"
  | "meetings"
  | "report"
  | "settings"
  | "about";
