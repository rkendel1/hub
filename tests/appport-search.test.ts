/**
 * AppPort Search (@appport/search) as one of My Work's web search providers (modules/mywork/server/_search.ts,
 * app.ts `appportsearch`). The first two tests use a local stand-in that answers with the response shape a real
 * AppPort Search 0.1.0 returned (`sources: ["index", "web"]`, web not enabled there, so `partial`). The third runs
 * against a REAL AppPort Search only when APPPORT_SEARCH_TEST_URL and FELTKIT_CREDENTIAL_APPPORTSEARCH are set.
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createTestApp } from "@feltdb/feltkit/testing";
import { api } from "../feltkit/_generated/api.js";
import { appportSearchResults, SEARCH_PROVIDERS } from "../modules/mywork/server/_search.js";

const ctx = { context: { timeZone: "UTC", locale: "en-US" } };
/** A real instance, when given: read before the provider variables are cleared for the stand-in tests. */
const REAL = { url: process.env.APPPORT_SEARCH_TEST_URL, key: process.env.FELTKIT_CREDENTIAL_APPPORTSEARCH };
const PROVIDER_ENV = ["WEBSEARCH_URL", "OPENAISEARCH_URL", "APPPORT_SEARCH_URL", "FELTKIT_CREDENTIAL_APPPORTSEARCH"];
const saved: Record<string, string | undefined> = {};
before(() => { for (const k of PROVIDER_ENV) { saved[k] = process.env[k]; delete process.env[k]; } });
after(() => { for (const k of PROVIDER_ENV) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });

/** As a real AppPort Search 0.1.0 answered (trimmed): index results first, web not configured there. */
const RECORDED = {
  results: [
    { type: "document", title: "What is the Model Context Protocol (MCP)? - Model Context Protocol", url: "https://modelcontextprotocol.io/docs/getting-started/intro", description: "An open standard for connecting AI applications to external systems.", source: "index", labels: ["unverified"] },
    { type: "organization", title: "Model Context Protocol", url: "https://modelcontextprotocol.io/", description: "", source: "index", labels: ["self-declared", "unverified"] },
    { type: "website", title: "Model Context Protocol", url: "https://modelcontextprotocol.io/", description: "", source: "index", labels: ["self-declared", "unverified"] },
    { type: "mcp_server", title: "com.mcparmory/github", url: null, description: "Manage repositories, users, releases", source: "index", labels: ["self-declared", "unverified"] },
    { type: "webpage", title: "<b>MCP</b> servers", url: "https://example.org/mcp", description: "A page &amp; its snippet", source: "web", labels: ["provider-result", "unverified"] },
  ],
  sources: { index: { status: "ok", returned: 4 }, web: { status: "failed", error: { category: "not-configured" } } },
  partial: true,
};

test("AppPort Search's answer reads as pages research can cite: URL-less and repeated resources left out, labels kept", () => {
  const out = appportSearchResults(RECORDED);
  assert.deepEqual(out.map((r) => r.url), ["https://modelcontextprotocol.io/docs/getting-started/intro", "https://modelcontextprotocol.io/", "https://example.org/mcp"]);
  assert.equal(out[2]!.title, "MCP servers");
  assert.equal(out[2]!.description, "A page & its snippet");
  assert.deepEqual(out[0]!.extra, ["AppPort Search index: unverified"]);
  assert.deepEqual(out[2]!.extra, ["AppPort Search web result: provider-result, unverified"]);
  assert.deepEqual(appportSearchResults({ error: { code: "UNAUTHORIZED" } }), []);
  assert.deepEqual(SEARCH_PROVIDERS.map((p) => p.capability), ["websearch.search", "openaisearch.search", "appportsearch.search"], "a third provider; the first one configured answers");
});

test("configured alone, AppPort Search answers 'search the web': one POST /v1/search with the key as a bearer token, index and web asked", async () => {
  const seen: Array<{ method?: string; path?: string; auth?: string; body: unknown }> = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      seen.push({ method: req.method, path: req.url, auth: req.headers.authorization, body: JSON.parse(raw || "null") });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(RECORDED));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.APPPORT_SEARCH_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  process.env.FELTKIT_CREDENTIAL_APPPORTSEARCH = "test-appport-search-key";
  const t = await createTestApp();
  try {
    const r = await t.as("ada").action(api.mywork_turn.turn, { text: "search the web for model context protocol", clientId: "client-aps-1" }, ctx);
    assert.equal(r.reason, "web search via appport-search");
    const text = (await t.as("ada").query(api.mywork_conversations.messagesOf, { conversationId: r.conversationId })).at(-1)!.text;
    assert.match(text, /\[What is the Model Context Protocol \(MCP\)\? - Model Context Protocol\]\(https:\/\/modelcontextprotocol\.io\/docs\/getting-started\/intro\)/);
    assert.doesNotMatch(text, /mcparmory/, "a resource with no page is not offered as a link");
    assert.deepEqual(seen, [{ method: "POST", path: "/v1/search", auth: "Bearer test-appport-search-key", body: { q: "model context protocol", sources: ["index", "web"], limit: 10 } }]);
  } finally {
    await t.close();
    server.close();
    delete process.env.APPPORT_SEARCH_URL;
    delete process.env.FELTKIT_CREDENTIAL_APPPORTSEARCH;
  }
});

test("REAL AppPort Search: 'search the web' through Hub returns what that instance has indexed", { skip: !REAL.url || !REAL.key ? "set APPPORT_SEARCH_TEST_URL and FELTKIT_CREDENTIAL_APPPORTSEARCH (an instance with model context protocol pages ingested)" : false }, async () => {
  process.env.APPPORT_SEARCH_URL = REAL.url!;
  process.env.FELTKIT_CREDENTIAL_APPPORTSEARCH = REAL.key!;
  const t = await createTestApp();
  try {
    const r = await t.as("ada").action(api.mywork_turn.turn, { text: "search the web for model context protocol", clientId: "client-aps-real" }, ctx);
    assert.equal(r.reason, "web search via appport-search");
    const text = (await t.as("ada").query(api.mywork_conversations.messagesOf, { conversationId: r.conversationId })).at(-1)!.text;
    assert.match(text, /\]\(https:\/\/modelcontextprotocol\.io\//, "a page the instance indexed, linked");
  } finally {
    await t.close();
    delete process.env.APPPORT_SEARCH_URL;
    delete process.env.FELTKIT_CREDENTIAL_APPPORTSEARCH;
  }
});
