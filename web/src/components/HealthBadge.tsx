import { useEffect, useState } from "react";
import { api } from "../api";

/** Маленький индикатор в шапке: живой ли API и база. */
export default function HealthBadge() {
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then((data) => {
        if (!cancelled) setStatus(data.status === "ok" && data.db === "ok" ? "ok" : "error");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const label =
    status === "loading" ? "Проверяю API…" : status === "ok" ? "API работает" : "API недоступен";

  return (
    <span className={`health health-${status}`}>
      <span className="health-dot" />
      {label}
    </span>
  );
}
