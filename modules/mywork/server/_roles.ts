/**
 * My Work's role lists as the product wrote them (personalOS feltkit/app.ts). Hub's feltkit/app.ts grants them, with
 * the module's own permissions moved under "mywork." (feltkit/_modules.ts scoped()). No imports: Hub's application
 * definition reads this before any collection exists.
 */
export const OWNER = [
  "assistant.*", "conversations.*", "tasks.*", "memory.*", "projects.*", "actions.*", "briefing.read", "settings.*",
  "notifications.read", "notifications.update",
  // Reminders are jobs queued as the owner, re-authorized each run (feltkit/reminders.ts).
  "jobs.create", "jobs.execute", "notifications.send",
  // The model proposes through FeltKit's agent; the owner approves in the app (FeltKit M1).
  "feltkit.agent.*",
  // Documents: files the owner keeps, stored by AppPort Services Files (feltkit/documents.ts).
  "documents.*", "files.read", "files.write", "files.delete",
  // What Anywhere Aide may do for them from connected surfaces: their own grants (feltkit/delegation.ts).
  "delegation.*",
  // Work they hand to their agent from a conversation (feltkit/agentwork.ts): start, answer, stop, follow.
  "agentwork.*",
  // Outbound events (task.completed, reminder.fired, interaction.updated) to endpoints the operator
  // registers; each delivery is authorized again as the emitter (webhooks.deliver, runtime-internal).
  "webhooks.emit", "webhooks.deliver",
  // Connected surfaces (feltkit/links.ts, interactions.ts): link and unlink them, see what they asked.
  "links.*", "interactions.read",
  // Identity links in Resolver are written only by the `identity` agent (feltkit/links.ts), after the
  // owner confirms or disconnects here; no person's session holds identity.resolve or identity.link.
  // A reminder job fires as whoever queued it: the owner, or a surface's bridge acting for the owner.
  "reminders.fire",
  // Research (feltkit/research.ts): start, follow, cancel and retry research; read its sources and
  // prospects; and use the web search integration, which research steps (jobs, as the owner) call.
  "research.*",
  // Invocations from outside Anywhere Aide (feltkit/invocations.ts): the iOS share extension submits with
  // the person's own session; its job processes it as them, under their AuthBoundry delegation.
  "invocations.*",
  // X (feltkit/xsurface.ts): publishing a result to X is the owner's explicit act, never automatic.
  "x.publish",
  // Their own email and calendar (feltkit/connections.ts, email.ts, calendar.ts): connect, read, and send
  // or add only what they approved. Each call is also decided by AuthBoundry on their behalf.
  "connections.*", "email.*", "calendar.*",
  // Approved sends and events wait in their outbox until a job delivers them as the person (feltkit/outbox.ts).
  "outbox.*",
  // The web from the chat (feltkit/web.ts): search with research's providers, read pages with its reader.
  "web.*",
];

/**
 * A connected surface's bridge (Multiplayer today): an operator-issued session
 * (`feltkit session create --type service --id multiplayer --role bridge`). It may hand Anywhere Aide
 * interactions and read their outcome, and nothing else: it holds no owner's data permissions.
 * Inside interactions:receive it works for the Anywhere Aide account an *active link* names
 * (feltkit/_ops.ts actingFor). It can never approve: actions:approve is `approval: "required"`.
 */
export const BRIDGE = ["interactions.receive", "identity.resolve", "jobs.create", "jobs.execute", "notifications.send", "webhooks.emit", "webhooks.deliver", "reminders.fire"];

/**
 * The X adapter (feltkit/xsurface.ts): an operator-issued service session
 * (`feltkit session create --type service --id x-adapter --role xadapter`), like Multiplayer's bridge.
 * It polls the bot account's mentions and posts the bot's replies (the `x` integration, whose token is
 * the BOT's authorization and proves nothing about who mentions it). Each mention's author is a
 * separate identity, resolved through a link the person confirmed (Resolver). It holds no owner's
 * data permissions; inside xsurface:receive it works for the account a link names (_ops.ts actingFor).
 */
export const XADAPTER = ["x.read", "x.post", "x.receive", "x.poll", "identity.resolve", "jobs.create", "jobs.execute", "notifications.send", "webhooks.emit", "webhooks.deliver", "reminders.fire"];
