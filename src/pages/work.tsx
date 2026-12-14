/**
 * Work: your tasks (My Work), the commitments assigned to you (Canvas) and your meeting action items (Meetings), with
 * the changes each product allows you to make. "Track in My Work" turns a commitment or action item into a My Work
 * task: two products, each acting on its own rules; the source is written into the task's notes, as text, because
 * My Work has no field for another product's reference.
 */
import { useState } from "react";
import { Button, EmptyState, PageHeader, Select, TextField } from "@stack-ui/react";
import { useHub, useRead } from "../hub";
import { ChangeResult, OutcomeView, ProductGate, Section, describeChange, formatDate, type ChangeNotice } from "../ui";
import type { ActionItem, AssignedCommitment, Task } from "../types";

export function Work() {
  // One shared counter: a change in one block (a new task from a commitment) refreshes the task list.
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  return (
    <>
      <PageHeader title="Work" description="Your tasks, commitments and action items, wherever they live." />
      <Section title="Tasks" product="My Work" attrs={{ "data-block": "tasks" }}>
        <ProductGate id="mywork" what="your tasks">
          <Tasks version={version} onChange={bump} />
        </ProductGate>
      </Section>
      <Section title="Commitments assigned to you" product="Canvas" attrs={{ "data-block": "commitments" }}>
        <ProductGate id="canvas" what="your commitments">
          <Commitments onTracked={bump} />
        </ProductGate>
      </Section>
      <Section title="Action items assigned to you" product="Meetings" attrs={{ "data-block": "actions" }}>
        <ProductGate id="meetings" what="your action items">
          <ActionItems onTracked={bump} />
        </ProductGate>
      </Section>
    </>
  );
}

