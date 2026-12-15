/**
 * Hub end-to-end: the one application in a real browser against `feltkit dev` (HUB, default http://localhost:4100).
 *
 * Regression for the federated build's fifteen browser checks, restated for one application: one sign-in and one
 * session for everything; every module's screens inside Hub's shell; changes made in Hub are the modules' own records,
 * read back through the module's own functions; another person sees only their own; nothing leaves the origin.
 * Records are seeded through the application's own HTTP API as the signed-in person (the same calls the page makes).
 *
 * A deployment whose people sign in elsewhere (Hub on AppBoundry signs people in through AuthBoundry) is checked the
 * same way: HUB_SESSIONS names a JSON file { "<person>": { "cookie": "<name>=<value>", "id": "<principal id>" } } with
 * each person's session as their browser holds it after signing in, and their principal id there. Nothing else changes.
 */
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";

const { chromium } = createRequire(import.meta.url)("playwright");

const HUB = process.env.HUB ?? "http://localhost:4100";
const SHOTS = process.env.SHOTS ?? "";
const SESSIONS = process.env.HUB_SESSIONS ? JSON.parse(readFileSync(process.env.HUB_SESSIONS, "utf8")) : null;
/** A person's principal id: the development user's own id, or theirs where the deployment signs them in. */
const ID = (person) => SESSIONS?.[person]?.id ?? person;
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`ok    ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error: String(error?.message ?? error).split("\n")[0] });
    console.log(`FAIL  ${name}\n      ${String(error?.message ?? error).split("\n").slice(0, 3).join("\n      ")}`);
  }
};

/** Sign in as a development user (the deployment uses single sign-on instead): Hub's own cookie. */
async function signIn(context, userId) {
  if (SESSIONS) {
    const [name, ...value] = SESSIONS[userId].cookie.split("=");
    // As the browser holds it: a __Host-/__Secure- cookie is Secure, host-only, Path=/ (a loopback HUB is a secure context).
    const secure = /^__(Host|Secure)-/.test(name) || HUB.startsWith("https:");
    await context.addCookies([{ name, value: value.join("="), domain: new URL(HUB).hostname, path: "/", secure, httpOnly: true, sameSite: "Lax" }]);
    return;
  }
  const r = await context.request.post(`${HUB}/api/auth/dev`, { headers: { origin: HUB, "x-feltkit-session": "cookie", "content-type": "application/json" }, data: { userId } });
  assert.equal(r.status(), 200, `dev sign-in: ${r.status()}`);
}

/** Call one of Hub's functions as the signed-in person, same-origin, as the page does. */
async function call(context, kind, fn, args) {
  const session = await (await context.request.get(`${HUB}/api/session`, { headers: { origin: HUB } })).json();
  const r = await context.request.post(`${HUB}/api/${kind}/${fn}`, { headers: { origin: HUB, "content-type": "application/json", "x-feltkit-csrf": session.csrf ?? "" }, data: { args } });
  const body = await r.json().catch(() => null);
  return { status: r.status(), value: body?.value, body, principal: session.principal };
}

// A deployment served with a private certificate authority (a test's): HUB_TLS_SPKI pins that one certificate's key, so the
// browser trusts it and nothing else it would not already trust.
const browser = await chromium.launch(process.env.HUB_TLS_SPKI ? { args: [`--ignore-certificate-errors-spki-list=${process.env.HUB_TLS_SPKI}`] } : {});
const ada = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ada.newPage();
const errors = [];
const elsewhere = new Set();
page.on("pageerror", (e) => errors.push(String(e)));
page.on("request", (r) => {
  const u = new URL(r.url());
  if (!["data:", "blob:"].includes(u.protocol) && u.origin !== new URL(HUB).origin) elsewhere.add(u.origin);
});
const shot = async (name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const main = (id) => page.locator(`[data-hub-page="${id}"]`);

try {
  await check("signed out, Hub shows its one sign-in; it asks for no product sign-ins", async () => {
    const fresh = await browser.newContext();
    const p = await fresh.newPage();
    // Development signs the first dev user in on load; a workspace invitation page stays signed out.
    await p.goto(`${HUB}/invite`);
    const session = await (await fresh.request.get(`${HUB}/api/session`, { headers: { origin: HUB } })).json();
    assert.equal(session.principal ?? null, null);
    assert.equal(await p.getByText(/Sign in to (Canvas|Meetings|My Work)/).count(), 0);
    await fresh.close();
  });

  await signIn(ada, "ada");
  const stamp = Date.now().toString(36);
  const ws = await call(ada, "mutation", "canvas_workspaces:create", { name: `Launch ${stamp}` });
  assert.equal(ws.status, 200, JSON.stringify(ws.body));
  const wsRef = ws.value.slug ?? ws.value.rid;
  const commitment = await call(ada, "mutation", "canvas_commitments:create", { ref: wsRef, title: `Ship the beta ${stamp}`, assignee: ws.principal.id });
  assert.equal(commitment.status, 200, JSON.stringify(commitment.body));
  const meeting = await call(ada, "mutation", "meetings_meetings:create", { title: `Planning ${stamp}` });
  assert.equal(meeting.status, 200, JSON.stringify(meeting.body));
  const code = meeting.value.code;
  await call(ada, "mutation", "meetings_calls:join", { code });
  const item = await call(ada, "mutation", "meetings_actions:add", { code, text: `Send the recap ${stamp}`, assignee: ID("ada") });
  assert.equal(item.status, 200, JSON.stringify(item.body));

  await check("one session: signed in once, every module answers as the same person", async () => {
    const who = new Set();
    for (const [fn, args] of [["mywork_settings:get", {}], ["meetings_meetings:list", {}], ["canvas_workspaces:mine", {}]]) {
      const r = await call(ada, "query", fn, args);
      assert.equal(r.status, 200, `${fn}: ${JSON.stringify(r.body)}`);
      who.add(r.principal?.id);
    }
    assert.deepEqual([...who], [ID("ada")]);
    const cookies = await ada.cookies();
    assert.ok(cookies.length > 0 && cookies.every((c) => c.domain === new URL(HUB).hostname), "only Hub's own cookie");
  });

  await check("Today shows your day, your meeting action items and your workspace commitments, in one page", async () => {
    await page.goto(`${HUB}/`);
    await main("today").waitFor();
    await page.locator('[data-block="action-items"]').getByText(`Send the recap ${stamp}`).waitFor();
    await page.locator('[data-block="commitments"]').getByText(`Ship the beta ${stamp}`).waitFor();
    await page.locator(".hub-mod-mywork .screen-head h1").waitFor();
    await shot("01-today");
  });

  await check("workflow: 'Add to my tasks' turns the action item into your task, once, and says so", async () => {
    const row = page.locator(`[data-action-item="${item.value.id}"]`);
    await row.getByTestId("to-task").click();
    await row.getByTestId("in-tasks").waitFor();
    const tasks = await call(ada, "query", "mywork_tasks:list", {});
    assert.equal(tasks.value.filter((t) => t.title === `Send the recap ${stamp}`).length, 1);
    const again = await call(ada, "mutation", "workflows:actionItemToTask", { actionItemId: item.value.id });
    assert.equal(again.value.created, false);
    await page.getByRole("link", { name: "Tasks" }).first().click();
    await main("tasks").getByText(`Send the recap ${stamp}`).waitFor();
    await shot("02-tasks");
  });

  await check("Tasks: a task added in Hub is My Work's record, and My Work logs it with evidence", async () => {
    const add = await call(ada, "mutation", "mywork_tasks:create", { title: `Book the room ${stamp}` });
    assert.equal(add.status, 200, JSON.stringify(add.body));
    await main("tasks").getByText(`Book the room ${stamp}`).waitFor();
    const log = await call(ada, "query", "mywork_actions:list", {});
    assert.ok(log.value.some((a) => a.kind === "task.create" && a.evidence?.id === add.value.id && a.evidence.verified));
  });

  await check("Meetings: the list, and a meeting's recap, inside Hub's shell", async () => {
    await page.getByRole("link", { name: "Meetings" }).first().click();
    await main("meetings").locator(".hub-mod-meetings").getByText(`Planning ${stamp}`).first().waitFor();
    await page.goto(`${HUB}/m/${code}/recap`);
    await main("meetings").locator(".hub-mod-meetings").waitFor();
    await shot("03-meetings");
  });

  await check("Canvas: the list of boards, and a board itself, inside Hub's shell", async () => {
    await page.goto(`${HUB}/canvas`);
    await main("canvas").getByText(`Launch ${stamp}`).first().waitFor();
    await page.goto(`${HUB}/w/${encodeURIComponent(wsRef)}`);
    await page.locator('[data-collab-space-main="canvas"] [data-testid="work-toggle"]').waitFor();
    await shot("04-workspace");
  });

  await check("Settings opens with no error banner", async () => {
    await page.goto(`${HUB}/settings`);
    await main("settings").locator(".hub-mod-mywork").first().waitFor();
    await page.waitForTimeout(1500); // the screen's own loads (connections, permissions) settle
    assert.equal(await page.locator('[data-testid="notice"]').count(), 0, await page.locator('[data-testid="notice"]').allInnerTexts().then((t) => t.join(" | ")));
  });

  await check("Workspaces: a workspace (the sample one) and its conversations, inside Hub's shell", async () => {
    // Before there is a workspace, "Workspaces" is where one is made; once there is one, its channels are in the sidebar.
    const entry = page.getByRole("link", { name: "Workspaces" }).first();
    if (await entry.isVisible().catch(() => false)) await entry.click();
    else await page.locator('[data-testid^="nav-ch-"]', { hasText: "general" }).first().click();
    const ws = main("workspaces").locator(".hub-mod-multiplayer");
    await ws.waitFor();
    const sample = page.locator('[data-testid="sample-workspace"]');
    if (await sample.isVisible().catch(() => false)) await sample.click();
    await ws.getByText("general", { exact: false }).first().waitFor({ timeout: 20000 });
    await shot("05-workspaces");
  });

  await check("Workspaces: one sidebar: the workspace's channels and screens are Hub's own entries, each an address", async () => {
    await page.locator('[data-testid^="nav-ch-"]').first().waitFor({ timeout: 20000 });
    assert.equal(await page.locator("nav").count(), 1, "exactly one navigation landmark");
    assert.equal(await main("workspaces").locator(".sidebar, .topbar").count(), 0, "the workspace draws no sidebar or bar of its own");
    // A channel: its address names it, it is marked current, and the conversation shows it.
    const random = page.locator('[data-testid^="nav-ch-"]', { hasText: "random" }).first();
    await random.click();
    await page.waitForURL(/\/workspaces#\/c\//);
    assert.equal(await random.getAttribute("aria-current"), "page");
    await main("workspaces").locator(".conv-head", { hasText: "random" }).first().waitFor();
    // A workspace screen from the sidebar, and back by reload: the address keeps it.
    await page.locator('[data-testid="nav-people"]').click();
    await page.waitForURL(/\/workspaces#\/members$/);
    await main("workspaces").locator(".panel").waitFor();
    await page.reload();
    await main("workspaces").locator(".panel").waitFor({ timeout: 20000 });
    assert.equal(await page.locator('[data-testid="nav-people"]').getAttribute("aria-current"), "page");
    // The workspace's search sits in Hub's bar.
    await page.locator('[data-testid="workspace-search"]').fill("launch");
    await page.locator('[data-testid="workspace-search"]').press("Enter");
    await page.waitForURL(/\/workspaces#\/search\/launch$/);
    await shot("05b-one-sidebar");
    await page.locator('[data-testid^="nav-ch-"]', { hasText: "general" }).first().click();
    await page.waitForURL(/\/workspaces#\/c\//);
  });

  let started;
  await check("Workspaces: 'Start meeting' in a conversation opens a meeting its people are invited to, announced there", async () => {
    await main("workspaces").locator('[data-testid="start-meeting"]').first().click();
    await page.waitForURL(/\/m\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/);
    started = new URL(page.url()).pathname.slice(3);
    const mine = await call(ada, "query", "meetings_meetings:list", {});
    assert.ok(mine.value.some((m) => m.code === started), "the meeting is Ada's");
    await page.goto(`${HUB}/workspaces`);
    await main("workspaces").getByText(`/m/${started}`).first().waitFor();
    await shot("06-workspace-meeting-announced");
  });

  await check("Workspaces: the workspace canvas opens in Canvas, the same one each time", async () => {
    await page.locator('[data-testid="nav-canvas"]').click();
    await page.waitForURL(/\/w\//);
    const first = page.url();
    await page.locator('[data-collab-space-main="canvas"] [data-testid="work-toggle"]').waitFor();
    await shot("07-workspace-canvas");
    await page.goto(`${HUB}/workspaces`);
    await page.locator('[data-testid="nav-canvas"]').click();
    await page.waitForURL(/\/w\//);
    assert.equal(page.url(), first);
  });

  await check("a commitment's status changed in the workspace is recorded as the person who changed it", async () => {
    const r = await call(ada, "mutation", "canvas_commitments:setStatus", { rid: commitment.value.rid, baseRevision: commitment.value.revision, status: "in_progress" });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.value.statusChangedBy.id, ID("ada"));
  });

  await check("Ask: a message to the assistant is answered in the conversation", async () => {
    await page.goto(`${HUB}/ask`);
    await main("ask").locator("textarea").first().fill(`What is on my list? ${stamp}`);
    await main("ask").locator("textarea").first().press("Enter");
    await page.waitForURL(/\/ask\/[^/]+$/);
    await main("ask").locator(".msg.user").filter({ hasText: `What is on my list? ${stamp}` }).waitFor();
    // Answered: once the turn ends, the conversation's last message is the assistant's (the model's, or My Work's own
    // answer when no model is configured), stored with the conversation.
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-hub-page="ask"]');
      if (!root || root.querySelector(".bubble.typing, .bubble.streaming")) return false;
      const last = [...root.querySelectorAll(".msg")].at(-1);
      return !!last && last.classList.contains("assistant") && (last.textContent ?? "").trim().length > 0;
    }, null, { timeout: 60_000 });
    await shot("05-ask");
  });

  await check("Approvals: the assistant's proposed and recorded actions, in Hub's navigation", async () => {
    await page.goto(`${HUB}/approvals`);
    await main("approvals").locator(".hub-mod-mywork").waitFor();
  });

  await check("My Work's old in-app links land on the same screen", async () => {
    await page.goto(`${HUB}/#/tasks`);
    await page.waitForURL(`${HUB}/tasks`);
    await main("tasks").waitFor();
  });

  await check("another person sees only their own: Lin has none of Ada's items and cannot change Ada's", async () => {
    const lin = await browser.newContext();
    await signIn(lin, "lin");
    const items = await call(lin, "query", "meetings_actions:list", { mine: true });
    assert.equal(items.value.length, 0);
    const assigned = await call(lin, "query", "canvas_continuity:assignedToMe", {});
    assert.equal(assigned.value.items.length, 0);
    const tasks = await call(lin, "query", "mywork_tasks:list", {});
    assert.ok(!tasks.value.some((t) => t.title.includes(stamp)));
    const take = await call(lin, "mutation", "workflows:actionItemToTask", { actionItemId: item.value.id });
    assert.equal(take.body?.error?.code ?? take.body?.code, "NOT_FOUND", JSON.stringify(take.body));
    const change = await call(lin, "mutation", "canvas_commitments:setStatus", { rid: commitment.value.rid, baseRevision: commitment.value.revision + 1, status: "completed" });
    assert.notEqual(change.status, 200);
    await lin.close();
  });

  await check("narrow screens: the navigation sits behind a menu and pages stay usable", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${HUB}/`);
    await page.getByRole("button", { name: /Hub menu/i }).click();
    await page.getByRole("link", { name: "Approvals" }).click();
    await main("approvals").waitFor();
    // The drawer closes after choosing, and nothing is wider than the screen.
    await page.waitForFunction(() => document.querySelector('[aria-label*="Hub menu" i]')?.getAttribute("aria-expanded") !== "true");
    await page.waitForTimeout(400); // the drawer's closing animation, so the screenshot shows the page
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `the page is ${overflow}px wider than a 390px screen`);
    await shot("06-narrow");
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  await check("signing out ends the one session: every module refuses until you sign in again", async () => {
    const session = await (await ada.request.get(`${HUB}/api/session`, { headers: { origin: HUB } })).json();
    const r = await ada.request.post(`${HUB}/api/auth/signout`, { headers: { origin: HUB, "content-type": "application/json", "x-feltkit-csrf": session.csrf ?? "" }, data: {} });
    assert.ok(r.status() < 300, `signout: ${r.status()}`);
    for (const fn of ["mywork_tasks:list", "meetings_meetings:list", "canvas_workspaces:mine"]) {
      const after = await call(ada, "query", fn, {});
      assert.notEqual(after.status, 200, fn);
    }
  });

  await check("nothing left the origin: no cross-origin request from any page", async () => assert.deepEqual([...elsewhere], []));
  await check("no page errors", async () => assert.deepEqual(errors, []));
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
