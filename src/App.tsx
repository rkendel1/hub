/**
 * Boundry Hub: one application. One sign-in and one session (FeltKit accounts, single sign-on in production), one
 * navigation, and every module's screens mounted here directly: no product shells, no second sign-in, no
 * cross-origin calls. Each screen calls the module's own functions on this app, and each function decides what
 * the signed-in person may see and do; the shell only arranges them.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AcceptInvitation, useConnectionState, useFeltKit, useMutation, useQuery, useQueryState, useSession } from "@feltdb/feltkit/react";
import { Alert, Button, ErrorPanel, FreshnessLabel, Loading, Select, Shell, focusMain, useShellState, readThemePreference, setThemePreference, type ThemePreference } from "@stack-ui/react";
import { api } from "../feltkit/_generated/api.js";
import { NAVIGATION, go, parseRoute, type Route } from "./routes";
import { Workspaces } from "./pages/workspaces";
import { useWorkspaceNavigation } from "./workspace-nav";
import { Today } from "./pages/today";
import { AuthBoundrySignedOut } from "./authboundry";
import { onArtifact, signInWithAuthBoundry } from "./target";
// Sign-in and the session's edges: one implementation for the whole app (the products' copies were identical).
import { ResetForm, SignedOut } from "../modules/canvas/src/auth";
import { useSingleSignOn } from "../modules/canvas/src/sso";
import { Notifications } from "../modules/canvas/src/collab/Notifications";
// My Work
import { holds } from "../modules/meetings/src/agent-admin";
import { Chat } from "../modules/mywork/src/chat";
import { Research } from "../modules/mywork/src/research";
import { Activity, Files, MemoryScreen, Projects, Settings as MyWorkSettings, Tasks } from "../modules/mywork/src/screens";
import { clientDay } from "../modules/mywork/src/ui";
// Meetings
import { Home as MeetingsHome } from "../modules/meetings/src/Home";
import { MeetingFrame } from "../modules/meetings/src/MeetingFrame";
import { Call } from "../modules/meetings/src/Call";
import { Recap } from "../modules/meetings/src/Recap";
import { Settings as MeetingsSettings } from "../modules/meetings/src/Settings";
import { AgentRegistry } from "../modules/meetings/src/AgentRegistry";
import { OrgEveSettings } from "./pages/org-eve";
// Workspaces (Canvas)
import { Home as CanvasHome } from "../modules/canvas/src/Home";
import { Invite } from "../modules/canvas/src/Invite";
import { WorkspaceView } from "../modules/canvas/src/WorkspaceView";

type Notice = { tone: "critical" | "info"; text: string } | null;

/**
 * An action stopped because its screen went away (or React re-ran an effect in development) ended because it was
 * cancelled, not because something failed: FeltKit's useAction rejects it with "Cancelled.". Nothing to report.
 */
function cancelled(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "UNAVAILABLE" && (error as { message?: unknown }).message === "Cancelled.");
}

function describe(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) return String((error as { message: unknown }).message);
  return String(error);
}

function useLocation(): Route {
  const read = () => parseRoute(location.pathname, location.hash);
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const on = () => setRoute(read());
    addEventListener("popstate", on);
    addEventListener("hashchange", on);
    return () => (removeEventListener("popstate", on), removeEventListener("hashchange", on));
  }, []);
  // My Work's old in-app links (#/chat/<id>, #/tasks) become Hub addresses.
  useEffect(() => {
    if (location.pathname === "/" && /^#\/?\w/.test(location.hash) && route.section !== "today" && route.section !== "not-found") {
      go(route.section === "ask" ? `/ask${route.conversation ? `/${encodeURIComponent(route.conversation)}` : ""}` : `/${route.section}`, true);
    }
  }, [route]);
  return route;
}