function Tasks({ version, onChange }: { version: number; onChange(): void }) {
  const hub = useHub();
  const [status, setStatus] = useState<"open" | "done">("open");
  const { outcome, reload } = useRead<Task[]>("mywork", "tasks.list", { status }, String(version));
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<ChangeNotice>(null);

  const change = async (key: string, capability: string, input: Record<string, unknown>, done: string) => {
    setBusy(key);
    const result = await hub.call<Task>("mywork", capability, input, "change");
    setBusy(null);
    setNotice(describeChange(result, done));
    // Reload either way: after an unknown outcome the list shows what actually happened.
    onChange();
    return result.ok;
  };

  return (
    <>
      <form
        className="hub-inline-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          if (await change("create", "tasks.create", { title: title.trim() }, `Added "${title.trim()}" to My Work.`)) setTitle("");
        }}
      >
        <TextField label="New task" name="title" value={title} onChange={setTitle} attrs={{ "data-field": "new-task" }} />
        <Button type="submit" label="Add" busy={busy === "create"} attrs={{ "data-action": "add-task" }} />
        <Select label="Show" name="status" value={status} onChange={(v) => setStatus(v as "open" | "done")} options={[{ value: "open", label: "Open" }, { value: "done", label: "Done" }]} />
      </form>
      <ChangeResult notice={notice} />
      <OutcomeView outcome={outcome} what="your tasks" onRetry={reload}>
        {(tasks) =>
          tasks.length === 0 ? <EmptyState title={status === "open" ? "No open tasks" : "Nothing done yet"} /> : (
            <ul className="hub-list">
              {tasks.map((t) => (
                <li key={t.id} data-task={t.id} data-status={t.status}>
                  <span>
                    {t.title}
                    {t.notes ? <span className="hub-meta hub-notes">{t.notes}</span> : null}
                  </span>
                  <span className="hub-row-actions">
                    {t.due ? <span className="hub-meta">due {t.due}</span> : null}
                    {t.status === "open" ? (
                      <Button size="sm" variant="secondary" label="Done" busy={busy === t.id} onClick={() => void change(t.id, "tasks.complete", { id: t.id }, `Marked "${t.title}" done.`)} attrs={{ "data-action": "complete" }} />
                    ) : (
                      <Button size="sm" variant="ghost" label="Reopen" busy={busy === t.id} onClick={() => void change(t.id, "tasks.reopen", { id: t.id }, `Reopened "${t.title}".`)} attrs={{ "data-action": "reopen" }} />
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </OutcomeView>
    </>
  );
}

/** Create a My Work task from something in another product, if you are signed in to My Work. */
function useTrack(onTracked: () => void) {
  const hub = useHub();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<ChangeNotice>(null);
  const signedIn = hub.session("mywork").state === "signed-in";
  const track = async (key: string, title: string, source: string) => {
    setBusy(key);
    const result = await hub.call<Task>("mywork", "tasks.create", { title: title.slice(0, 200), notes: `Tracked from ${source} via Boundry Hub.` }, "change");
    setBusy(null);
    setNotice(describeChange(result, `Tracked in My Work: "${title.slice(0, 80)}".`));
    onTracked();
  };
  return { busy, notice, track, signedIn };
}

const COMMITMENT_STATUSES = ["open", "in_progress", "blocked", "completed", "cancelled"] as const;

function Commitments({ onTracked }: { onTracked(): void }) {
  const hub = useHub();
  const { outcome, reload } = useRead<{ items: AssignedCommitment[] }>("canvas", "commitment.assignedtome", { limit: 50 });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<ChangeNotice>(null);
  const tracker = useTrack(onTracked);

  const setStatus = async (c: AssignedCommitment["commitment"], status: string) => {
    setBusy(c.rid);
    // The revision we saw: if someone changed it since, Canvas refuses (conflict) rather than overwrite.
    const result = await hub.call("canvas", "commitment.status", { rid: c.rid, baseRevision: c.revision, status }, "change");
    setBusy(null);
    setNotice(describeChange(result, `"${c.title}" is now ${status.replace("_", " ")}.`));
    reload();
  };

  return (
    <>
      <ChangeResult notice={notice} />
      <ChangeResult notice={tracker.notice} />
      <OutcomeView outcome={outcome} what="your commitments" onRetry={reload}>
        {(v) =>
          v.items.length === 0 ? <EmptyState title="Nothing assigned to you" /> : (
            <ul className="hub-list">
              {v.items.map(({ workspace, commitment: c }) => (
                <li key={c.rid} data-commitment={c.rid} data-status={c.status}>
                  <span>
                    {c.title}
                    <span className="hub-meta">{workspace.name}{c.dueDate ? ` · due ${c.dueDate}` : ""}</span>
                  </span>
                  <span className="hub-row-actions">
                    <Select
                      label="Status"
                      name={`status-${c.rid}`}
                      value={c.status}
                      disabled={busy === c.rid}
                      onChange={(s) => void setStatus(c, s)}
                      options={COMMITMENT_STATUSES.map((s) => ({ value: s, label: s.replace("_", " ") }))}
                      attrs={{ "data-action": "commitment-status" }}
                    />
                    {tracker.signedIn ? (
                      <Button size="sm" variant="ghost" label="Track in My Work" busy={tracker.busy === c.rid} onClick={() => void tracker.track(c.rid, c.title, `Canvas commitment "${c.title}" in ${workspace.name} (${c.rid})`)} attrs={{ "data-action": "track" }} />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </OutcomeView>
    </>
  );
}

function ActionItems({ onTracked }: { onTracked(): void }) {
  const hub = useHub();
  const { outcome, reload } = useRead<ActionItem[]>("meetings", "actions.list", { mine: true, status: "open" });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<ChangeNotice>(null);
  const tracker = useTrack(onTracked);
  const done = async (a: ActionItem) => {
    setBusy(a.id);
    const result = await hub.call("meetings", "actions.update", { id: a.id, status: "done" }, "change");
    setBusy(null);
    setNotice(describeChange(result, `Marked "${a.text.slice(0, 80)}" done in Meetings.`));
    reload();
  };
  return (
    <>
      <ChangeResult notice={notice} />
      <ChangeResult notice={tracker.notice} />
      <OutcomeView outcome={outcome} what="your action items" onRetry={reload}>
        {(list) =>
          list.length === 0 ? <EmptyState title="No open action items" /> : (
            <ul className="hub-list">
              {list.map((a) => (
                <li key={a.id} data-action-item={a.id}>
                  <span>
                    {a.text}
                    <span className="hub-meta">from {a.createdByName}{a.dueAt ? ` · due ${formatDate(a.dueAt)}` : ""}</span>
                  </span>
                  <span className="hub-row-actions">
                    <Button size="sm" variant="secondary" label="Done" busy={busy === a.id} onClick={() => void done(a)} attrs={{ "data-action": "complete" }} />
                    {tracker.signedIn ? (
                      <Button size="sm" variant="ghost" label="Track in My Work" busy={tracker.busy === a.id} onClick={() => void tracker.track(a.id, a.text, `Meetings action item (${a.id})`)} attrs={{ "data-action": "track" }} />
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </OutcomeView>
    </>
  );
}
