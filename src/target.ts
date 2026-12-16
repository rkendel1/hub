/** What this frontend was built for (vite.config.ts; feltkit/_target.ts decides). */
declare const __HUB_TARGET__: "server" | "appboundry" | "appboundry-self-hosted" | undefined;
const target = typeof __HUB_TARGET__ === "undefined" ? "server" : __HUB_TARGET__;

/** An AppBoundry artifact, managed or self-hosted: no accounts, e-mailed invitations, API keys, webhooks or Studio. */
export const onArtifact = target !== "server";
/** Managed AppBoundry: people sign in through AuthBoundry. (Self-hosted keeps the operator-issued session form.) */
export const signInWithAuthBoundry = target === "appboundry";
