/** Ask, Knowledge, Governance, Applications, Connections and Settings. */
import { useState } from "react";
import { Alert, Button, EmptyState, MetadataList, PageHeader, Select, StatusIndicator, TextField, Unavailable } from "@stack-ui/react";
import { useHub, useRead } from "../hub";
import { ChangeResult, OutcomeView, ProductGate, Section, describeChange, formatDate, type ChangeNotice } from "../ui";
import { Connections as ConnectionStrip } from "./home";
import type { ActionRecord, ConnectedCapability, DocumentItem, EveWork, Meeting, MeetingDecision, Memory, Project } from "../types";

/* ---------------------------------------------------------------- Ask */

interface Message { id: string; role: "user" | "assistant"; text: string; seq: number }

export function Ask() {
  return (
    <>
      <PageHeader title="Ask" description="Ask your assistant to do things for you. It acts only on what you can do." />
      <Section title="Your assistant" product="My Work" attrs={{ "data-block": "assistant" }}>
        <ProductGate id="mywork" what="your assistant">
          <Assistant />
        </ProductGate>
      </Section>
      <Section title="Org EVE" product="Org EVE" attrs={{ "data-block": "eve-ask" }}>
        <Unavailable
          status="unsupported"
          title="Asking Org EVE from Hub is not available yet"
          reason="Org EVE declares no capability that lets a person start or continue a conversation; its conversations are only in Org EVE itself. Hub will offer it once Org EVE publishes one."
        />
      </Section>
    </>
  );
}

function Assistant() {
  const hub = useHub();
  const [text, setText] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<ChangeNotice>(null);
  const { outcome } = useRead<Message[]>("mywork", "conversations.messages", conversationId ? { conversationId } : { conversationId: "" }, String(busy));
  return (
    <>
      {conversationId ? (
        <OutcomeView outcome={outcome} what="the conversation">
          {(messages) => (
            <ol className="hub-conversation">
              {[...messages].sort((a, b) => a.seq - b.seq).map((m) => (
                <li key={m.id} data-role={m.role}>
                  <strong>{m.role === "user" ? "You" : "Assistant"}</strong> {m.text}
                </li>
              ))}
            </ol>
          )}
        </OutcomeView>
      ) : null}
      <form
        className="hub-inline-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          setBusy(true);
          const result = await hub.call<{ conversationId: string }>("mywork", "assistant.send", { text: text.trim(), ...(conversationId ? { conversationId } : {}) }, "change");
          setBusy(false);
          setNotice(result.ok ? null : describeChange(result, ""));
          if (result.ok) {
            setConversationId(result.value.conversationId);
            setText("");
          }
        }}
      >
        <TextField label="Message" name="message" value={text} onChange={setText} attrs={{ "data-field": "message" }} />
        <Button type="submit" label="Send" busy={busy} attrs={{ "data-action": "send" }} />
      </form>
      <ChangeResult notice={notice} />
    </>
  );
}

/* ---------------------------------------------------------------- Knowledge */

export function Knowledge() {
  return (
    <>
      <PageHeader title="Knowledge" description="What you have saved and what your assistant remembers." />
      <ProductGate id="mywork" what="your knowledge">
        <KnowledgeBlocks />
      </ProductGate>
      <Section title="Organization knowledge" product="Org EVE">
        <Unavailable status="unsupported" title="Not available in Hub yet" reason="Org EVE's knowledge is readable only by connected applications, not by people through a declared capability." />
      </Section>
    </>
  );
}

function KnowledgeBlocks() {
  const memories = useRead<Memory[]>("mywork", "memory.list", {});
  const projects = useRead<Array<Project & { open: number; done: number }>>("mywork", "projects.list", {});
  const documents = useRead<DocumentItem[]>("mywork", "documents.list", {});
  return (
    <div className="hub-grid">
      <Section title="Memory" product="My Work" attrs={{ "data-block": "memory" }}>
        <OutcomeView outcome={memories.outcome} what="memory" onRetry={memories.reload}>
          {(list) => list.length === 0 ? <EmptyState title="Nothing remembered yet" /> : (
            <ul className="hub-list">
              {list.slice(0, 30).map((m) => (
                <li key={m.id}><span>{m.content}</span><StatusIndicator tone={m.status === "confirmed" ? "positive" : "attention"} label={m.status} /></li>
              ))}
            </ul>
          )}
        </OutcomeView>
      </Section>
      <Section title="Projects" product="My Work" attrs={{ "data-block": "projects" }}>
        <OutcomeView outcome={projects.outcome} what="projects" onRetry={projects.reload}>
          {(list) => list.length === 0 ? <EmptyState title="No projects" /> : (
            <ul className="hub-list">{list.map((p) => <li key={p.id}><span>{p.name}</span><span className="hub-meta">{p.status} · {p.open} open, {p.done} done</span></li>)}</ul>
          )}
        </OutcomeView>
      </Section>
      <Section title="Documents" product="My Work" attrs={{ "data-block": "documents" }}>
        <OutcomeView outcome={documents.outcome} what="documents" onRetry={documents.reload}>
          {(list) => list.length === 0 ? <EmptyState title="No documents" /> : (
            <ul className="hub-list">{list.map((d) => <li key={d.id}><span>{d.name}</span><span className="hub-meta">{formatDate(d.createdAt)}</span></li>)}</ul>
          )}
        </OutcomeView>
      </Section>
    </div>
  );
}

