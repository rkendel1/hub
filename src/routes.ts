/**
 * Hub's one address space. Every screen of every module lives at a path here, so a link, a reload and the back
 * button work the same everywhere. The modules' own address shapes are kept where people already share them:
 * meetings at /m/<code> (and /meetings/<id>), workspaces at /w/<ref>/..., and /invite for workspace invitations.
 */
import { parseWorkspacePath } from "../modules/canvas/shared/model";

export type Section = "today" | "ask" | "tasks" | "workspaces" | "meetings" | "canvas" | "approvals" | "memory" | "research" | "projects" | "files" | "settings";

export type Route =
  | { section: "today" }
  | { section: "ask"; conversation: string | null }
  | { section: "tasks" | "workspaces" | "memory" | "research" | "projects" | "files" | "approvals" | "settings" }
  | { section: "meetings"; page: "list" }
  | { section: "meetings"; page: "meeting"; id: string }
  | { section: "meetings"; page: "call"; code: string }
  | { section: "meetings"; page: "recap"; code: string; call?: number }
  | { section: "canvas"; page: "list" }
  | { section: "canvas"; page: "invite" }
  | { section: "canvas"; page: "workspace"; workspace: NonNullable<ReturnType<typeof parseWorkspacePath>> }
  | { section: "not-found" };

const SIMPLE = ["tasks", "workspaces", "memory", "research", "projects", "files", "approvals", "settings"] as const;
const CODE = /^\/m\/([a-z]{3}-[a-z]{4}-[a-z]{3})(\/recap(?:\/(\d+))?)?\/?$/;

/** The route for a location. `hash` carries My Work's old in-app links (#/chat/<id>, #/tasks, ...). */
export function parseRoute(pathname: string, hash = ""): Route {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (path === "/" || path === "") {
    const legacy = /^#\/?(chat|today|tasks|memory|research|projects|files|activity|settings)(?:\/([^/]+))?$/.exec(hash);
    if (legacy) {
      const [, tab, id] = legacy;
      if (tab === "chat") return { section: "ask", conversation: id ? decodeURIComponent(id) : null };
      if (tab === "today") return { section: "today" };
      if (tab === "activity") return { section: "approvals" };
      return { section: tab as (typeof SIMPLE)[number] };
    }
    return { section: "today" };
  }
  const ask = /^\/ask(?:\/([^/]+))?$/.exec(path);
  if (ask) return { section: "ask", conversation: ask[1] ? decodeURIComponent(ask[1]) : null };
  for (const s of SIMPLE) if (path === `/${s}`) return { section: s };
  if (path === "/meetings") return { section: "meetings", page: "list" };
  const byId = /^\/meetings\/([^/]+)$/.exec(path);
  if (byId) return { section: "meetings", page: "meeting", id: decodeURIComponent(byId[1]!) };
  const call = CODE.exec(path);
  if (call) return call[2] ? { section: "meetings", page: "recap", code: call[1]!, ...(call[3] ? { call: Number(call[3]) } : {}) } : { section: "meetings", page: "call", code: call[1]! };
  if (path === "/canvas") return { section: "canvas", page: "list" };
  if (path === "/invite") return { section: "canvas", page: "invite" };
  const workspace = parseWorkspacePath(path);
  if (workspace && !workspace.json) return { section: "canvas", page: "workspace", workspace };
  return { section: "not-found" };
}

/** The navigation entries, in order. `group` puts the less frequent ones under "More". */
import type { IconName } from "@stack-ui/react";

/** Hub's destinations; the icons show in the collapsed sidebar rail. */
export const NAVIGATION: Array<{ section: Section; label: string; href: string; icon: IconName; group?: string }> = [
  { section: "today", label: "Today", href: "/", icon: "home" },
  { section: "ask", label: "Ask", href: "/ask", icon: "message" },
  { section: "tasks", label: "Tasks", href: "/tasks", icon: "check" },
  { section: "workspaces", label: "Workspaces", href: "/workspaces", icon: "users" },
  { section: "meetings", label: "Meetings", href: "/meetings", icon: "calendar" },
  { section: "canvas", label: "Canvas", href: "/canvas", icon: "layers" },
  { section: "approvals", label: "Approvals", href: "/approvals", icon: "shield" },
  { section: "memory", label: "Memory", href: "/memory", icon: "database", group: "More" },
  { section: "research", label: "Research", href: "/research", icon: "search", group: "More" },
  { section: "projects", label: "Projects", href: "/projects", icon: "folder", group: "More" },
  { section: "files", label: "Files", href: "/files", icon: "file", group: "More" },
  { section: "settings", label: "Settings", href: "/settings", icon: "settings", group: "More" },
];

/** Client-side navigation: the same event every module listens for (popstate), so their own links work too. */
export function go(href: string, replace = false) {
  if (replace) history.replaceState(null, "", href);
  else if (href !== location.pathname + location.search + location.hash) history.pushState(null, "", href);
  dispatchEvent(new PopStateEvent("popstate"));
}
