/** Shared pieces: what Hub shows when a product is not ready, and how an outcome reads. */
import type { ReactNode } from "react";
import { Alert, Button, ErrorPanel, Loading, StatusIndicator, Unavailable } from "@stack-ui/react";
import type { ProductId } from "../shared/products";
import { toneOf, type Outcome } from "../shared/outcome";
import { useHub } from "./hub";

/** Renders `children` only when you are signed in to the product; otherwise says why not and what to do. */
export function ProductGate({ id, children, what }: { id: ProductId; children: ReactNode; what?: string }) {
  const hub = useHub();
  const p = hub.product(id);
  const s = hub.session(id);
  const name = p?.name ?? id;
  const attrs = { "data-gate": id, "data-gate-state": s.state };
  if (!p || s.state === "checking") return <div {...{ "data-gate": id, "data-gate-state": "checking" }}><Loading what={`Checking ${name}`} /></div>;
  if (s.state === "not-configured") return <div {...attrs}><Unavailable title={`${name} is not available in Hub`} reason={s.reason} /></div>;
  if (s.state === "unreachable")
    return (
      <div {...attrs}>
        <Alert tone="attention" title={`Hub can't reach ${name}`} actions={<Button size="sm" variant="secondary" label="Try again" onClick={() => void hub.refresh(id)} />}>
          {name} did not answer Hub, or does not yet accept requests from Hub. Nothing was changed there.
        </Alert>
      </div>
    );
  if (s.state === "signed-out")
    return (
      <div {...attrs}>
        <Alert
          tone="info"
          title={`Sign in to ${name}${what ? ` to see ${what}` : ""}`}
          actions={<Button size="sm" variant="primary" busy={hub.connecting === id} label={hub.connecting === id ? "Waiting for sign-in…" : `Sign in to ${name}`} onClick={() => hub.connect(id)} attrs={{ "data-connect": id }} />}
        >
          {name} signs you in itself; Hub never sees your password or session.
        </Alert>
      </div>
    );
  return <div {...attrs}>{children}</div>;
}

/** A read's result: loading, the failure as the product reported it, or the content. */
export function OutcomeView<T>({ outcome, what, children, onRetry }: { outcome: Outcome<T> | null; what: string; children: (value: T) => ReactNode; onRetry?: () => void }) {
  if (!outcome) return <Loading what={`Loading ${what}`} />;
  if (!outcome.ok)
    return (
      <ErrorPanel
        title={`Couldn't load ${what}`}
        message={outcome.message}
        code={outcome.state}
        {...(outcome.requestId ? { requestId: outcome.requestId } : {})}
        {...(onRetry ? { onRetry } : {})}
        attrs={{ "data-outcome": outcome.state }}
      />
    );
  return <>{children(outcome.value)}</>;
}

export type ChangeNotice = { tone: "positive" | "critical" | "attention"; text: string; state: string } | null;

/** What a change did, in words that never claim more than the product confirmed. */
export function describeChange<T>(outcome: Outcome<T>, done: string): ChangeNotice {
  if (outcome.ok) return { tone: "positive", text: done, state: "done" };
  const prefix = outcome.state === "unknown" ? "Not confirmed" : "Not done";
  return { tone: toneOf(outcome.state), text: `${prefix}: ${outcome.message}`, state: outcome.state };
}

export function ChangeResult({ notice }: { notice: ChangeNotice }) {
  if (!notice) return null;
  return (
    <div className="hub-change" role="status" data-change={notice.state}>
      <StatusIndicator tone={notice.tone} label={notice.text} />
    </div>
  );
}

export function Section({ title, children, product, attrs }: { title: string; children: ReactNode; product?: string; attrs?: Record<string, string> }) {
  return (
    <section className="hub-section" {...(attrs ?? {})}>
      <header className="hub-section-head">
        <h2>{title}</h2>
        {product ? <span className="hub-source">from {product}</span> : null}
      </header>
      {children}
    </section>
  );
}

export function formatDate(value: number | string | undefined | null): string {
  if (value === undefined || value === null || value === "") return "";
  const d = typeof value === "number" ? new Date(value) : new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString(undefined, { dateStyle: "medium", ...(typeof value === "number" ? { timeStyle: "short" } : {}) });
}
