import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MEETING_TYPES,
  TASK_STATUS_LABELS,
  buildDailySummary,
  getMeetingDateKey,
  getMeetingType,
  localDateKey,
  normalizeTag,
  shiftDateKey,
  type Goal,
  type MeetingTypeKey,
  type Note,
  type Sprint,
  type TaskWithRelations,
} from "@shared";
import { api } from "../api";
import NoteCard from "../components/NoteCard";
import NoteForm from "../components/NoteForm";
import { formatDate } from "../utils/date";

type MeetingFilter = "all" | MeetingTypeKey | "other";

/** Вкладка «Встречи»: «Дейли», активные встречи с типами/тегами и архив. */
export default function MeetingsPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Открываем вкладку на актуальных встречах; «Дейли» — отдельный раздел за вчера.
  const [view, setView] = useState<"daily" | "active" | "archive">("active");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<MeetingFilter>("all");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  // Дата самого дейли: по умолчанию сегодня, внутри — встречи за вчера.
  const [dailyDate, setDailyDate] = useState(() => localDateKey(new Date()));
  const [formOpen, setFormOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);

  const load = useCallback(async () => {
    try {
      const [noteList, goalList, sprintList, taskList] = await Promise.all([
        api.listNotes(),
        api.listGoals(),
        api.listSprints(),
        api.listTasks(),
      ]);
      setNotes(noteList);
      setGoals(goalList);
      setSprints(sprintList);
      setTasks(taskList);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  async function convertLine(note: Note, lineIndex: number) {
    setError(null);
    try {
      const result = await api.convertNoteLine(note.id, lineIndex);
      setMessage(`Создана задача «${result.task.title}» — она уже на доске`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function removeNote(note: Note) {
    if (!window.confirm(`Удалить встречу «${note.title}»?`)) return;
    try {
      await api.deleteNote(note.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function toggleArchive(note: Note) {
    setError(null);
    try {
      await api.updateNote(note.id, { archived: !note.archived });
      setMessage(
        note.archived
          ? `Встреча «${note.title}» возвращена из архива`
          : `Встреча «${note.title}» перенесена в архив`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function openCreate() {
    setEditingNote(null);
    setFormOpen(true);
  }

  function openEdit(note: Note) {
    setEditingNote(note);
    setFormOpen(true);
  }

  function selectTag(tag: string) {
    // Из «Дейли» клик по тегу открывает активные встречи; из архива остаёмся в архиве.
    if (view === "daily") setView("active");
    setTypeFilter("all");
    setTagFilter((current) => (current === tag ? null : tag));
  }

  function chooseType(filter: MeetingFilter) {
    setTypeFilter(filter);
    setTagFilter(null);
  }

  const meetings = useMemo(
    () => notes.filter((note) => note.kind === "meeting"),
    [notes],
  );

  const daily = useMemo(
    () => buildDailySummary(notes, tasks, dailyDate),
    [notes, tasks, dailyDate],
  );

  const activeCount = meetings.filter((note) => !note.archived).length;
  const archiveCount = meetings.filter((note) => note.archived).length;
  const todayKey = localDateKey(new Date());
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const hasFilter =
    query.trim().length > 0 || typeFilter !== "all" || tagFilter !== null;

  function dateGroupLabel(dateKey: string): string {
    if (dateKey === todayKey) return `Сегодня · ${formatDate(dateKey)}`;
    if (dateKey === yesterdayKey) return `Вчера · ${formatDate(dateKey)}`;
    return formatDate(dateKey);
  }

  const filteredMeetings = meetings
    .filter((note) => (view === "archive" ? note.archived : !note.archived))
    .filter((note) => {
      if (typeFilter === "all") return true;
      const type = getMeetingType(note.tags);
      if (typeFilter === "other") return type === null;
      return type?.key === typeFilter;
    })
    .filter(
      (note) =>
        tagFilter === null ||
        note.tags.some((tag) => normalizeTag(tag) === normalizeTag(tagFilter)),
    )
    .filter((note) => {
      const q = query.trim().toLowerCase();
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.body.toLowerCase().includes(q) ||
        note.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });

  // Группируем по дате встречи (meetingDate): сегодняшние — сверху.
  const meetingDateGroups = new Map<string, Note[]>();
  for (const note of filteredMeetings) {
    const dateKey = getMeetingDateKey(note);
    const group = meetingDateGroups.get(dateKey);
    if (group) group.push(note);
    else meetingDateGroups.set(dateKey, [note]);
  }
  const groupedMeetings = [...meetingDateGroups.entries()].sort(([a], [b]) =>
    b.localeCompare(a),
  );

  return (
    <div className="page-section">
      <div className="toolbar">
        <h2>Встречи</h2>
        <div className="toolbar-right">
          <div className="segmented">
            <button
              className={view === "daily" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("daily")}
            >
              Дейли
            </button>
            <button
              className={view === "active" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("active")}
            >
              Активные ({activeCount})
            </button>
            <button
              className={view === "archive" ? "seg-btn seg-btn-active" : "seg-btn"}
              onClick={() => setView("archive")}
            >
              Архив ({archiveCount})
            </button>
          </div>
          <button className="btn" onClick={openCreate}>
            + Новая встреча
          </button>
        </div>
      </div>

      {error && <p className="status status-error">{error}</p>}
      {message && <p className="status status-ok">{message}</p>}
      {loading && <p className="muted">Загружаю встречи…</p>}

      {!loading && view === "daily" && (
        <section className="card daily-panel">
          <div className="card-head">
            <div>
              <h2>Дейли</h2>
              <p className="muted">
                Дейли на {formatDate(daily.date)} · встречи за{" "}
                {formatDate(daily.meetingsDate)}: что обсудили, какие задачи уже
                появились и что ещё осталось разобрать.
              </p>
            </div>
            <div className="daily-date-nav">
              <button
                className="btn btn-secondary btn-small"
                title="Предыдущий день"
                onClick={() => setDailyDate((date) => shiftDateKey(date, -1))}
              >
                ←
              </button>
              <input
                type="date"
                value={dailyDate}
                onChange={(event) => {
                  if (event.target.value) setDailyDate(event.target.value);
                }}
                aria-label="Дата дейли"
              />
              <button
                className="btn btn-secondary btn-small"
                title="Следующий день"
                onClick={() => setDailyDate((date) => shiftDateKey(date, 1))}
              >
                →
              </button>
              <button
                className="btn btn-secondary btn-small"
                onClick={() => setDailyDate(todayKey)}
              >
                Сегодня
              </button>
            </div>
          </div>

          <div className="daily-grid">
            <div>
              <h3 className="release-section-title">
                Встречи за {formatDate(daily.meetingsDate)} ({daily.meetings.length})
              </h3>
              {daily.meetings.length === 0 ? (
                <p className="muted">Вчера встреч не было.</p>
              ) : (
                <div className="daily-list">
                  {daily.meetings.map((meeting) => {
                    const type = getMeetingType(meeting.tags);
                    const bodyLines = meeting.body
                      .split("\n")
                      .map((line) => line.trim())
                      .filter((line) => line.length > 0);
                    return (
                      <div key={meeting.id} className="daily-meeting">
                        <div className="daily-meeting-head">
                          <strong>{meeting.title}</strong>
                          {type ? (
                            <span
                              className={`badge badge-meeting-type badge-meeting-${type.key}`}
                            >
                              {type.label}
                            </span>
                          ) : (
                            <span className="badge badge-meeting">Встреча</span>
                          )}
                          {meeting.archived && (
                            <span className="badge badge-muted">Архив</span>
                          )}
                        </div>
                        <span className="muted daily-meeting-time">
                          {new Date(meeting.createdAt).toLocaleTimeString("ru-RU", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {bodyLines.length === 0 ? (
                          <p className="muted">Текст пуст.</p>
                        ) : (
                          <ul className="daily-lines">
                            {bodyLines.map((line, index) => (
                              <li key={index}>{line}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h3 className="release-section-title">
                Задачи из встреч ({daily.tasks.length})
              </h3>
              {daily.tasks.length === 0 ? (
                <p className="muted">Задач из этих встреч пока нет.</p>
              ) : (
                <ul className="daily-lines daily-task-list">
                  {daily.tasks.map((task) => (
                    <li key={task.id}>
                      <span>{task.title}</span>
                      <span className="daily-task-meta">
                        <span className="badge badge-muted">
                          {TASK_STATUS_LABELS[task.status]}
                        </span>
                        {task.assignee && (
                          <span className="muted">{task.assignee}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h3 className="release-section-title">
                Что обсудить ({daily.discussion.length})
              </h3>
              {daily.discussion.length === 0 ? (
                <p className="muted">
                  {daily.meetings.length === 0
                    ? "Встреч не было — обсуждать нечего."
                    : "Все строки встреч разобраны в задачи."}
                </p>
              ) : (
                <ul className="daily-lines daily-discussion-list">
                  {daily.discussion.map((item) => {
                    const meeting = notes.find((note) => note.id === item.noteId);
                    return (
                      <li key={`${item.noteId}-${item.lineIndex}`}>
                        <div className="daily-discussion-row">
                          <span>{item.text}</span>
                          {meeting && (
                            <button
                              className="btn btn-secondary btn-small"
                              title="Создать задачу из этой строки"
                              onClick={() => void convertLine(meeting, item.lineIndex)}
                            >
                              → задача
                            </button>
                          )}
                        </div>
                        <span className="muted daily-discussion-source">
                          {item.noteTitle}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {!loading && view !== "daily" && (
        <>
          <div className="meetings-filters">
            <div className="filter-chips">
              <button
                className={
                  typeFilter === "all" ? "filter-chip filter-chip-active" : "filter-chip"
                }
                onClick={() => chooseType("all")}
              >
                Все
              </button>
              {MEETING_TYPES.map((type) => (
                <button
                  key={type.key}
                  className={
                    typeFilter === type.key
                      ? "filter-chip filter-chip-active"
                      : "filter-chip"
                  }
                  onClick={() => chooseType(type.key)}
                >
                  {type.label}
                </button>
              ))}
              <button
                className={
                  typeFilter === "other"
                    ? "filter-chip filter-chip-active"
                    : "filter-chip"
                }
                onClick={() => chooseType("other")}
              >
                Без типа
              </button>
            </div>
            <div className="meetings-filter-right">
              {tagFilter && (
                <button
                  className="badge badge-info badge-clickable badge-active"
                  title="Сбросить фильтр по тегу"
                  onClick={() => setTagFilter(null)}
                >
                  #{tagFilter} ×
                </button>
              )}
              <input
                className="search-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Поиск по названию, тексту или тегу…"
              />
            </div>
          </div>

          {filteredMeetings.length === 0 && (
            <div className="empty">
              {view === "archive" ? (
                <p>
                  {hasFilter
                    ? "В архиве по текущему фильтру ничего не найдено."
                    : "Архив встреч пуст. Сюда попадают встречи, которые не нужны сейчас."}
                </p>
              ) : activeCount === 0 && !hasFilter ? (
                <p>
                  Активных встреч нет. Загляни в «Архив» или создай новую встречу.
                </p>
              ) : meetings.length === 0 ? (
                <>
                  <p>
                    Встреч пока нет. Отправь боту <code>/meeting</code> с текстом
                    встречи или создай вручную.
                  </p>
                  <button className="btn" onClick={openCreate}>
                    + Новая встреча
                  </button>
                </>
              ) : (
                <p>По текущему фильтру ничего не найдено.</p>
              )}
            </div>
          )}

          {groupedMeetings.map(([dateKey, groupNotes]) => (
            <div key={dateKey} className="meeting-date-group">
              <h3 className="meeting-date-title">
                {dateGroupLabel(dateKey)}
                <span className="muted"> · {groupNotes.length}</span>
              </h3>
              {groupNotes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  goals={goals}
                  sprints={sprints}
                  tasks={tasks}
                  onConvertLine={(target, lineIndex) => void convertLine(target, lineIndex)}
                  onToggleArchive={(target) => void toggleArchive(target)}
                  onEdit={openEdit}
                  onDelete={(target) => void removeNote(target)}
                  activeTag={tagFilter}
                  onTagClick={selectTag}
                />
              ))}
            </div>
          ))}
        </>
      )}

      {formOpen && (
        <NoteForm
          note={editingNote}
          kind="meeting"
          goals={goals}
          sprints={sprints}
          tasks={tasks}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            void load();
            if (!editingNote) setView("active");
          }}
        />
      )}
    </div>
  );
}
