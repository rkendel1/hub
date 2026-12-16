/**
 * Signing in on AppBoundry: a link to the host's own route, which sends the person to AuthBoundry and brings them
 * back. FeltKit's client has no helper for this.
 *
 * return_to carries the path and query only. A fragment can hold a secret (a Canvas invitation's token travels there
 * so that it never reaches a server), so it waits in this tab's sessionStorage and is put back on return.
 */
import { PageHeader } from "@stack-ui/react";

const KEY = "hub.sign-in.fragment";

export function signInHref(at: { pathname: string; search: string }): string {
  return `/_appboundry/auth/sign-in?return_to=${encodeURIComponent(at.pathname + at.search)}`;
}

function keepFragment() {
  try {
    if (location.hash) sessionStorage.setItem(KEY, JSON.stringify({ at: location.pathname + location.search, hash: location.hash }));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* no sessionStorage: the person returns to the path without its fragment */
  }
}

/** Called once, before the app renders. */
export function restoreFragment() {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { at: string; hash: string } | null;
    if (!kept || location.hash || kept.at !== location.pathname + location.search) return;
    sessionStorage.removeItem(KEY);
    history.replaceState(null, "", kept.at + kept.hash);
  } catch {
    /* nothing to restore */
  }
}

export function SignInLink() {
  return (
    <a className="stack-button stack-button--primary" href={signInHref(location)} onClick={keepFragment} data-testid="authboundry-sign-in">
      Sign in
    </a>
  );
}

export function AuthBoundrySignedOut() {
  return (
    <div className="collab-space-narrow">
      <PageHeader title="Sign in" description="Sign in with your organization account." />
      <div className="collab-space-stack">
        <div><SignInLink /></div>
      </div>
    </div>
  );
}
