/**
 * The connected agent in an AppBoundry artifact (package.json "imports" #agent, condition "appboundry"): never
 * connected.
 *
 * On a FeltKit server, _agent.ts asserts a person to the connected agent with an identity token it signs itself, with
 * a private key from its environment. An AppBoundry application holds no signing key and cannot assert a person to
 * anyone: a person's agent work goes through the platform (ctx.agent, agenttasks@1), where the person's own delegation
 * is the authority. So here no request is ever handed to the connected agent; Anywhere Aide's own assistant answers,
 * exactly as on a FeltKit server where PERSONALOS_AGENT_URL is unset.
 */
export const IDENTITY_AUDIENCE = "appport-agent-identity";
export const ASSERTING_PARTY = "surfaces";
export const IDENTITY_TOKEN_SECONDS = 300;

export const agentConnected = (): boolean => false;

const notHere = (): never => {
  throw Object.assign(new Error("The connected agent is not available on AppBoundry: an application here cannot assert a person to an agent."), { code: "CONFIGURATION" });
};

export function identityToken(_person: string): string {
  return notHere();
}
export const submitWork = async (_person: string, _work: { objective: string; readOnly: boolean; surface: Record<string, string>; key: string }): Promise<unknown> => notHere();
export const lookupWork = async (_person: string, _key: string): Promise<unknown> => notHere();
export const readWork = async (_person: string, _workId: string): Promise<unknown> => notHere();
export const answerWork = async (_person: string, _workId: string, _answers: Array<{ interactionId: string; optionId?: string; text?: string }>): Promise<unknown> => notHere();
export const cancelWork = async (_person: string, _workId: string): Promise<unknown> => notHere();