export function App() {
  const { session, signInAsDevUser, signIn, signUp, signOut } = useSession();
  const client = useFeltKit();
  const live = useConnectionState();
  const route = useLocation();
  const principal = session?.principal ?? null;
  const [notice, setNotice] = useState<Notice>(null);
  const report = useCallback((error: unknown) => void (cancelled(error) || setNotice({ tone: "critical", text: describe(error) })), []);
  const inform = useCallback((text: string) => setNotice({ tone: "info", text }), []);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  // In development, sign in as the first dev user so the app works on first load (not on a workspace or invitation
  // link, which may be meant to open signed out).
  const tried = useRef(false);
  // A Workspaces invitation link (#feltkit-invitation=…) is for the invited person: no development identity either.
  const openSignedOut = (route.section === "canvas" && route.page !== "list") || location.hash.includes("feltkit-invitation=");
  useEffect(() => {
    if (session && !principal && session.devUsers.length && !tried.current && !openSignedOut) {
      tried.current = true;
      void signInAsDevUser(session.devUsers[0]!.id);
    }
  }, [session, principal, signInAsDevUser, openSignedOut]);

  // Single sign-on is the only way in, in production: a signed-out page goes straight to the provider.
  useSingleSignOn({ ready: !signInWithAuthBoundry && Boolean(session), signedIn: Boolean(principal), settings: session?.accounts, failed: notice?.tone === "critical", start: (id) => void client.signInWith(id) });
  const [resetToken, setResetToken] = useState<string | null>(null);
  // A Workspaces invitation, held in memory only while the person accepts it (FeltKit's AcceptInvitation).
  const [invitation, setInvitation] = useState<string | null>(null);
  useEffect(() => {
    // Password resets and e-mailed invitations are a FeltKit server's; an artifact has neither.
    if (onArtifact) return;
    void client.handleRedirect().then((r) => {
      if (r?.kind === "reset") setResetToken(r.token);
      else if (r?.kind === "invitation") (setInvitation(r.token), go("/workspaces", true));
      else if (r?.kind === "verified") inform(`${r.email} is verified.`);
      else if (r?.kind === "error" || r?.kind === "verify-failed") setNotice({ tone: "critical", text: r.message });
    });
  }, [client, inform]);

  const [theme, setTheme] = useState<ThemePreference>(() => readThemePreference());
  // Drawer on narrow screens, collapsible rail (remembered) on wide ones: stack-ui keeps that state.
  const shellState = useShellState();
  const me = principal ? { id: principal.id, name: principal.displayName ?? principal.id } : null;
  // A FeltKit server lists the permission itself; an AppBoundry host lists the role's pattern (meetings.settings.*).
  const isMeetingsAdmin = Boolean(session?.permissions?.some((p) => p === "meetings.settings.write" || p === "meetings.settings.*"));
  const waiting = useQuery(api.mywork_actions.list, principal ? { status: "proposed" } : "skip")?.length ?? 0;
  // One sidebar: the workspace's conversations and screens are Hub destinations (src/workspace-nav.tsx).
  const workspace = useWorkspaceNavigation(Boolean(principal), route.section === "workspaces", report);

  // A call is a specialized surface: it takes the whole window, inside the same app and session.
  if (me && route.section === "meetings" && route.page === "call") {
    return (
      <div className="hub-mod-meetings hub-call" data-hub-page="call">
        {notice && <div className={`notice ${notice.tone === "critical" ? "error" : "info"}`} role="status">{notice.text}</div>}
        <MeetingFrame key={`${route.code}:${me.id}`} code={route.code} me={me} isAdmin={isMeetingsAdmin} onError={report}>
          <Call code={route.code} me={me} onError={report} />
        </MeetingFrame>
      </div>
    );
  }

  const current = route.section === "not-found" ? null : route.section;
  const workspaceOpen = route.section === "canvas" && route.page === "workspace";
  // Hub's destinations, then the workspace's (channels, direct messages, the workspace's screens), then "More". The
  // Workspaces entry stays only while there is no workspace to list: it is where one is created or chosen.
  const hub = NAVIGATION.filter((n) => !(n.section === "workspaces" && workspace.entries.length)).map((n) => ({
    id: n.section,
    label: n.label,
    href: n.href,
    icon: n.icon,
    current: current === n.section && !(n.section === "workspaces" && workspace.entries.length),
    ...(n.section === "approvals" && waiting > 0 ? { meta: String(waiting) } : {}),
    ...(n.group ? { group: n.group } : {}),
  }));
  const navigation = [...hub.filter((n) => !n.group), ...workspace.entries, ...hub.filter((n) => n.group)].map((n, order) => ({ ...n, order }));

  const account = (
    <div className="hub-account">
      {principal && <Notifications key={principal.id} />}
      <FreshnessLabel freshness={live ? "live" : "unknown"} source={live ? "Changes appear as they happen" : "Connecting"} attrs={{ "data-testid": "live" }} />
      {session && session.devUsers.length > 0 && (
        // Development only: switch between the development users. Production signs in through single sign-on.
        <Select
          id="hub-identity"
          label="Signed in as"
          value={principal?.id ?? ""}
          onChange={(v) => void (v ? signInAsDevUser(v).catch(report) : signOut())}
          options={[{ value: "", label: "Signed out" }, ...session.devUsers.map((u) => ({ value: u.id, label: u.name }))]}
        />
      )}
    </div>
  );

  let body: ReactNode;
  if (!session) body = <Loading what="Connecting" />;
  else if (invitation) body = <div className="hub-narrow hub-mod-multiplayer"><AcceptInvitation token={invitation} brand={{ name: "Boundry Hub" }} onAccepted={() => (setInvitation(null), inform("You joined the workspace."))} onDismiss={() => setInvitation(null)} /></div>;
  else if (resetToken) body = <div className="hub-narrow"><ResetForm token={resetToken} onDone={() => (setResetToken(null), inform("Your password is set. Other sessions were signed out."))} /></div>;
  else if (route.section === "canvas" && route.page === "workspace") {
    // A workspace may be public: its page opens signed out, and the workspace decides what it shows.
    body = <WorkspaceView key={route.workspace.ref} route={route.workspace} signedIn={Boolean(principal)} principalId={principal?.id ?? null} onError={report} onInfo={inform} onHere={() => undefined} />;
  } else if (route.section === "canvas" && route.page === "invite") body = <Invite key={principal?.id ?? "anon"} signedIn={Boolean(principal)} onError={report} />;
  else if ((!principal || !me) && signInWithAuthBoundry) body = <AuthBoundrySignedOut />;
  else if (!principal || !me) body = <SignedOut devUsers={session.devUsers} accounts={session.accounts ?? null} onDevSignIn={(id) => signInAsDevUser(id).catch(report)} onSignIn={signIn} onSignUp={signUp} />;
  else body = <Signed openNavigation={() => shellState.onNavigationToggle(true)} route={route} me={me} isMeetingsAdmin={isMeetingsAdmin} onError={report} dashboard={session.dashboard ?? null} onSignOut={session.devUsers.length ? undefined : () => void signOut().catch(report)} />;

  return (
    <Shell
      product={{ name: "Boundry Hub", homeHref: "/" }}
      family={false}
      otherProducts={[]}
      navigation={navigation}
      {...shellState}
      onNavigate={(href) => (shellState.onNavigationToggle(false), go(href), requestAnimationFrame(() => focusMain()))}
      menuLabel="Hub menu"
      {...(workspace.context ? { context: workspace.context } : {})}
      {...(workspace.search ? { search: workspace.search } : {})}
      user={me ? { name: me.name } : null}
      accountMenu={principal ? [{ id: "sign-out", label: "Sign out", icon: "sign-out", onSelect: () => void signOut().catch(report) }] : []}
      account={account}
      theme={{ preference: theme, onChange: (p) => setTheme(setThemePreference(p)) }}
      className={workspaceOpen ? "hub-shell collab-space-shell collab-space-shell--canvas" : "hub-shell"}
      mainAttrs={{ "data-hub-page": current ?? "not-found", ...(workspaceOpen ? { "data-collab-space-main": "canvas" } : {}) }}
    >
      {notice && (
        <Alert tone={notice.tone} attrs={{ "data-testid": "notice" }} actions={<Button variant="ghost" size="sm" label="Dismiss" onClick={() => setNotice(null)} />}>
          {notice.text}
        </Alert>
      )}
      {body}
    </Shell>
  );
}

