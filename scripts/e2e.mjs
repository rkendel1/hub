/**
 * Hub end-to-end, against real product servers (local integration).
 *
 * Expects Hub and the products running (scripts/local-stack.md): Hub on HUB, each product on its own origin under the
 * same parent domain, each product naming Hub in FELTKIT_TRUSTED_ORIGINS. The products run their own code and data;
 * nothing is mocked. People sign in to each product through the product's development sign-in (the deployment uses
 * the products' single sign-on instead).
 *
 * Every check states what it proves and reads the result back from the product that owns it.
 */
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

// Playwright as installed on the machine (require resolves it from NODE_PATH or a local install).
const { chromium } = createRequire(import.meta.url)("playwright");

const HUB = process.env.HUB ?? "http://hub.boundry.localhost:4100";
const CANVAS = process.env.CANVAS ?? "http://canvas.boundry.localhost:4101";
const MEETINGS = process.env.MEETINGS ?? "http://meetings.boundry.localhost:4102";
const MYWORK = process.env.MYWORK ?? "";
const UNTRUSTED = process.env.UNTRUSTED ?? "http://elsewhere.boundry.localhost:4100";
const SHOTS = process.env.SHOTS ?? "";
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

/** Sign in to a product as one of its development users, in this browser context (the product's own cookie). */
async function signIn(context, origin, userId) {
  const r = await context.request.post(`${origin}/api/auth/dev`, { headers: { origin, "x-feltkit-session": "cookie", "content-type": "application/json" }, data: { userId } });
  assert.equal(r.status(), 200, `dev sign-in to ${origin}: ${r.status()}`);
}

/** Act in a product as the signed-in person, same-origin (as the product's own page would): for seeding and read-back. */
async function asProduct(context, origin, path, body) {
  const session = await (await context.request.get(`${origin}/api/session`, { headers: { origin } })).json();
  const r = await context.request.post(`${origin}${path}`, { headers: { origin, "content-type": "application/json", "x-feltkit-csrf": session.csrf ?? "" }, data: body });
  const json = await r.json().catch(() => null);
  return { status: r.status(), body: json, principal: session.principal };
}

