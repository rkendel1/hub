/**
 * The parts of each product's declared capability outputs that Hub reads. The products own these shapes (their AppPort
 * manifests); Hub reads only the fields named here and shows anything else as missing, never invented.
 */
export interface Task { id: string; title: string; notes?: string; status: "open" | "done"; priority: "low" | "normal" | "high"; due?: string }
export interface Briefing { name: string | null; date: string; focus: Task[]; overdue: Task[]; dueToday: Task[]; upcoming: Task[]; undated: number; attention: { inferredMemories: number; pendingApprovals: number; failedActions: number }; completedYesterday: number }
export interface Memory { id: string; kind: string; subject: string; content: string; status: "confirmed" | "inferred" }
export interface Project { id: string; name: string; description?: string; status: string }
export interface DocumentItem { id: string; name: string; note?: string; size: number; createdAt: number }
export interface ActionRecord { id: string; seq: number; kind: string; summary: string; status: "proposed" | "succeeded" | "failed" | "rejected"; approval: "none" | "required"; createdAt?: number }

export interface Meeting { id: string; code: string; title: string; hostName: string; scheduledFor?: number; live: boolean; attendees: number; lastCallAt?: number }
export interface ActionItem { id: string; meetingId: string; text: string; assigneeName?: string; dueAt?: number; status: "open" | "done" | "cancelled"; createdByName: string }
export interface MeetingDecision { id: string; meetingId: string; text: string; status?: "proposed" | "decided" | "superseded"; madeByName: string; decidedByName?: string; createdAt: number }

export interface Commitment { rid: string; workspaceRid: string; revision: number; title: string; description: string; status: "open" | "in_progress" | "blocked" | "completed" | "cancelled"; dueDate?: string }
export interface AssignedCommitment { workspace: { rid: string; name: string }; commitment: Commitment }

export interface EveWork { id: string; title: string; status: string; refs: number; updatedAt: number; outstanding?: string }
export interface ConnectedCapability { connection: string; application: string; capability: string; version: number; title: string; description: string; effect: string; available: boolean; policy: string }
