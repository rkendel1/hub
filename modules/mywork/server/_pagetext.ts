/**
 * What reading a page produces, and the text helpers both page readers use (no network, no Node): the outcome record,
 * readable text from HTML, verbatim-quote checks, and the one seam every caller reads pages through.
 *
 * Which reader is behind the seam depends on where Hub runs (package.json "imports" #pages): on a FeltKit server,
 * _pages.ts reads public pages itself; in an AppBoundry artifact, _pages_artifact.ts reads none (see there).
 */
export type PageStatus = "read" | "unavailable" | "extraction-failed" | "not-allowed";

export interface PageRead {
  url: string;
  /** Where it ended up after redirects. */
  finalUrl: string;
  status: PageStatus;
  httpStatus: number | null;
  title: string;
  text: string;
  detail: string;
  ms: number;
}

const MAX_TEXT = 20_000;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™" };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, e: string) => {
  if (e[0] === "#") {
    const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
  }
  return ENTITIES[e.toLowerCase()] ?? all;
});

/** Readable text from HTML: title, meta description, then the body's text in reading order. */
export function htmlText(html: string): { title: string; text: string } {
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim()).slice(0, 300);
  const meta = decode(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1] ?? /<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i.exec(html)?.[1] ?? "").trim();
  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(p|div|section|article|header|footer|li|ul|ol|h[1-6]|br|tr|td|th|table|main|aside|nav|blockquote|dd|dt)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const lines = decode(body).split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 1);
  const text = [meta, ...lines].filter(Boolean).join("\n").slice(0, MAX_TEXT);
  return { title, text };
}

/** Whitespace- and case-insensitive containment: whether a quote is verbatim in a page's text. */
export function quoted(quote: string, text: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();
  const q = norm(quote);
  return q.length >= 12 && norm(text).includes(q);
}

export type Reader = (url: string, options: { signal?: AbortSignal }) => Promise<PageRead>;
/**
 * The one page reader every caller uses (research, the chat's web.read): the deployment's readPage, unless a test
 * has put one in place (the test runtime loads the application as its own module graph, so the seam is
 * process-wide, by symbol).
 */
export const PAGE_READER = Symbol.for("personalos.research.pageReader");
export const pageReaderOf = (fallback: Reader) => ({ read: ((url, options) => ((globalThis as Record<symbol, Reader | undefined>)[PAGE_READER] ?? fallback)(url, options)) as Reader });
