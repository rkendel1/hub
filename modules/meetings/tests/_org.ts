import { api } from "../../../feltkit/_generated/api.js";

/** The organization's agents the tests use, registered by an administrator (ada), as a deployment would. */
export async function registerAgents(t: any, ids: string[] = ["claude", "apikey-bot", "eve", "other-agent"]) {
  for (const principalId of ids) await t.as("ada").mutation(api.meetings_orgagents.register, { principalId, name: principalId });
}