/* ---------------------------------------------------------------- Governance */

export function Governance() {
  return (
    <>
      <PageHeader title="Governance" description="Decisions waiting for a person, and the record of what was done on your behalf." />
      <Section title="Meeting decisions" product="Meetings" attrs={{ "data-block": "meeting-decisions" }}>
        <ProductGate id="meetings" what="meeting decisions">
          <MeetingDecisions />
        </ProductGate>
      </Section>
      <Section title="What your assistant did" product="My Work" attrs={{ "data-block": "activity" }}>
        <ProductGate id="mywork" what="your assistant's activity">
          <AssistantActivity />
        </ProductGate>
      </Section>
      <Section title="Cross-application work" product="Org EVE" attrs={{ "data-block": "eve-work" }}>
        <ProductGate id="eve" what="the organization's cross-application work">
          <EveWorkList />
        </ProductGate>
      </Section>
      <Section title="Approvals and policies" product="Org EVE">
        <Unavailable status="unsupported" title="Approve in Org EVE for now" reason="Org EVE's approvals, policies and decision log are not declared as capabilities, so Hub cannot show or decide them. Approving stays in Org EVE, where the approver rules are enforced." />
      </Section>
    </>
  );
}

function MeetingDecisions() {
  const hub = useHub();
  const meetings = useRead<Meeting[]>("meetings", "meetings.list", {});
  const [code, setCode] = useState<string>("");
  const [version, setVersion] = useState(0);
  const decisions = useRead<MeetingDecision[]>("meetings", "decisions.list", { code }, `${code}:${version}`);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<ChangeNotice>(null);
  return (
    <OutcomeView outcome={meetings.outcome} what="your meetings" onRetry={meetings.reload}>
      {(list) => list.length === 0 ? <EmptyState title="No meetings" /> : (
        <>
          <Select label="Meeting" name="meeting" value={code} onChange={setCode} options={[{ value: "", label: "Choose a meeting" }, ...list.map((m) => ({ value: m.code, label: m.title }))]} attrs={{ "data-field": "meeting" }} />
          <ChangeResult notice={notice} />
          {code ? (
            <OutcomeView outcome={decisions.outcome} what="decisions" onRetry={decisions.reload}>
              {(ds) => ds.length === 0 ? <EmptyState title="No decisions recorded" /> : (
                <ul className="hub-list">
                  {ds.map((d) => {
                    const status = d.status ?? "decided";
                    return (
                      <li key={d.id} data-decision={d.id} data-status={status}>
                        <span>{d.text}<span className="hub-meta">{status === "proposed" ? `proposed by ${d.madeByName}` : status === "decided" ? `decided${d.decidedByName ? ` by ${d.decidedByName}` : ""}` : "superseded"}</span></span>
                        {status === "proposed" ? (
                          <Button size="sm" label="Confirm" busy={busy === d.id} attrs={{ "data-action": "confirm" }} onClick={async () => {
                            setBusy(d.id);
                            const r = await hub.call("meetings", "decisions.confirm", { id: d.id }, "change");
                            setBusy(null);
                            setNotice(describeChange(r, "Decision confirmed in Meetings."));
                            setVersion((v) => v + 1);
                          }} />
                        ) : <StatusIndicator tone={status === "decided" ? "positive" : "neutral"} label={status} />}
                      </li>
                    );
                  })}
                </ul>
              )}
            </OutcomeView>
          ) : null}
        </>
      )}
    </OutcomeView>
  );
}

