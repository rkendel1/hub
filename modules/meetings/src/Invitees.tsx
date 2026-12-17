/**
 * Who a meeting invites: people of the workspace, by name or e-mail address, and the organization's agents, from a list.
 * The value is what the server takes (meetings_meetings.create / update `invited`): principal ids, or addresses the
 * server resolves against the workspace's members (feltkit/meetings.ts resolveInvitees). Nothing is decided here: an
 * address no member has, or an agent the organization has not registered, is refused or ignored by the server.
 */
import { useState, type KeyboardEvent } from "react";
import { useQueryState } from "@feltdb/feltkit/react";
import { api } from "../../../feltkit/_generated/api.js";

type Person = { id: string; name: string; email: string | null };
type Agent = { principalId: string; name: string; status: string };

/** Split typed text into entries: commas, semicolons, spaces and new lines separate them. */
export function entriesOf(text: string): string[] {
  return text.split(/[\s,;]+/u).map((x) => x.trim()).filter(Boolean);
}

/** Add entries to a list, keeping the first spelling of each (case-insensitive for addresses). */
export function addEntries(list: readonly string[], more: readonly string[]): string[] {
  const seen = new Set(list.map((x) => x.toLowerCase()));
  const out = [...list];
  for (const x of more) if (!seen.has(x.toLowerCase())) (seen.add(x.toLowerCase()), out.push(x));
  return out;
}

export function Invitees({ value, onChange, idPrefix }: { value: string[]; onChange: (next: string[]) => void; idPrefix: string }) {
  const people = useQueryState(api.meetings_meetings.invitees);
  const agents = useQueryState(api.meetings_orgagents.list);
  const [text, setText] = useState("");
  const [agent, setAgent] = useState("");
  const known: Person[] = people.data ?? [];
  const active: Agent[] = ((agents.data ?? []) as Agent[]).filter((a) => a.status === "active");
  const label = (entry: string) => {
    const p = known.find((x) => x.id === entry || x.email?.toLowerCase() === entry.toLowerCase());
    if (p) return p.email && p.name !== p.email ? `${p.name} <${p.email}>` : p.name;
    const a = (agents.data ?? []).find((x: Agent) => x.principalId === entry);
    return a ? `${a.name} (agent)` : entry;
  };
  // A pick from the suggestions arrives as the person's address (or id when the directory has none).
  const commit = () => {
    const typed = entriesOf(text);
    if (typed.length) onChange(addEntries(value, typed));
    setText("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commit();
    } else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
  };
  return (
    <div className="stack invitees">
      <label className="field">
        <span>Invite people (name or e-mail address)</span>
        <input
          id={`${idPrefix}-people`}
          value={text}
          list={`${idPrefix}-people-list`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKey}
          onBlur={commit}
          placeholder="grace@example.com"
          autoComplete="off"
          aria-describedby={`${idPrefix}-people-hint`}
        />
        <datalist id={`${idPrefix}-people-list`}>
          {known.map((p) => <option key={p.id} value={p.email ?? p.id}>{p.name}</option>)}
        </datalist>
        <span id={`${idPrefix}-people-hint`} className="small-text muted">People in this workspace. Someone new joins the workspace first (Workspaces → Invite people).</span>
      </label>
      <label className="field">
        <span>Invite an agent</span>
        <span className="row-actions">
          <select id={`${idPrefix}-agent`} value={agent} onChange={(e) => setAgent(e.target.value)} disabled={!active.length}>
            <option value="">{active.length ? "Choose an agent…" : agents.data ? "No agents registered yet" : "Loading agents…"}</option>
            {active.filter((a) => !value.includes(a.principalId)).map((a) => <option key={a.principalId} value={a.principalId}>{a.name}</option>)}
          </select>
          <button type="button" className="secondary small" disabled={!agent} onClick={() => (onChange(addEntries(value, [agent])), setAgent(""))}>Add</button>
        </span>
        {agents.data && !active.length && <span className="small-text muted">An administrator registers the organization's agents in a meeting's Agents panel.</span>}
      </label>
      {value.length > 0 && (
        <ul className="plain row-actions" aria-label="Invited">
          {value.map((v) => (
            <li key={v} className="badge">
              {label(v)}{" "}
              <button type="button" className="ghost tiny" aria-label={`Remove ${label(v)}`} onClick={() => onChange(value.filter((x) => x !== v))}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
