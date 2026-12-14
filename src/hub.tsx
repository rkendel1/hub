/**
 * Hub's state in the page: where the products are (from Hub's server), and whether you are signed in to each (from
 * each product). Nothing here is stored: a reload asks the products again.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ConfiguredProduct, ProductId } from "../shared/products";
import type { Effect, Outcome } from "../shared/outcome";
import { invoke, readSession, type SessionState } from "./client";

interface HubValue {
  config: { products: ConfiguredProduct[]; production: boolean } | null;
  configError: string | null;
  product(id: ProductId): ConfiguredProduct | undefined;
  session(id: ProductId): SessionState;
  refresh(id: ProductId): Promise<SessionState>;
  /** Open the product's own sign-in, then watch for the session to appear. */
  connect(id: ProductId): void;
  connecting: ProductId | null;
  call<T>(id: ProductId, capability: string, input: Record<string, unknown>, effect: Effect): Promise<Outcome<T>>;
}

const HubContext = createContext<HubValue | null>(null);

export function useHub(): HubValue {
  const value = useContext(HubContext);
  if (!value) throw new Error("useHub outside HubProvider");
  return value;
}

async function loadConfig(): Promise<{ products: ConfiguredProduct[]; production: boolean }> {
  const response = await fetch("/api/query/config:get", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ args: {} }) });
  const body = (await response.json()) as { ok?: boolean; value?: { products: ConfiguredProduct[]; production: boolean }; error?: { message?: string } };
  if (!response.ok || !body.ok || !body.value) throw new Error(body.error?.message ?? `Hub's configuration did not load (${response.status}).`);
  return body.value;
}

const CONNECT_WATCH_MS = 3 * 60_000;

export function HubProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<HubValue["config"]>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Partial<Record<ProductId, SessionState>>>({});
  const [connecting, setConnecting] = useState<ProductId | null>(null);
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;

  useEffect(() => {
    loadConfig().then(setConfig, (e: Error) => setConfigError(e.message));
  }, []);

  const product = useCallback((id: ProductId) => config?.products.find((p) => p.id === id), [config]);

  const refresh = useCallback(
    async (id: ProductId): Promise<SessionState> => {
      const p = config?.products.find((x) => x.id === id);
      let next: SessionState;
      if (!p) next = { state: "checking" };
      else if (!p.origin) next = { state: "not-configured", reason: p.problem ?? "Not configured." };
      else if (p.access !== "session") next = { state: "not-configured", reason: "Hub cannot act in this product yet: it has its own accounts on another site." };
      else next = await readSession(p.origin);
      setSessions((s) => ({ ...s, [id]: next }));
      return next;
    },
    [config],
  );

  useEffect(() => {
    if (!config) return;
    for (const p of config.products) void refresh(p.id);
  }, [config, refresh]);

  // Coming back to the tab (after signing in to a product elsewhere): ask again.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !config) return;
      for (const p of config.products) if (sessionsRef.current[p.id]?.state !== "signed-in") void refresh(p.id);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [config, refresh]);

  const connect = useCallback(
    (id: ProductId) => {
      const p = config?.products.find((x) => x.id === id);
      if (!p?.origin) return;
      // The product's own page signs you in (its single sign-on continues on its own). Hub receives no credential:
      // it only asks the product, afterwards, whether you are signed in.
      window.open(`${p.origin}/`, `hub-signin-${id}`, "popup,width=560,height=720");
      setConnecting(id);
      const started = Date.now();
      const tick = async () => {
        const state = await refresh(id);
        if (state.state === "signed-in" || Date.now() - started > CONNECT_WATCH_MS) return setConnecting((c) => (c === id ? null : c));
        setTimeout(tick, 2000);
      };
      setTimeout(tick, 2000);
    },
    [config, refresh],
  );

  const call = useCallback(
    async <T,>(id: ProductId, capability: string, input: Record<string, unknown>, effect: Effect): Promise<Outcome<T>> => {
      const p = config?.products.find((x) => x.id === id);
      const s = sessionsRef.current[id];
      if (!p?.origin || s?.state !== "signed-in") return { ok: false, requestId: null, state: "signed-out", message: `Sign in to ${p?.name ?? id} first.` };
      let outcome = await invoke<T>(p.origin, s.csrf, capability, input, effect);
      if (!outcome.ok && outcome.state === "forbidden" && outcome.csrf) {
        // Refused for its CSRF token (the product's session rotated): nothing ran, so one retry with a fresh token is safe.
        const fresh = await refresh(id);
        if (fresh.state === "signed-in") outcome = await invoke<T>(p.origin, fresh.csrf, capability, input, effect);
      }
      if (!outcome.ok && outcome.state === "signed-out") void refresh(id);
      return outcome;
    },
    [config, refresh],
  );

  const value = useMemo<HubValue>(
    () => ({ config, configError, product, session: (id) => sessions[id] ?? { state: "checking" }, refresh, connect, connecting, call }),
    [config, configError, product, sessions, refresh, connect, connecting, call],
  );
  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}

/** A read from a product, re-run when the session or `key` changes. */
export function useRead<T>(id: ProductId, capability: string, input: Record<string, unknown>, key = ""): { outcome: Outcome<T> | null; reload(): void } {
  const hub = useHub();
  const signedIn = hub.session(id).state === "signed-in";
  const [outcome, setOutcome] = useState<Outcome<T> | null>(null);
  const [n, setN] = useState(0);
  const inputKey = JSON.stringify(input);
  useEffect(() => {
    if (!signedIn) return setOutcome(null);
    let live = true;
    setOutcome(null);
    hub.call<T>(id, capability, JSON.parse(inputKey), "read").then((o) => live && setOutcome(o));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, id, capability, inputKey, key, n]);
  return { outcome, reload: () => setN((x) => x + 1) };
}
