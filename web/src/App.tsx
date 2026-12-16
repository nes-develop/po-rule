import { useState } from "react";
import { PROJECT_NAME } from "@shared";
import BoardPage from "./pages/BoardPage";
import SprintsPage from "./pages/SprintsPage";
import ReleasesPage from "./pages/ReleasesPage";
import GoalsPage from "./pages/GoalsPage";
import NotesPage from "./pages/NotesPage";
import SettingsPage from "./pages/SettingsPage";
import AboutPage from "./pages/AboutPage";
import HealthBadge from "./components/HealthBadge";

type Tab = "board" | "sprints" | "releases" | "goals" | "notes" | "settings" | "about";

const TABS: { id: Tab; label: string }[] = [
  { id: "board", label: "Доска" },
  { id: "sprints", label: "Спринты" },
  { id: "releases", label: "Релизы" },
  { id: "goals", label: "Цели" },
  { id: "notes", label: "Заметки" },
  { id: "settings", label: "Настройки" },
  { id: "about", label: "О проекте" },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("board");

  return (
    <div className="page">
      <header className="header">
        <div>
          <h1>{PROJECT_NAME}</h1>
          <p className="subtitle">
            Задачи, спринты, релизы, цели и заметки — в одном месте
          </p>
        </div>
        <HealthBadge />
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
      {tab === "releases" && <ReleasesPage />}
      {tab === "goals" && <GoalsPage />}
      {tab === "notes" && <NotesPage />}
      {tab === "settings" && <SettingsPage />}
      {tab === "about" && <AboutPage />}
    </div>
  );
}
