/**
 * Entering the session's workspace (multiplayer_me:ensure: the person's profile and the default channels) is idempotent,
 * and more than one part of Hub asks for it as a workspace opens: the sample workspace's setup, the workspace view and the
 * sidebar. Entries running at the same moment can make one of them conflict. The runtime says such a conflict wrote
 * nothing and is safe to retry (`CONFLICT`, `retryable: true`), so every caller enters through here, which retries that
 * one error a few times and surfaces anything else.
 */
type Failure = { code?: string; retryable?: boolean };

export function enterWorkspace(ensure: (args: Record<string, never>) => Promise<unknown>, attempts = 4): Promise<unknown> {
  return ensure({}).catch((e: Failure) =>
    attempts > 1 && e?.code === "CONFLICT" && e.retryable === true ? enterWorkspace(ensure, attempts - 1) : Promise.reject(e));
}
