import { useEffect, useState, type FormEvent } from "react";
import type { TeamMember } from "@shared";
import { api } from "../api";

/** Справочник команды: владельцы фаз Story. Живёт на странице настроек. */
export default function TeamSection() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      setTeam(await api.listTeam());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, []);

  async function addMember(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      await api.createTeamMember({ name: name.trim(), role: role.trim() || null });
      setName("");
      setRole("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  function startEdit(member: TeamMember) {
    setEditingId(member.id);
    setEditName(member.name);
    setEditRole(member.role ?? "");
  }

  async function saveEdit(member: TeamMember) {
    try {
      await api.updateTeamMember(member.id, {
        name: editName.trim(),
        role: editRole.trim() || null,
      });
      setEditingId(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function removeMember(member: TeamMember) {
    if (!window.confirm(`Удалить «${member.name}» из справочника команды?`)) return;
    try {
      await api.deleteTeamMember(member.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <section className="card team-section">
      <h3 className="settings-section">Команда</h3>
      <p className="muted">
        Владельцы фаз Story выбираются из этого списка. Позже по нему же будет
        строиться Гант «по людям».
      </p>

      {error && <p className="status status-error">{error}</p>}
      {loading && <p className="muted">Загружаю команду…</p>}

      {!loading && team.length === 0 && (
        <p className="muted">В справочнике пока никого нет.</p>
      )}

      {team.length > 0 && (
        <div className="team-list">
          {team.map((member) =>
            editingId === member.id ? (
              <div key={member.id} className="team-row team-row-edit">
                <input
                  value={editName}
                  onChange={(event) => setEditName(event.target.value)}
                  aria-label="Имя"
                  required
                />
                <input
                  value={editRole}
                  onChange={(event) => setEditRole(event.target.value)}
                  placeholder="Роль"
                  aria-label="Роль"
                />
                <button
                  className="btn btn-small"
                  onClick={() => void saveEdit(member)}
                  disabled={!editName.trim()}
                >
                  Сохранить
                </button>
                <button
                  className="btn btn-secondary btn-small"
                  onClick={() => setEditingId(null)}
                >
                  Отмена
                </button>
              </div>
            ) : (
              <div key={member.id} className="team-row">
                <span className="team-name">{member.name}</span>
                <span className="muted">{member.role ?? "без роли"}</span>
                <button
                  className="icon-btn"
                  title="Редактировать"
                  onClick={() => startEdit(member)}
                >
                  ✎
                </button>
                <button
                  className="icon-btn danger"
                  title="Удалить"
                  onClick={() => void removeMember(member)}
                >
                  ✕
                </button>
              </div>
            ),
          )}
        </div>
      )}

      <form className="team-add-form" onSubmit={addMember}>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Имя"
          aria-label="Имя нового участника"
          required
        />
        <input
          value={role}
          onChange={(event) => setRole(event.target.value)}
          placeholder="Роль (например, аналитик)"
          aria-label="Роль нового участника"
        />
        <button type="submit" className="btn btn-small" disabled={!name.trim()}>
          + Добавить
        </button>
      </form>
    </section>
  );
}
