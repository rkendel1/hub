/**
 * Calling a product as the signed-in person.
 *
 * The browser sends the product's own HttpOnly session cookie (credentials: "include"); Hub never sees or stores it.
 * State-changing calls carry the product's CSRF token, which the product hands to Hub's origin only because the
 * product names Hub among its trusted origins. Only two routes are used, both opened to Hub by the product:
 *   GET  <origin>/api/session                who you are there (and the CSRF token)
 *   POST <origin>/api/capability/<name>      a capability the product declares, run with your own permissions
 * Nothing is logged: no token, cookie, or request content.
 */
import { classifyNoResponse, classifyResponse, type Effect, type Outcome } from "../shared/outcome";

export interface Principal {
  id: string;
  displayName?: string;
  email?: string;
  roles?: string[];
}

export type SessionState =
  | { state: "checking" }
  | { state: "not-configured"; reason: string }
  | { state: "unreachable" }
  | { state: "signed-out" }
  | { state: "signed-in"; principal: Principal; tenant: { id: string; name?: string } | null; csrf: string | null };

const TIMEOUT_MS = 15_000;

async function request(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, credentials: "include", mode: "cors", cache: "no-store", redirect: "error", signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function readSession(origin: string): Promise<SessionState> {
  let response: Response;
  try {
    response = await request(`${origin}/api/session`, { method: "GET", headers: { accept: "application/json" } });
  } catch {
    return { state: "unreachable" };
  }
  if (!response.ok) return { state: "unreachable" };
  const body = (await response.json().catch(() => null)) as { principal?: Principal | null; csrf?: string; tenant?: unknown } | null;
  if (!body?.principal) return { state: "signed-out" };
  const tenant = body.tenant && typeof body.tenant === "object" ? (body.tenant as { id: string; name?: string }) : null;
  return { state: "signed-in", principal: body.principal, tenant, csrf: typeof body.csrf === "string" ? body.csrf : null };
}

/**
 * Invoke a product capability as the person. `effect` says whether the call can change anything: a change that gets
 * no clear answer is reported as unknown, never as failed or done.
 */
export async function invoke<T>(origin: string, csrf: string | null, capability: string, input: Record<string, unknown>, effect: Effect): Promise<Outcome<T>> {
  if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/.test(capability)) throw new Error(`Not a capability name: ${capability}`);
  let response: Response;
  try {
    response = await request(`${origin}/api/capability/${capability}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", ...(csrf ? { "x-feltkit-csrf": csrf } : {}) },
      body: JSON.stringify({ input }),
    });
  } catch {
    return classifyNoResponse<T>(effect);
  }
  const body = await response.json().catch(() => null);
  return classifyResponse<T>(response.status, body, response.headers.get("retry-after"), effect);
}
