/**
 * The organization's EVE in Hub: one deployment-wide record of the grant her application issued to Hub (one Hub
 * connection in Org EVE covers Meetings, workspaces and work requests), and where in Hub she may be used. Kept by
 * Hub's administrators (feltkit/orgeve.ts). Pure reads and the placement rule; the functions are in orgeve.ts.
 *
 * The grant is a reference, never a secret: Hub's connection token is FeltKit's integration credential
 * `credential-ref:eve` (in production FELTKIT_CREDENTIAL_EVE), which no record or page ever holds.
 *
 * Placement only narrows. Before an administrator saves it, Meetings and My Work's Ask keep working exactly as they
 * were configured (an agent's own connectorGrant; the eveapi key), and no workspace has her: a workspace needs the
 * grant, which only this record holds.
 */
import { s } from "@feltdb/feltkit";
import { app } from "./app.ts";

export const PLACES = ["ask", "meetings", "workspaces"] as const;
export type Place = (typeof PLACES)[number];

export const orgEveSettings = app.collection(
  "orgeve_settings",
  {
    key: s.string({ maxLength: 32 }),
    /** The grant Org EVE issued to Hub's connection (eve.connections). Absent: not connected. */
    grantRef: s.optional(s.string({ maxLength: 200 })),
    /** My Work's Ask: a message addressed to her in a conversation. */
    ask: s.boolean(),
    /** Meetings: adding her to a meeting. */
    meetings: s.boolean(),
    /** Workspaces: @eve in a workspace's conversations. "selected": only workspaceIds. */
    workspaces: s.enum(["all", "none", "selected"] as const),
    workspaceIds: s.array(s.string({ maxLength: 200 }), { maxItems: 1000 }),
    updatedAt: s.number(),
    updatedById: s.string(),
    updatedByName: s.string(),
  },
  { unique: [["key"]] },
);

/** Every change to the record, with who made it and what it was before: placement is a decision people review. */
export const orgEveHistory = app.auditTrail("orgeve_history", { subjects: ["settings"] as const });

export const KEY = "organization";

export type OrgEve = { id: string; grantRef?: string; ask: boolean; meetings: boolean; workspaces: "all" | "none" | "selected"; workspaceIds: string[]; updatedAt: number; updatedById: string; updatedByName: string };

export async function orgEve(ctx: { db: { find(c: any, f?: any, o?: any): Promise<any[]> } }): Promise<OrgEve | null> {
  const [row] = await ctx.db.find(orgEveSettings, { key: KEY }, { limit: 1 });
  return (row as OrgEve) ?? null;
}

/** Whether a saved record lets her be used in this place (and, for workspaces, in this one). Needs the grant. */
export function placed(row: OrgEve | null, place: Place, workspaceId?: string | null): boolean {
  if (!row?.grantRef) return false;
  if (place === "ask") return row.ask;
  if (place === "meetings") return row.meetings;
  if (!workspaceId) return false;
  return row.workspaces === "all" || (row.workspaces === "selected" && row.workspaceIds.includes(workspaceId));
}

/** The session's workspace has her (@eve answers there through Org EVE). */
export async function inThisWorkspace(ctx: any): Promise<boolean> {
  return placed(await orgEve(ctx), "workspaces", ctx.auth?.tenant?.id ?? null);
}

/**
 * Whether a place is closed by an administrator's decision. No record: nothing was decided, so the place keeps its
 * own configuration (Meetings, Ask). A record: its placement decides.
 */
export async function closedBy(ctx: any, place: "ask" | "meetings"): Promise<boolean> {
  const row = await orgEve(ctx);
  return row !== null && !row[place];
}
