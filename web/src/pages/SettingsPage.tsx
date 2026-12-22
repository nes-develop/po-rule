import { useEffect, useState, type FormEvent } from "react";
import {
  DEFAULT_SETTINGS,
  WEEKDAY_LABELS,
  type AppSettings,
} from "@shared";
import { api } from "../api";
import TeamSection from "../components/TeamSection";

/** Настройки приложения: уведомления бота и шаблон чек-листа релиза. */
export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [checklistText, setChecklistText] = useState(
    DEFAULT_SETTINGS.defaultReleaseChecklist.join("\n"),
  );
  const [storyPhasesText, setStoryPhasesText] = useState(
    DEFAULT_SETTINGS.storyPhases.join("\n"),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .getSettings()
      .then((data) => {
        if (cancelled) return;
        setSettings(data);
        setChecklistText(data.defaultReleaseChecklist.join("\n"));
        setStoryPhasesText(data.storyPhases.join("\n"));
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);

    const checklist = checklistText
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    const storyPhases = storyPhasesText
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (checklist.length === 0) {
      setError("Шаблон чек-листа не может быть пустым");
      setSaving(false);
      return;
    }
    if (storyPhases.length === 0) {
      setError("Шаблон фаз Story не может быть пустым");
      setSaving(false);
      return;
    }

    try {
      const updated = await api.saveSettings({
        ...settings,
        defaultReleaseChecklist: checklist,
        storyPhases,
      });
      setSettings(updated);
      setChecklistText(updated.defaultReleaseChecklist.join("\n"));
      setStoryPhasesText(updated.storyPhases.join("\n"));
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-section">
      <div className="toolbar">
        <h2>Настройки</h2>
      </div>

      {error && <p className="status status-error">{error}</p>}
      {saved && <p className="status status-ok">Настройки сохранены</p>}
      {loading && <p className="muted">Загружаю настройки…</p>}

      {!loading && (
        <form className="form card" onSubmit={handleSubmit}>
          <h3 className="settings-section">Уведомления в Telegram</h3>

          <div className="form-row">
            <label className="field">
              <span>Время утреннего дайджеста</span>
              <input
                type="time"
                value={settings.digestTime}
                onChange={(event) =>
                  setSettings({ ...settings, digestTime: event.target.value })
                }
                required
              />
            </label>

            <label className="field">
              <span>Порог алерта о блокере, часов</span>
              <input
                type="number"
                min={1}
                max={168}
                value={settings.blockerAlertHours}
                onChange={(event) =>
                  setSettings({ ...settings, blockerAlertHours: Number(event.target.value) })
                }
                required
              />
            </label>
          </div>

          <h3 className="settings-section">Еженедельный отчёт для руководителя кластера</h3>
          <p className="muted">
            Отправляется в Telegram в выбранный день и время, а также доступен на
            вкладке «Отчёт» с кнопкой копирования.
          </p>

          <div className="form-row">
            <label className="field">
              <span>День недели</span>
              <select
                value={settings.goalsCheckinDay}
                onChange={(event) =>
                  setSettings({ ...settings, goalsCheckinDay: Number(event.target.value) })
                }
              >
                {WEEKDAY_LABELS.map((label, index) => (
                  <option key={label} value={index + 1}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Время</span>
              <input
                type="time"
                value={settings.goalsCheckinTime}
                onChange={(event) =>
                  setSettings({ ...settings, goalsCheckinTime: event.target.value })
                }
                required
              />
            </label>
          </div>

          <h3 className="settings-section">Релизы</h3>

          <label className="field">
            <span>За сколько дней предупреждать о риске релиза</span>
            <input
              type="number"
              min={1}
              max={30}
              value={settings.releaseRiskDays}
              onChange={(event) =>
                setSettings({ ...settings, releaseRiskDays: Number(event.target.value) })
              }
              required
            />
            <small className="muted">
              По умолчанию 7 дней — НТ отдаём за неделю. За 2 дня до релиза бот напомнит
              повторно, если чек-лист всё ещё не закрыт.
            </small>
          </label>

          <label className="field">
            <span>Шаблон чек-листа нового релиза (по одному пункту на строку)</span>
            <textarea
              value={checklistText}
              onChange={(event) => setChecklistText(event.target.value)}
              rows={7}
            />
            <small className="muted">
              Уже созданные релизы не меняются — шаблон применяется только к новым.
            </small>
          </label>

          <h3 className="settings-section">Story</h3>

          <label className="field">
            <span>Шаблон фаз новой Story (по одной фазе на строку)</span>
            <textarea
              value={storyPhasesText}
              onChange={(event) => setStoryPhasesText(event.target.value)}
              rows={4}
            />
            <small className="muted">
              По умолчанию: Аналитика → Разработка → Тестирование. Уже созданные
              Story не меняются.
            </small>
          </label>

          <div className="form-actions">
            <button type="submit" className="btn" disabled={saving}>
              {saving ? "Сохраняю…" : "Сохранить настройки"}
            </button>
          </div>
        </form>
      )}

      {!loading && <TeamSection />}
    </div>
  );
}
