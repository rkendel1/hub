/**
 * The products Hub works with, and how Hub reaches each one.
 *
 * Hub owns none of this data. Each product keeps its own records, its own sign-in and its own permissions, and
 * answers Hub only through the capabilities it declares (AppPort), called in the browser with the person's own
 * session in that product. A product's address comes from the deployment's configuration only, never from a
 * request or a page.
 */

export type ProductId = "mywork" | "meetings" | "canvas" | "teams" | "eve" | "appboundry";

export interface ProductSpec {
  id: ProductId;
  name: string;
  /** What the product is the authority for, in one line. */
  owns: string;
  /** The environment variable that holds its origin. */
  env: string;
  /**
   * How Hub can act there:
   *  - "session": a FeltKit product. With Hub's origin in its trusted origins, Hub calls its declared capabilities
   *    with the person's own session in that product.
   *  - "separate": a product with its own accounts on another site. Hub cannot act there as the person yet.
   */
  access: "session" | "separate";
}

export const PRODUCTS: readonly ProductSpec[] = [
  { id: "mywork", name: "My Work", owns: "Your tasks, daily briefing, memory, documents and personal assistant", env: "HUB_ORIGIN_MYWORK", access: "session" },
  { id: "meetings", name: "Meetings", owns: "Meetings, calls, action items and meeting decisions", env: "HUB_ORIGIN_MEETINGS", access: "session" },
  { id: "canvas", name: "Canvas", owns: "Shared workspaces, canvases, decisions and commitments", env: "HUB_ORIGIN_CANVAS", access: "session" },
  { id: "teams", name: "Teams", owns: "Conversations, channels and team agents", env: "HUB_ORIGIN_TEAMS", access: "session" },
  { id: "eve", name: "Org EVE", owns: "The organization's agent: connected apps, approvals, policies and cross-app work", env: "HUB_ORIGIN_EVE", access: "session" },
  { id: "appboundry", name: "AppBoundry", owns: "Applications: catalog, access, distribution, hosting and lifecycle", env: "HUB_ORIGIN_APPBOUNDRY", access: "separate" },
];

export type OriginState =
  | { state: "configured"; origin: string }
  | { state: "not-configured" }
  | { state: "invalid"; reason: string };

/**
 * A configured product origin, exactly as a browser names it: scheme, host and port only. HTTPS in production.
 * The same rules the products apply to Hub's origin (FeltKit trusted origins), so the two sides agree.
 */
export function parseOrigin(value: string | undefined, production: boolean): OriginState {
  const text = value?.trim();
  if (!text) return { state: "not-configured" };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { state: "invalid", reason: "not a URL" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { state: "invalid", reason: "must be http(s)" };
  if (production && url.protocol !== "https:") return { state: "invalid", reason: "must use HTTPS in production" };
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
    return { state: "invalid", reason: "must be an origin only (no path, query or credentials)" };
  }
  if (text.replace(/\/$/, "") !== url.origin) return { state: "invalid", reason: `must be written as ${url.origin}` };
  return { state: "configured", origin: url.origin };
}

export interface ConfiguredProduct {
  id: ProductId;
  name: string;
  owns: string;
  access: ProductSpec["access"];
  origin: string | null;
  /** Why the product has no usable origin, when it has none. */
  problem: string | null;
}

/** Hub's view of the deployment: every product, with its origin when one is configured correctly. */
export function configuredProducts(env: Record<string, string | undefined>, production: boolean): ConfiguredProduct[] {
  return PRODUCTS.map((p) => {
    const parsed = parseOrigin(env[p.env], production);
    return {
      id: p.id,
      name: p.name,
      owns: p.owns,
      access: p.access,
      origin: parsed.state === "configured" ? parsed.origin : null,
      problem: parsed.state === "configured" ? null : parsed.state === "not-configured" ? "Not configured for this deployment." : `Misconfigured: ${p.env} ${parsed.reason}.`,
    };
  });
}
