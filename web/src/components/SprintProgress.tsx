import { calcSprintProgress, type Sprint, type Task } from "@shared";

interface SprintProgressProps {
  sprint: Sprint;
  tasks: Pick<Task, "status">[];
}

/** Прогресс спринта: факт против ожидаемого + индикатор "выбиваемся". */
export default function SprintProgress({ sprint, tasks }: SprintProgressProps) {
  const progress = calcSprintProgress(sprint, tasks);

  let badgeClass = "badge badge-ok";
  let badgeText = "Идём в графике";
  if (progress.phase === "upcoming") {
    badgeClass = "badge badge-muted";
    badgeText = "Ещё не начался";
  } else if (progress.phase === "finished") {
    if (progress.isBehind) {
      badgeClass = "badge badge-error";
      badgeText = "Завершён с долгом";
    } else {
      badgeClass = "badge badge-ok";
      badgeText = "Завершён";
    }
  } else if (progress.isBehind) {
    badgeClass = "badge badge-error";
    badgeText = `Выбиваемся: −${Math.abs(progress.deviation)} п.п.`;
  }

  return (
    <div className="sprint-progress">
      <div className="sprint-progress-head">
        <div>
          <strong>
            {progress.actualPercent}% · {progress.done} из {progress.total} задач
          </strong>
          <span className="muted">
            {" "}
            · ожидается {progress.expectedPercent}% · порог {sprint.deviationThreshold} п.п.
          </span>
        </div>
        <span className={badgeClass}>{badgeText}</span>
      </div>
      <div className="progress-bar" title="Заполнение — факт, чёрточка — ожидаемый прогресс">
        <div className="progress-fill" style={{ width: `${progress.actualPercent}%` }} />
        <div className="progress-expected" style={{ left: `${progress.expectedPercent}%` }} />
      </div>
    </div>
  );
}
