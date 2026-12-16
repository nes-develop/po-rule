import { ITERATIONS } from "@shared";

/** Вкладка "О проекте": план итераций. */
export default function AboutPage() {
  return (
    <section className="card">
      <h2>План итераций</h2>
      <ol className="iterations">
        {ITERATIONS.map((iteration) => (
          <li
            key={iteration.id}
            className={iteration.done ? "iteration iteration-done" : "iteration"}
          >
            <span className="iteration-num">{iteration.id}</span>
            <div className="iteration-body">
              <strong>{iteration.title}</strong>
              <span className="muted">{iteration.description}</span>
            </div>
            <span className={`badge ${iteration.done ? "badge-ok" : "badge-muted"}`}>
              {iteration.done ? "готово" : "впереди"}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
