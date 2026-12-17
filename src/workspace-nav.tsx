/**
 * The workspace in Hub's one sidebar. A workspace's conversations and screens are Hub destinations like any other:
 * its channels and direct messages, with their unread counts, and its canvas, people, mentions, activity and settings,
 * each an address under /workspaces (modules/multiplayer/src/navigation.ts). The workspace switcher and the workspace's
 * search sit in Hub's bar. Nothing here decides access: every list comes from the module's own functions, which
 * answer only what the signed-in person may see in the session's workspace.
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { TenantSwitcher, useMutation, useQueryState, useTenant } from "@feltdb/feltkit/react";
import type { IconName } from "@stack-ui/react";
import { api } from "../feltkit/_generated/api.js";
import { workspaceHref, workspaceLocation, type WorkspaceLocation } from "../modules/multiplayer/src/navigation";
import { go } from "./routes";
import { enterWorkspace } from "./enter-workspace";
import { onArtifact } from "./target";

export type NavEntry = { id: string; label: ReactNode; href: string; icon?: IconName; group?: string; meta?: ReactNode; current?: boolean; attrs?: Record<string, string> };

const same = (a: WorkspaceLocation, b: NonNullable<WorkspaceLocation>) =>
  Boolean(a) && a!.kind === b.kind && (a!.kind !== "conversation" || (b.kind === "conversation" && a!.channelId === b.channelId));

/** The workspace's sidebar entries, switcher and search; `entries` is empty when there is no workspace (yet). */
export function useWorkspaceNavigation(signedIn: boolean, onWorkspacesPage: boolean, onError: (e: unknown) => void) {
  const tenant = useTenant();
  const workspaceId = signedIn ? tenant.current?.id ?? null : null;
  // Entering the workspace (profile and default channels) is idempotent; the sidebar lists it on every page.
  const ensure = useMutation(api.multiplayer_me.ensure);
  const [entered, setEntered] = useState<string | null>(null);
  useEffect(() => {
    if (!workspaceId || entered === workspaceId) return;
    let live = true;
    enterWorkspace(ensure).then(() => live && setEntered(workspaceId), (e) => live && onError(e));
    return () => void (live = false);
  }, [workspaceId]);
  const ready = workspaceId !== null && entered === workspaceId;
  const ws = useQueryState(api.multiplayer_workspaces.get, ready ? { workspaceId: workspaceId! } : "skip");
  const chans = useQueryState(api.multiplayer_channels.list, ready ? { workspaceId: workspaceId! } : "skip");
  const inbox = useQueryState(api.multiplayer_inbox.list, ready ? { unread: true } : "skip");

  const here = onWorkspacesPage ? workspaceLocation(location.hash) : null;
  const entry = (id: string, label: ReactNode, where: NonNullable<WorkspaceLocation>, group: string, extra: Partial<NavEntry> = {}): NavEntry =>
    ({ id, label, href: workspaceHref(where), group, current: same(here, where), attrs: { "data-testid": `nav-${id}` }, ...extra });

  const entries: NavEntry[] = [];
  if (ready && ws.data && chans.data) {
    const role = ws.data.myRole;
    const guest = role === "guest";
    const count = (unread: number, mentions: number) => (mentions ? `@${mentions}` : unread ? String(unread) : undefined);
    for (const c of chans.data.filter((c) => c.kind === "public" || c.kind === "private")) {
      const meta = c.isMember ? count(c.unread, c.mentions) : undefined;
      // A private channel says so in its accessible name; its icon (a key) says so to the eye.
      const label = c.kind === "private" ? <>{c.name}<span className="stack-visually-hidden"> (private channel)</span></> : c.name;
      entries.push(entry(`ch-${c.id}`, label, { kind: "conversation", channelId: c.id }, "Channels", { icon: c.kind === "private" ? "key" : "message", ...(meta ? { meta } : {}) }));
    }
    if (!guest) entries.push(entry("new-channel", "Add a channel", { kind: "new-channel" }, "Channels", { icon: "list" }));
    for (const c of chans.data.filter((c) => c.kind === "dm" || c.kind === "group")) {
      const meta = count(c.unread, c.mentions);
      entries.push(entry(`dm-${c.id}`, c.title, { kind: "conversation", channelId: c.id }, "Direct messages", { icon: c.kind === "group" ? "users" : "user", ...(meta ? { meta } : {}) }));
    }
    entries.push(entry("new-message", "New message", { kind: "new-message" }, "Direct messages", { icon: "message" }));
    const group = ws.data.name;
    if (!guest) entries.push(entry("canvas", "Workspace canvas", { kind: "canvas" }, group, { icon: "layers" }));
    entries.push(entry("people", `People · ${ws.data.members.length}`, { kind: "members" }, group, { icon: "users" }));
    if (!onArtifact && tenant.settings?.can?.manageMembers) entries.push(entry("invite", "Invite people", { kind: "invite" }, group, { icon: "user" }));
    const mentions = inbox.data?.length ?? 0;
    entries.push(entry("mentions", "Mentions", { kind: "inbox" }, group, { icon: "bell", ...(mentions ? { meta: String(mentions) } : {}) }));
    if (!guest) entries.push(entry("activity", "Activity", { kind: "activity" }, group, { icon: "activity" }));
    entries.push(entry("ws-settings", "Workspace settings", { kind: "settings" }, group, { icon: "settings" }));
  }

  const context = signedIn && tenant.current ? <TenantSwitcher className="hub-workspace-switcher" onSwitched={() => go("/workspaces")} /> : null;
  const search = ready && ws.data ? <WorkspaceSearch name={ws.data.name} /> : null;
  return { entries, context, search, hasWorkspace: Boolean(workspaceId) };
}

/** The workspace's message search, in Hub's bar; results open beside the conversation (#/search/<q>). */
function WorkspaceSearch({ name }: { name: string }) {
  const [q, setQ] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = q.trim();
    if (text) go(workspaceHref({ kind: "search", q: text }));
  };
  return (
    <form className="hub-search" role="search" onSubmit={submit} style={{ width: "100%" }}>
      <input type="search" className="stack-field__control" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${name}`} aria-label={`Search messages in ${name}`} data-testid="workspace-search" />
    </form>
  );
}