/** Everything that needs a signed-in person. */
function Signed({ route, me, isMeetingsAdmin, onError, dashboard, onSignOut, openNavigation }: { openNavigation: () => void; route: Route; me: { id: string; name: string }; isMeetingsAdmin: boolean; onError: (e: unknown) => void; dashboard: string | null; onSignOut?: () => void }) {
  const settings = useQuery(api.mywork_settings.get);
  const send = useMutation(api.mywork_assistant.send);
  const openConversation = (id: string) => go(`/ask/${encodeURIComponent(id)}`);
  // A question asked from another screen opens a new conversation with it.
  const ask = (text: string) => void send({ text, ...clientDay() }).then((r) => openConversation(r.conversationId)).catch(onError);
  const mywork = (child: ReactNode) => <div className="hub-mod-mywork">{child}</div>;
  const isOrgEveAdmin = holds(useSession().session?.permissions, "orgeve.settings.write");
  const meetings = (child: ReactNode) => <div className="hub-mod-meetings">{child}</div>;

  switch (route.section) {
    case "today":
      return <Today me={me} onError={onError} onAsk={ask} />;
    case "ask":
      return mywork(<Chat conversationId={route.conversation} onConversation={(id) => go(id ? `/ask/${encodeURIComponent(id)}` : "/ask")} onError={onError} name={settings?.name ?? null} />);
    case "tasks":
      return mywork(<Tasks onError={onError} />);
    case "workspaces":
      return <Workspaces onError={onError} openNavigation={openNavigation} />;
    case "memory":
      return mywork(<MemoryScreen onError={onError} onOpenConversation={openConversation} />);
    case "research":
      return mywork(<Research onError={onError} onOpenConversation={openConversation} />);
    case "projects":
      return mywork(<Projects onError={onError} onAsk={ask} />);
    case "files":
      return mywork(<Files onError={onError} />);
    case "approvals":
      return mywork(<Activity onError={onError} onOpenConversation={openConversation} />);
    case "settings":
      return (
        <>
          {mywork(<MyWorkSettings onError={onError} dashboard={dashboard} principal={me.name} {...(onSignOut ? { onSignOut } : {})} />)}
          {isOrgEveAdmin && <OrgEveSettings onError={onError} />}
          {isMeetingsAdmin && meetings(<><MeetingsSettings onError={onError} /><AgentRegistry onError={onError} /></>)}
        </>
      );
    case "meetings":
      if (route.page === "recap") return meetings(<Recap code={route.code} callNumber={route.call} me={me.id} />);
      if (route.page === "meeting") return meetings(<MeetingById id={route.id} />);
      return meetings(<MeetingsHome me={me} onError={onError} />);
    case "canvas":
      return <CanvasHome onError={onError} />;
    default:
      return <ErrorPanel title="Page not found" message="There is no such page in Hub." />;
  }
}

/** /meetings/<id>: the host and invitees continue at the meeting; anyone else gets the same answer as for no meeting. */
function MeetingById({ id }: { id: string }) {
  const found = useQueryState(api.meetings_meetings.locate, { id });
  useEffect(() => {
    if (found.data) go(`/m/${found.data.code}`, true);
  }, [found.data]);
  if (found.error) return <ErrorPanel title="This meeting isn’t available" message="There is no meeting at this address, or you are not its host or invited to it." attrs={{ "data-testid": "meeting-unavailable" }} />;
  return <Loading what="Opening the meeting" />;
}
