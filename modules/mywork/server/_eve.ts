/**
 * What is addressed to the organization's EVE: "ask Eve to …", "@eve …", "Eve, …". Deterministic: the person names her,
 * rules notice, never a model. Returns what to ask her, or null when the message is for Anywhere Aide.
 */
export function eveRequest(text: string): string | null {
  const m = /^\s*(?:(?:hey|hi|ok|okay)[,\s]+)?(?:@eve\b[,:]?|ask\s+eve\b[,:]?(?:\s+to\b)?|eve\s*[,:])\s*([\s\S]*)$/i.exec(text);
  const rest = m?.[1]?.trim();
  return rest ? rest : null;
}

/** How long after asking Anywhere Aide keeps looking for her answer. */
export const FOLLOW_FOR_MS = 30 * 60_000;
export const nextDelay = (elapsedMs: number) => (elapsedMs < 30_000 ? 2_000 : elapsedMs < 180_000 ? 10_000 : 30_000);