function AssistantActivity() {
  const { outcome, reload } = useRead<ActionRecord[]>("mywork", "actions.list", { limit: 30 });
  return (
    <OutcomeView outcome={outcome} what="activity" onRetry={reload}>
      {(list) => list.length === 0 ? <EmptyState title="Nothing yet" /> : (
        <>
          {list.some((a) => a.status === "proposed") ? <Alert tone="attention">Some actions wait for your approval. Approve them in My Work.</Alert> : null}
          <ul className="hub-list">
            {list.map((a) => (
              <li key={a.id} data-record={a.id}>
                <span>{a.summary}</span>
                <StatusIndicator tone={a.status === "succeeded" ? "positive" : a.status === "proposed" ? "attention" : a.status === "failed" ? "critical" : "neutral"} label={a.status} />
              </li>
            ))}
          </ul>
        </>
      )}
    </OutcomeView>
  );
}

function EveWorkList() {
  const { outcome, reload } = useRead<EveWork[]>("eve", "eve.work.list", {});
  return (
    <OutcomeView outcome={outcome} what="cross-application work" onRetry={reload}>
      {(list) => list.length === 0 ? <EmptyState title="No cross-application work" /> : (
        <ul className="hub-list">{list.map((w) => <li key={w.id}><span>{w.title}</span><span className="hub-meta">{w.status} · {formatDate(w.updatedAt)}</span></li>)}</ul>
      )}
    </OutcomeView>
  );
}

/* ---------------------------------------------------------------- Applications */

export function Applications() {
  const hub = useHub();
  const ab = hub.product("appboundry");
  return (
    <>
      <PageHeader title="Applications" description="Your organization's applications: catalog, access and lifecycle." />
      <Unavailable
        status="unsupported"
        title="Applications are not in Hub yet"
        reason="AppBoundry keeps its own accounts on its own site, so Hub cannot act there as you. Catalog, access requests and lifecycle stay in AppBoundry until it accepts the same sign-in as the other products."
        attrs={{ "data-block": "applications" }}
      >
        {ab?.origin ? <p><a href={ab.origin} target="_blank" rel="noopener noreferrer">Open AppBoundry</a> (a separate product, with its own sign-in).</p> : null}
      </Unavailable>
    </>
  );
}

/* ---------------------------------------------------------------- Connections */

export function ConnectionsPage() {
  return (
    <>
      <PageHeader title="Connections" description="Your sign-in to each product, and the applications connected to your organization's agent." />
      <ConnectionStrip />
      <Section title="Applications connected to Org EVE" product="Org EVE" attrs={{ "data-block": "eve-apps" }}>
        <ProductGate id="eve" what="connected applications">
          <EveApps />
        </ProductGate>
      </Section>
      <Section title="Your accounts (Gmail, Calendar)" product="My Work">
        <Unavailable status="unsupported" title="Manage these in My Work" reason="My Work's account connections are not declared as capabilities, so Hub cannot list or change them." />
      </Section>
    </>
  );
}

function EveApps() {
  const { outcome, reload } = useRead<ConnectedCapability[]>("eve", "eve.apps.catalog", {});
  return (
    <OutcomeView outcome={outcome} what="connected applications" onRetry={reload}>
      {(list) => list.length === 0 ? <EmptyState title="No connected applications" /> : (
        <ul className="hub-list">{list.map((c) => <li key={`${c.connection}/${c.capability}`}><span>{c.application}: {c.title}</span><StatusIndicator tone={c.available ? "positive" : "neutral"} label={c.available ? `available · ${c.policy}` : "unavailable"} /></li>)}</ul>
      )}
    </OutcomeView>
  );
}

/* ---------------------------------------------------------------- Settings */

export function Settings() {
  const hub = useHub();
  return (
    <>
      <PageHeader title="Settings" description="Hub keeps no account of its own. You are signed in to each product separately, as that product knows you." />
      <ul className="hub-settings-list">
        {hub.config?.products.map((p) => {
          const s = hub.session(p.id);
          return (
            <li key={p.id} data-product={p.id}>
              <h3>{p.name}</h3>
              <MetadataList
                items={[
                  { label: "Owns", value: p.owns },
                  { label: "Address", value: p.origin ?? p.problem ?? "Not configured" },
                  { label: "You", value: s.state === "signed-in" ? `${s.principal.displayName ?? s.principal.id}${s.principal.email ? ` (${s.principal.email})` : ""}` : s.state.replace("-", " ") },
                  ...(s.state === "signed-in" && s.tenant ? [{ label: "Organization", value: s.tenant.name ?? s.tenant.id }] : []),
                ]}
              />
              {s.state === "signed-in" && p.origin ? <p className="hub-meta">To sign out of {p.name}, sign out in <a href={p.origin} target="_blank" rel="noopener noreferrer">{p.name}</a>: Hub cannot end another product's session.</p> : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
