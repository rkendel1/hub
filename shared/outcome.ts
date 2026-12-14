/**
 * What happened when Hub asked a product to do something, in terms a person can act on.
 *
 * Hub never reports more than the product said. A read that got no answer is "unreachable". A change that got no
 * answer is "unknown": it may have happened, and Hub does not guess. Only a product's own success answer is "done".
 */

export type Failure =
  | { state: "signed-out"; message: string }
  | { state: "forbidden"; message: string; csrf: boolean }
  | { state: "not-found"; message: string }
  | { state: "invalid"; message: string }
  | { state: "conflict"; message: string }
  | { state: "rate-limited"; message: string; retryAfterSeconds: number | null }
  | { state: "unavailable"; message: string }
  | { state: "unreachable"; message: string }
  | { state: "unknown"; message: string }
  | { state: "failed"; message: string };

export type Outcome<T> = { ok: true; value: T; requestId: string | null } | ({ ok: false; requestId: string | null } & Failure);

export type Effect = "read" | "change";

interface ErrorBody {
  error?: { code?: unknown; message?: unknown; hint?: unknown };
  requestId?: unknown;
}

const text = (value: unknown, fallback: string): string => (typeof value === "string" && value.trim() ? value.slice(0, 500) : fallback);

/** A product's HTTP answer to a capability call, classified. `body` is the parsed JSON, or null when it was not JSON. */
export function classifyResponse<T>(status: number, body: unknown, retryAfter: string | null, effect: Effect): Outcome<T> {
  const b = (body && typeof body === "object" ? body : {}) as ErrorBody & { ok?: unknown; value?: unknown };
  const requestId = typeof b.requestId === "string" ? b.requestId : null;
  if (status >= 200 && status < 300 && b.ok === true) return { ok: true, value: b.value as T, requestId };
  const code = typeof b.error?.code === "string" ? b.error.code : "";
  const message = text(b.error?.message, "");
  if (status >= 200 && status < 300) {
    // A 2xx without the product's success marker is not a success.
    return effect === "change"
      ? { ok: false, requestId, state: "unknown", message: "The product answered without confirming the change. Check it there before trying again." }
      : { ok: false, requestId, state: "failed", message: "The product's answer was not understood." };
  }
  if (status === 401 || code === "UNAUTHORIZED") return { ok: false, requestId, state: "signed-out", message: message || "You are not signed in to this product." };
  if (status === 403 || code === "FORBIDDEN") return { ok: false, requestId, state: "forbidden", message: message || "This product does not allow you to do that.", csrf: b.error?.hint === "CSRF" };
  if (status === 404 || code === "NOT_FOUND") return { ok: false, requestId, state: "not-found", message: message || "Not found in this product." };
  if (status === 409 || code === "CONFLICT") return { ok: false, requestId, state: "conflict", message: message || "Something changed in the product first. Reload and try again." };
  if (status === 429 || code === "RATE_LIMITED") {
    const seconds = retryAfter !== null && /^\d+$/.test(retryAfter) ? Number(retryAfter) : null;
    return { ok: false, requestId, state: "rate-limited", message: message || "Too many requests. Try again shortly.", retryAfterSeconds: seconds };
  }
  if (status === 400 || status === 422 || code === "INVALID_ARGUMENT") return { ok: false, requestId, state: "invalid", message: message || "The product refused the request as invalid." };
  if (status >= 500) {
    // The product may have done the work before it failed: a change is "unknown", never "failed".
    return effect === "change"
      ? { ok: false, requestId, state: "unknown", message: message || "The product failed while handling the change. It may or may not have happened: check it there." }
      : { ok: false, requestId, state: "unavailable", message: message || "The product could not answer right now." };
  }
  return { ok: false, requestId, state: "failed", message: message || `The product refused the request (${status}).` };
}

/** No answer at all (network, or the product does not accept Hub's origin). */
export function classifyNoResponse<T>(effect: Effect): Outcome<T> {
  return effect === "change"
    ? { ok: false, requestId: null, state: "unknown", message: "No answer from the product. The change may or may not have happened: check it there before trying again." }
    : { ok: false, requestId: null, state: "unreachable", message: "Hub could not reach this product, or the product does not accept requests from Hub." };
}

/** A tone for a failure, for status displays. */
export function toneOf(failure: Failure["state"]): "critical" | "attention" {
  return failure === "unknown" || failure === "failed" || failure === "unavailable" ? "critical" : "attention";
}
