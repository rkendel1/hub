/**
 * Multiplayer's declarative policies (FeltKit `app.policy`): who may manage a conversation, and
 * whose messages a caller may change. FeltKit evaluates them for every call on every interface,
 * after the roles and before `authorize` (feltkit/_authz.ts), which still decides who can see a
 * conversation at all. Deny overrides; a function named here is refused unless a rule allows it.
 * Every refusal is durable evidence (`_feltkit_decisions`).
 *
 * The handlers carry none of these checks.
 */
import { app, channels, messages, participants } from "./app.js";
import * as ch from "./channels.js";
import * as msg from "./messages.js";

const creator = { owner: "createdBy", via: { collection: participants, field: "principalId" } } as const;
const author = { owner: "authorId", via: { collection: participants, field: "principalId" } } as const;
const moderator = { tenantRole: ["workspace-admin", "workspace-owner"] } as const;

// What the UI already offered (channels:get canManage): a workspace admin or owner, or whoever created the conversation.
app.policy({
  id: "multiplayer.channels.manage.admin-or-creator",
  description: "workspace admins and owners, and the conversation's creator, manage it",
  effect: "allow",
  functions: [ch.setTopic, ch.addMembers],
  principals: { types: ["user"] },
  resource: { collection: channels, id: "channelId" },
  when: [{ any: [moderator, creator] }],
});

// (Multiplayer's delegated-agent policy is not carried over into Hub: scripts/adapt-multiplayer.mjs.)

app.policy({
  id: "multiplayer.messages.edit.author",
  description: "only the author edits a message",
  effect: "allow",
  functions: [msg.edit],
  resource: { collection: messages, id: "messageId" },
  when: [author],
});

app.policy({
  id: "multiplayer.messages.remove.author-or-moderator",
  description: "the author, or a workspace admin or owner, deletes a message",
  effect: "allow",
  functions: [msg.remove],
  resource: { collection: messages, id: "messageId" },
  when: [{ any: [author, moderator] }],
  evidence: "durable",
});
