/** Home: what needs you today, gathered from each product as you, each block labelled with where it came from. */
import { Button, EmptyState, PageHeader, StatusIndicator } from "@stack-ui/react";
import type { ProductId } from "../../shared/products";
import { useHub, useRead } from "../hub";
import { OutcomeView, ProductGate, Section, formatDate } from "../ui";
import type { ActionItem, AssignedCommitment, Briefing, Meeting } from "../types";

export function Home() {
  return (
    <>
      <PageHeader title="Today" description="What needs you across Boundry. Each product decides what you can see and do." />
      <Connections />
      <div className="hub-grid">
        <Section title="Your day" product="My Work" attrs={{ "data-block": "briefing" }}>
          <ProductGate id="mywork" what="your day">
            <BriefingBlock />
          </ProductGate>
        </Section>
        <Section title="Meetings" product="Meetings" attrs={{ "data-block": "meetings" }}>
          <ProductGate id="meetings" what="your meetings">
            <MeetingsBlock />
          </ProductGate>
        </Section>
        <Section title="Assigned to you" product="Canvas" attrs={{ "data-block": "commitments" }}>
          <ProductGate id="canvas" what="your commitments">
            <CommitmentsBlock />
          </ProductGate>
        </Section>
        <Section title="Action items" product="Meetings" attrs={{ "data-block": "actions" }}>
          <ProductGate id="meetings" what="your action items">
            <ActionItemsBlock />
          </ProductGate>
        </Section>
      </div>
    </>
  );
}

const STATE_LABEL: Record<string, { tone: "positive" | "attention" | "neutral" | "unknown" | "critical"; label: string }> = {
  "signed-in": { tone: "positive", label: "Signed in" },
  "signed-out": { tone: "attention", label: "Not signed in" },
  unreachable: { tone: "critical", label: "Not reachable from Hub" },
  "not-configured": { tone: "neutral", label: "Not available in Hub" },
  checking: { tone: "unknown", label: "Checking" },
};

/** Where you stand in each product: signed in (as whom), or what to do. */
export function Connections() {
  const hub = useHub();
  if (!hub.config) return null;
  return (
    <ul className="hub-connections" aria-label="Products">
      {hub.config.products.map((p) => {
        const s = hub.session(p.id);
        const label = STATE_LABEL[s.state]!;
        return (
          <li key={p.id} data-product={p.id} data-state={s.state}>
            <span className="hub-connection-name">{p.name}</span>
            <StatusIndicator tone={label.tone} label={s.state === "signed-in" ? `${label.label} as ${s.principal.displayName ?? s.principal.email ?? s.principal.id}` : label.label} />
            {s.state === "signed-out" ? (
              <Button size="sm" variant="ghost" label={hub.connecting === p.id ? "Waiting…" : "Sign in"} busy={hub.connecting === p.id} onClick={() => hub.connect(p.id as ProductId)} attrs={{ "data-connect": p.id }} />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function BriefingBlock() {
  const { outcome, reload } = useRead<Briefing>("mywork", "briefing.today", {});
  return (
    <OutcomeView outcome={outcome} what="your day" onRetry={reload}>
      {(b) => {
        const items = [...b.overdue.map((t) => ({ t, tag: "Overdue" })), ...b.dueToday.map((t) => ({ t, tag: "Today" })), ...b.focus.filter((f) => ![...b.overdue, ...b.dueToday].some((x) => x.id === f.id)).map((t) => ({ t, tag: "Focus" }))];
        return (
          <>
            {items.length === 0 ? <EmptyState title="Nothing due today" body={`${b.upcoming.length} coming up.`} /> : (
              <ul className="hub-list">
                {items.slice(0, 8).map(({ t, tag }) => (
                  <li key={`${tag}-${t.id}`} data-task={t.id}>
                    <span>{t.title}</span>
                    <span className="hub-meta">{tag}{t.due ? ` · due ${t.due}` : ""}</span>
                  </li>
                ))}
              </ul>
            )}
            {b.attention.pendingApprovals > 0 ? <p className="hub-meta">{b.attention.pendingApprovals} action(s) wait for your approval in My Work.</p> : null}
          </>
        );
      }}
    </OutcomeView>
  );
}

function MeetingsBlock() {
  const { outcome, reload } = useRead<Meeting[]>("meetings", "meetings.list", {});
  return (
    <OutcomeView outcome={outcome} what="your meetings" onRetry={reload}>
      {(list) =>
        list.length === 0 ? <EmptyState title="No meetings" /> : (
          <ul className="hub-list">
            {list.slice(0, 6).map((m) => (
              <li key={m.id} data-meeting={m.id}>
                <span>{m.title}</span>
                <span className="hub-meta">{m.live ? "Live now" : m.scheduledFor ? formatDate(m.scheduledFor) : "Not scheduled"} · host {m.hostName}</span>
              </li>
            ))}
          </ul>
        )
      }
    </OutcomeView>
  );
}

function CommitmentsBlock() {
  const { outcome, reload } = useRead<{ items: AssignedCommitment[] }>("canvas", "commitment.assignedtome", { limit: 20 });
  return (
    <OutcomeView outcome={outcome} what="your commitments" onRetry={reload}>
      {(v) =>
        v.items.length === 0 ? <EmptyState title="Nothing assigned to you" /> : (
          <ul className="hub-list">
            {v.items.slice(0, 8).map(({ workspace, commitment }) => (
              <li key={commitment.rid} data-commitment={commitment.rid}>
                <span>{commitment.title}</span>
                <span className="hub-meta">{workspace.name} · {commitment.status.replace("_", " ")}{commitment.dueDate ? ` · due ${commitment.dueDate}` : ""}</span>
              </li>
            ))}
          </ul>
        )
      }
    </OutcomeView>
  );
}

function ActionItemsBlock() {
  const { outcome, reload } = useRead<ActionItem[]>("meetings", "actions.list", { mine: true, status: "open" });
  return (
    <OutcomeView outcome={outcome} what="your action items" onRetry={reload}>
      {(list) =>
        list.length === 0 ? <EmptyState title="No open action items" /> : (
          <ul className="hub-list">
            {list.slice(0, 8).map((a) => (
              <li key={a.id} data-action-item={a.id}>
                <span>{a.text}</span>
                <span className="hub-meta">from {a.createdByName}{a.dueAt ? ` · due ${formatDate(a.dueAt)}` : ""}</span>
              </li>
            ))}
          </ul>
        )
      }
    </OutcomeView>
  );
}
