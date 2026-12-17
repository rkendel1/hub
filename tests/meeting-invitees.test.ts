/**
 * Inviting people to a meeting by e-mail address: an address resolves only to a member of the host's current workspace
 * whose address FeltKit's membership directory holds, and the meeting then names that member's principal id. An
 * address nobody in the workspace has is refused with what to do; it is never stored. Ids keep working.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestApp } from "@feltdb/feltkit/testing";
import { api } from "../feltkit/_generated/api.js";

const ADA = { id: "ada", type: "user" as const, displayName: "Ada Lovelace", roles: ["member", "admin"] };
const GRACE = { id: "grace", type: "user" as const, displayName: "Grace Hopper", roles: ["member"], email: "grace@example.com", emailVerified: true };
const ALAN = { id: "alan", type: "user" as const, displayName: "Alan Turing", roles: ["member"] };

type T = Awaited<ReturnType<typeof createTestApp>>;
const actor = async (t: T, ws: string, who: { id: string }) => ({ ...(await t.tenancy!.context(ws, who.id))!, principalId: who.id });

test("meeting invitations resolve workspace members' addresses and refuse unknown ones", async () => {
  const t = await createTestApp();
  try {
    const ws = (await t.tenancy!.create("Acme", ADA)).id;
    const { token } = await t.tenancy!.invite(await actor(t, ws, ADA), { email: GRACE.email, role: "workspace-member" });
    await t.tenancy!.accept(token, GRACE);
    const ada = t.as(ADA, { tenant: ws });

    // The picker lists the workspace's people with their addresses; never the host.
    const people = await ada.query(api.meetings_meetings.invitees, {});
    assert.deepEqual(people, [{ id: "grace", name: "Grace Hopper", email: "grace@example.com" }]);

    // An address (any case) becomes the member's id; ids still work; the host is never invited to their own meeting.
    const m = await ada.mutation(api.meetings_meetings.create, { title: "Plan", access: "invited", invited: ["Grace@Example.com", "claude", "ada"] });
    assert.deepEqual(m.invited, ["grace", "claude"]);
    const seen = await t.as(GRACE, { tenant: ws }).query(api.meetings_meetings.list, {});
    assert.ok(seen.some((x: any) => x.code === m.code), "Grace sees the meeting she was invited to by address");

    // Someone outside the workspace: refused, and nothing is stored.
    await assert.rejects(
      ada.mutation(api.meetings_meetings.create, { title: "Nope", invited: ["stranger@example.org"] }),
      (e: any) => e.code === "INVALID_ARGUMENT" && /stranger@example\.org/.test(e.message) && /Invite people/.test(e.message),
    );
    assert.equal((await ada.query(api.meetings_meetings.list, {})).filter((x: any) => x.title === "Nope").length, 0);

    // The host changes the list by address too.
    const updated = await ada.mutation(api.meetings_meetings.update, { code: m.code, invited: ["grace@example.com"] });
    assert.deepEqual(updated.invited, ["grace"]);

    // Outside any workspace there is no directory: addresses are refused, ids still work.
    await assert.rejects(t.as(ALAN).mutation(api.meetings_meetings.create, { title: "Solo", invited: ["grace@example.com"] }), (e: any) => e.code === "INVALID_ARGUMENT");
    const solo = await t.as(ALAN).mutation(api.meetings_meetings.create, { title: "Solo", invited: ["grace"] });
    assert.deepEqual(solo.invited, ["grace"]);
  } finally {
    await t.close();
  }
});
