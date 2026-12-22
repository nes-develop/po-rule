import { useCallback, useState } from "react";
import { PROJECT_NAME } from "@shared";
import BoardPage from "./pages/BoardPage";
import SprintsPage from "./pages/SprintsPage";
import StoriesPage from "./pages/StoriesPage";
import ReleasesPage from "./pages/ReleasesPage";
import GoalsPage from "./pages/GoalsPage";
import NotesPage from "./pages/NotesPage";
import MeetingsPage from "./pages/MeetingsPage";
import ReportPage from "./pages/ReportPage";
import SettingsPage from "./pages/SettingsPage";
import AboutPage from "./pages/AboutPage";
import HealthBadge from "./components/HealthBadge";
import GlobalSearch from "./components/GlobalSearch";
import type { Tab } from "./navigation";

const TABS: { id: Tab; label: string }[] = [
  { id: "board", label: "Доска" },
  { id: "sprints", label: "Спринты" },
  { id: "stories", label: "Story" },
  { id: "releases", label: "Релизы" },
  { id: "goals", label: "Цели" },
  { id: "notes", label: "Заметки" },
  { id: "meetings", label: "Встречи" },
  { id: "report", label: "Отчёт" },
  { id: "settings", label: "Настройки" },
  { id: "about", label: "О проекте" },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("board");
  const [releaseFocusId, setReleaseFocusId] = useState<string | null>(null);
  const [storyFocusId, setStoryFocusId] = useState<string | null>(null);

  const openRelease = useCallback((releaseId: string) => {
    setReleaseFocusId(releaseId);
    setTab("releases");
  }, []);

  const clearReleaseFocus = useCallback(() => setReleaseFocusId(null), []);

  const openStory = useCallback((storyId: string) => {
    setStoryFocusId(storyId);
    setTab("stories");
  }, []);

  const clearStoryFocus = useCallback(() => setStoryFocusId(null), []);

  return (
    <div className="page">
      <header className="header">
        <div>
          <h1>{PROJECT_NAME}</h1>
          <p className="subtitle">
            Задачи, спринты, Story, релизы, цели, заметки и встречи — в одном месте
          </p>
        </div>
        <div className="header-right">
          <GlobalSearch onNavigate={setTab} />
          <HealthBadge />
        </div>
      </header>

      <nav className="tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            className={item.id === tab ? "tab tab-active" : "tab"}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {tab === "board" && <BoardPage />}
      {tab === "sprints" && <SprintsPage />}
      {tab === "stories" && (
        <StoriesPage
          onOpenRelease={openRelease}
          focusStoryId={storyFocusId}
          onFocusHandled={clearStoryFocus}
        />
      )}
      {tab === "releases" && (
        <ReleasesPage
          focusReleaseId={releaseFocusId}
          onFocusHandled={clearReleaseFocus}
          onOpenStory={openStory}
        />
      )}
      {tab === "goals" && <GoalsPage />}
      {tab === "notes" && <NotesPage />}
      {tab === "meetings" && <MeetingsPage />}
      {tab === "report" && <ReportPage />}
      {tab === "settings" && <SettingsPage />}
      {tab === "about" && <AboutPage />}
    </div>
  );
}
