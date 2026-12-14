/**
 * Multiplayer's workspace roles inside Hub. FeltKit holds them as "workspace-<role>" (feltkit/app.ts), because in a
 * session working in a workspace the role is held beside the person's Hub account roles, and those already include
 * "member", "admin" and "agent". Multiplayer's code reads the short name: apply localRole where a role comes from
 * FeltKit, and hubRole where one goes to it.
 */
export const ROLE_PREFIX = "workspace-";
export const localRole = (role: string | null | undefined): string => (role?.startsWith(ROLE_PREFIX) ? role.slice(ROLE_PREFIX.length) : role ?? "");
export const hubRole = (role: string): string => (role.startsWith(ROLE_PREFIX) ? role : ROLE_PREFIX + role);
