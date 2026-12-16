import { useState } from "react";
import { PROJECT_NAME } from "@shared";
import BoardPage from "./pages/BoardPage";
import SprintsPage from "./pages/SprintsPage";
import AboutPage from "./pages/AboutPage";
import HealthBadge from "./components/HealthBadge";

type Tab = "board" | "sprints" | "about";

const TABS: { id: Tab; label: string }[] = [
  { id: "board", label: "Доска" },
  { id: "sprints", label: "Спринты" },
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
      {tab === "about" && <AboutPage />}
    </div>
  );
}