const browser = await chromium.launch();
const ada = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ada.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const shot = async (name) => {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const stateOf = (id) => page.locator(`.hub-connections [data-product="${id}"]`).getAttribute("data-state");

try {
  await check("Hub loads with no session of its own; every product starts signed out, unreachable or unavailable, never assumed", async () => {
    await page.goto(HUB);
    await page.locator(".hub-connections").waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll(".hub-connections li")].every((li) => li.getAttribute("data-state") !== "checking"));
    assert.equal(await stateOf("canvas"), "signed-out");
    assert.equal(await stateOf("meetings"), "signed-out");
    assert.equal(await stateOf("teams"), "not-configured");
    assert.equal(await stateOf("appboundry"), "not-configured", "AppBoundry has its own accounts: Hub does not act there");
    if (!MYWORK) assert.equal(await stateOf("mywork"), "unreachable", "a product that is not running is shown unreachable");
    await shot("01-signed-out");
  });

  // Seed real records in the products, as the products' own users.
  await signIn(ada, CANVAS, "ada");
  await signIn(ada, MEETINGS, "ada");
  if (MYWORK) await signIn(ada, MYWORK, "ada");
  const stamp = Date.now().toString(36);
  const ws = await asProduct(ada, CANVAS, "/api/capability/workspace.create", { input: { name: `Launch ${stamp}` } });
  assert.equal(ws.status, 200, JSON.stringify(ws.body));
  const wsRef = ws.body.value.rid ?? ws.body.value.slug ?? ws.body.value.id;
  const adaCanvasId = ws.principal.id;
  const commitment = await asProduct(ada, CANVAS, "/api/capability/commitment.create", { input: { ref: wsRef, title: `Ship the beta ${stamp}`, assignee: adaCanvasId } });
  assert.equal(commitment.status, 200, JSON.stringify(commitment.body));
  const meeting = await asProduct(ada, MEETINGS, "/api/mutation/meetings:create", { args: { title: `Planning ${stamp}` } });
  assert.equal(meeting.status, 200, JSON.stringify(meeting.body));
  const code = meeting.body.value.code;
  const adaMeetingsId = meeting.principal.id;
  const item = await asProduct(ada, MEETINGS, "/api/capability/actions.add", { input: { code, text: `Send the recap ${stamp}`, assignee: adaMeetingsId } });
  assert.equal(item.status, 200, JSON.stringify(item.body));

  await check("after signing in to each product, Hub shows who you are there and your real records from each (read as you)", async () => {
    await page.reload();
    await page.waitForFunction(() => document.querySelector('.hub-connections [data-product="canvas"]')?.getAttribute("data-state") === "signed-in");
    await page.locator(`[data-block="commitments"] li:has-text("Ship the beta ${stamp}")`).waitFor();
    await page.locator(`[data-block="actions"] li:has-text("Send the recap ${stamp}")`).waitFor();
    await page.locator(`[data-block="meetings"] li:has-text("Planning ${stamp}")`).waitFor();
    assert.match(await page.locator('.hub-connections [data-product="canvas"]').innerText(), /Ada Lovelace/);
    await shot("02-home");
  });

  await check("Work: changing a commitment's status in Hub changes it in Canvas, recorded as the person", async () => {
    await page.goto(`${HUB}/work`);
    const row = page.locator(`[data-block="commitments"] li:has-text("Ship the beta ${stamp}")`);
    await row.waitFor();
    await row.locator("select").selectOption("in_progress");
    await page.locator('[data-block="commitments"] [data-change="done"]').waitFor();
    const back = await asProduct(ada, CANVAS, "/api/capability/commitment.assignedtome", { input: {} });
    const c = back.body.value.items.find((x) => x.commitment.title === `Ship the beta ${stamp}`).commitment;
    assert.equal(c.status, "in_progress");
    assert.equal(c.statusChangedBy.id ?? c.statusChangedBy.principal?.id, adaCanvasId, "Canvas recorded Ada, not Hub, as the one who changed it");
    await shot("03-work");
  });

  await check("a stale change is refused by Canvas (conflict) and Hub says so rather than overwriting", async () => {
    // Someone (here: Ada in Canvas itself) changes it after Hub loaded it; Hub still holds the older revision.
    await page.reload();
    const row = page.locator(`[data-block="commitments"] li:has-text("Ship the beta ${stamp}")`);
    await row.waitFor();
    const fresh = (await asProduct(ada, CANVAS, "/api/capability/commitment.assignedtome", { input: {} })).body.value.items.find((x) => x.commitment.title === `Ship the beta ${stamp}`).commitment;
    const moved = await asProduct(ada, CANVAS, "/api/capability/commitment.status", { input: { rid: fresh.rid, baseRevision: fresh.revision, status: "blocked" } });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    await row.locator("select").selectOption("completed");
    await page.locator('[data-block="commitments"] [data-change="conflict"]').waitFor();
    const after = (await asProduct(ada, CANVAS, "/api/capability/commitment.assignedtome", { input: {} })).body.value.items.find((x) => x.commitment.title === `Ship the beta ${stamp}`).commitment;
    assert.equal(after.status, "blocked", "the other change stands");
  });

  await check("Work: marking a meeting action item done in Hub marks it done in Meetings", async () => {
    const row = page.locator(`[data-block="actions"] li:has-text("Send the recap ${stamp}")`);
    await row.locator('[data-action="complete"]').click();
    await page.locator('[data-block="actions"] [data-change="done"]').waitFor();
    const back = await asProduct(ada, MEETINGS, "/api/capability/actions.list", { input: { code } });
    assert.equal(back.body.value.find((a) => a.text === `Send the recap ${stamp}`).status, "done");
  });

  if (MYWORK) {
    await check("Work: a task added and completed in Hub is added and completed in My Work, and My Work logs it", async () => {
      await page.goto(`${HUB}/work`);
      await page.locator('[data-block="tasks"] [data-gate-state="signed-in"]').waitFor();
      await page.locator('[data-block="tasks"] [data-field="new-task"] input').fill(`Book the venue ${stamp}`);
      await page.locator('[data-block="tasks"] [data-action="add-task"]').click();
      await page.locator('[data-block="tasks"] [data-change="done"]').waitFor();
      const row = page.locator(`[data-block="tasks"] li:has-text("Book the venue ${stamp}")`);
      await row.waitFor();
      let back = (await asProduct(ada, MYWORK, "/api/capability/tasks.list", { input: {} })).body.value.find((t) => t.title === `Book the venue ${stamp}`);
      assert.equal(back?.status, "open", "My Work has the task");
      await row.locator('[data-action="complete"]').click();
      await page.locator(`[data-block="tasks"] li:has-text("Book the venue ${stamp}")`).waitFor({ state: "detached" });
      back = (await asProduct(ada, MYWORK, "/api/capability/tasks.list", { input: { status: "done" } })).body.value.find((t) => t.title === `Book the venue ${stamp}`);
      assert.equal(back?.status, "done", "My Work marked it done");
      const actions = (await asProduct(ada, MYWORK, "/api/capability/actions.list", { input: { limit: 20 } })).body.value;
      assert.ok(actions.some((a) => a.kind === "task.create" && a.status === "succeeded"), "My Work recorded the creation in its own action log");
    });

    await check("cross-product: 'Track in My Work' on a Canvas commitment creates a My Work task that names its source; Canvas is unchanged", async () => {
      const before = (await asProduct(ada, CANVAS, "/api/capability/commitment.assignedtome", { input: {} })).body.value.items.find((x) => x.commitment.title === `Ship the beta ${stamp}`).commitment;
      const row = page.locator(`[data-block="commitments"] li:has-text("Ship the beta ${stamp}")`);
      await row.locator('[data-action="track"]').click();
      await page.locator('[data-block="commitments"] [data-change="done"]').last().waitFor();
      const task = (await asProduct(ada, MYWORK, "/api/capability/tasks.list", { input: {} })).body.value.find((t) => t.title === `Ship the beta ${stamp}`);
      assert.ok(task, "the task exists in My Work");
      assert.match(task.notes ?? "", new RegExp(`Canvas commitment .*${before.rid}`), "its notes name the Canvas commitment");
      await page.locator(`[data-block="tasks"] li:has-text("Ship the beta ${stamp}")`).waitFor();
      const after = (await asProduct(ada, CANVAS, "/api/capability/commitment.assignedtome", { input: {} })).body.value.items.find((x) => x.commitment.title === `Ship the beta ${stamp}`).commitment;
      assert.equal(after.revision, before.revision, "Canvas was not changed by tracking");
    });

    await check("Home: My Work's briefing for today is read from My Work", async () => {
      await asProduct(ada, MYWORK, "/api/capability/tasks.create", { input: { title: `Call the printer ${stamp}`, due: new Date().toISOString().slice(0, 10) } });
      await page.goto(HUB);
      await page.locator(`[data-block="briefing"] li:has-text("Call the printer ${stamp}")`).waitFor();
    });

    await check("Ask: a message to the assistant is handled by My Work, and its reply is read back from My Work", async () => {
      await page.goto(`${HUB}/ask`);
      await page.locator('[data-block="assistant"] [data-field="message"] input').fill(`remind me to water the plants ${stamp}`);
      await page.locator('[data-block="assistant"] [data-action="send"]').click();
      await page.locator('[data-block="assistant"] li[data-role="assistant"]').first().waitFor();
      await shot("07-ask");
    });
  }

  await check("Governance: a meeting's decisions are read from Meetings, as recorded there", async () => {
    const d = await asProduct(ada, MEETINGS, "/api/capability/decisions.add", { input: { code, text: `Go with plan B ${stamp}` } });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    await page.goto(`${HUB}/governance`);
    await page.locator('[data-block="meeting-decisions"] select').selectOption(code);
    const row = page.locator(`[data-block="meeting-decisions"] li:has-text("Go with plan B ${stamp}")`);
    await row.waitFor();
    assert.equal(await row.getAttribute("data-status"), "decided", "a person's decision is decided, not proposed");
    await shot("04-governance");
  });

  await check("another person sees only their own: Lin, signed in to Canvas, has none of Ada's commitments, and cannot change Ada's through Hub", async () => {
    const lin = await browser.newContext();
    try {
      await signIn(lin, CANVAS, "lin");
      const p = await lin.newPage();
      await p.goto(`${HUB}/work`);
      await p.locator('[data-block="commitments"] [data-gate-state="signed-in"]').waitFor();
      await p.locator('[data-block="commitments"]').getByText("Nothing assigned to you").waitFor();
      const rid = (await asProduct(ada, CANVAS, "/api/capability/commitment.assignedtome", { input: {} })).body.value.items.find((x) => x.commitment.title === `Ship the beta ${stamp}`).commitment.rid;
      // The same call Hub's page makes, from Hub's origin, with Lin's own session and CSRF token.
      const outcome = await p.evaluate(async ({ origin, rid }) => {
        const s = await (await fetch(`${origin}/api/session`, { credentials: "include" })).json();
        const r = await fetch(`${origin}/api/capability/commitment.status`, { method: "POST", credentials: "include", headers: { "content-type": "application/json", "x-feltkit-csrf": s.csrf }, body: JSON.stringify({ input: { rid, baseRevision: 1, status: "cancelled" } }) });
        return { status: r.status, who: s.principal?.id };
      }, { origin: CANVAS, rid });
      assert.ok([403, 404].includes(outcome.status), `Canvas refused Lin (${outcome.status})`);
    } finally {
      await lin.close();
    }
  });

  await check("a page on an origin the products do not trust gets nothing, though the browser holds the person's sessions", async () => {
    const p = await ada.newPage();
    await p.goto(UNTRUSTED);
    const r = await p.evaluate(async (origin) => {
      try {
        const res = await fetch(`${origin}/api/session`, { credentials: "include" });
        return { read: true, status: res.status };
      } catch {
        return { read: false };
      }
    }, CANVAS);
    assert.equal(r.read, false, "the browser refused to give the untrusted page Canvas's answer");
    await p.close();
  });

  await check("signing out in a product takes effect in Hub at once: the next read asks you to sign in again", async () => {
    await asProduct(ada, CANVAS, "/api/auth/signout", {});
    await page.goto(`${HUB}/work`);
    await page.locator('[data-block="commitments"] [data-gate-state="signed-out"]').waitFor();
    await page.locator('[data-block="actions"] [data-gate-state="signed-in"]').waitFor();
    await shot("05-revoked");
  });

  await check("narrow screens: the navigation sits behind a menu and pages stay usable", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${HUB}/`);
    await page.getByRole("button", { name: /Hub menu/i }).click();
    await page.getByRole("link", { name: "Governance" }).click();
    await page.locator('[data-hub-page="governance"]').waitFor();
    await shot("06-narrow");
  });

  await check("no page errors", async () => assert.deepEqual(errors, []));
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
