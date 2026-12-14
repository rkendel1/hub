/**
 * Today: your day (My Work's briefing), and what other people are waiting on you for: action items assigned to you
 * in meetings, and commitments assigned to you in workspaces. One page, one session; each list is what its module
 * lets you see. An action item becomes a task in one step (feltkit/workflows.ts), and says so afterwards.
 */
import { useState } from "react";
import { useMutation, useQueryState } from "@feltdb/feltkit/react";
import { Button, EmptyState, ErrorPanel, Loading } from "@stack-ui/react";
import { api } from "../../feltkit/_generated/api.js";
import { go } from "../routes";
import { paths } from "../../modules/canvas/shared/model";
import { Today as MyDay } from "../../modules/mywork/src/screens";

type Me = { id: string; name: string };

export function Today({ onError, onAsk }: { me: Me; onError: (e: unknown) => void; onAsk: (text: string) => void }) {
  return (
    <div className="hub-today">
      <div className="hub-mod-mywork">
        <MyDay onError={onError} onAsk={onAsk} />
      </div>
      <div className="hub-today-across">
        <ActionItems onError={onError} />
        <Commitments />
      </div>
    </div>
  );
}

function ActionItems({ onError }: { onError: (e: unknown) => void }) {
  const items = useQueryState(api.meetings_actions.list, { mine: true, status: "open" });
  const linked = useQueryState(api.workflows.myLinkedActionItems, {});
  const toTask = useMutation(api.workflows.actionItemToTask);
  const [busy, setBusy] = useState<string | null>(null);
  const done = new Set(linked.data ?? []);
  return (
    <section className="hub-section" data-block="action-items">
      <header className="hub-section-head">
        <h2>Action items from meetings</h2>
        <Button variant="ghost" size="sm" label="All meetings" onClick={() => go("/meetings")} />
      </header>
      {items.error ? (
        <ErrorPanel title="Couldn't load your action items" message={items.error.message} />
      ) : !items.data ? (
        <Loading what="Loading action items" />
      ) : items.data.length === 0 ? (
        <EmptyState headingLevel={3} title="Nothing assigned to you" body="Action items assigned to you in a meeting appear here." />
      ) : (
        <ul className="hub-list">
          {items.data.map((i) => (
            <li key={i.id} data-action-item={i.id}>
              <span className="hub-list-text">{i.text}</span>
              {i.dueAt ? <span className="hub-list-meta">due {new Date(i.dueAt).toLocaleDateString()}</span> : null}
              {done.has(i.id) ? (
                <Button variant="ghost" size="sm" label="In your tasks" onClick={() => go("/tasks")} attrs={{ "data-testid": "in-tasks" }} />
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  label="Add to my tasks"
                  busy={busy === i.id}
                  onClick={() => {
                    setBusy(i.id);
                    void toTask({ actionItemId: i.id }).catch(onError).finally(() => setBusy(null));
                  }}
                  attrs={{ "data-testid": "to-task" }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Commitments() {
  const mine = useQueryState(api.canvas_continuity.assignedToMe, { limit: 20 });
  return (
    <section className="hub-section" data-block="commitments">
      <header className="hub-section-head">
        <h2>Commitments in workspaces</h2>
        <Button variant="ghost" size="sm" label="All workspaces" onClick={() => go("/canvas")} />
      </header>
      {mine.error ? (
        <ErrorPanel title="Couldn't load your commitments" message={mine.error.message} />
      ) : !mine.data ? (
        <Loading what="Loading commitments" />
      ) : mine.data.items.length === 0 ? (
        <EmptyState headingLevel={3} title="Nothing assigned to you" body="Commitments assigned to you in a workspace appear here." />
      ) : (
        <ul className="hub-list">
          {mine.data.items.map(({ workspace, commitment }) => (
            <li key={commitment.rid} data-commitment={commitment.rid}>
              <a href={paths.commitment(workspace.rid, commitment.rid)} onClick={(e) => (e.preventDefault(), go(paths.commitment(workspace.rid, commitment.rid)))}>
                {commitment.title}
              </a>
              <span className="hub-list-meta">
                {workspace.name} · {commitment.status.replace("_", " ")}
                {commitment.dueDate ? ` · due ${commitment.dueDate}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
