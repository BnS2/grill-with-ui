// The phone layout decisions, each checked at 390x844, 360x780 and 1280 wide against a real server:
// the page keeps its place, the visual fits the screen, and Finish opens a summary first.
// Chromium phone emulation only; this is not real iPhone Safari.
// PLAYWRIGHT_PKG=/path/to/@playwright/test/index.mjs node test/mobile-layout.e2e.mjs
// Optional GRILL_EVIDENCE_DIR saves screenshots.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_PKG || "@playwright/test");
const evidence = process.env.GRILL_EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
const server = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
const env = { ...process.env, GRILL_HOME: mkdtempSync(join(tmpdir(), "grill-mobile-")) };
const cli = (args, input) => execFileSync(process.execPath, [server, ...args], { env, encoding: "utf8", input, cwd: env.GRILL_HOME });
const results = [];
const check = (name, ok, extra = "") => { results.push({ name, ok: !!ok }); if (!ok) console.log("FAIL", name, extra); };

const para = "A body long enough that the card scrolls on a phone. ".repeat(6);
const ratings = { ux: "good", correct: "good", risk: "mixed", cost: "poor" };
const question = (id, extra = {}) => ({ id, round: 1, title: `Question ${id.toUpperCase()}`, body: para,
  options: [{ k: "A", text: "First way, in a sentence that wraps on a phone screen.", ratings, reasons: { risk: "Undoing it later needs a migration.", cost: "Runs on every page load." } }, { k: "B", text: "Second way.", ratings: { ux: "good" } }],
  rec: { option: "A", why: "It fits." }, ...extra });
const board = (label, h) => `<figure data-label="${label}" style="margin:0;height:${h}px;border-bottom:1px solid #ccc"><figcaption>${label}</figcaption></figure>`;
const visualHtml = `<!doctype html><meta name="viewport" content="width=device-width"><title>fixture</title><body style="margin:0">
${board("B1 · List", 900)}${board("B2 · Card", 900)}${board("B3 · Shared", 900)}
<script>
window.got = [];
addEventListener("message", (e) => { if (e.source !== parent) return; window.got.push(e.data);
  if (e.data.type === "grill-show") { const f = [...document.querySelectorAll("figure")].find((x) => x.dataset.label === e.data.label); if (f) scrollTo(0, f.offsetTop); } });
// a drawn image of the asked size, so the full-screen view has something real to fit
window.zoom = (w, h, at = 1, of = 3) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
  g.fillStyle = "#fde68a"; g.fillRect(0, 0, w, h); g.fillStyle = "#b91c1c"; g.fillRect(0, 0, w, 20); g.fillRect(0, h - 20, w, 20);
  parent.postMessage({ type: "grill-zoom", src: c.toDataURL("image/png"), label: "Board " + at, kind: "image", at, of }, "*"); };
addEventListener("message", (e) => { if (e.data.type === "grill-zoom-step") { const at = (window.at || 1) + e.data.dir; if (at < 1 || at > 3) return; window.at = at; window.zoom(1440, 900, at); } });
</script></body>`;

const { session } = JSON.parse(cli(["new", "--topic", "Mobile layout"]));
const patch = (p) => cli(["patch", "--session", session], JSON.stringify(p));
const events = () => readFileSync(join(session, "events.jsonl"), "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
writeFileSync(join(session, "visual.html"), visualHtml);
const child = spawn(process.execPath, [server, "serve", "--session", session], { env, stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    let out = ""; const t = setTimeout(() => reject(new Error("Server did not become ready")), 5000);
    child.stdout.on("data", (c) => { out += c; const line = out.split("\n").find((s) => s.includes('"type":"ready"')); if (line) { clearTimeout(t); resolve(JSON.parse(line).url); } });
  });
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  for (const [width, height] of [[390, 844], [360, 780], [1280, 800]]) {
    const phone = width < 761, at = `${width}:`;
    // every width starts from the same recorded state
    patch({ agent: { status: "waiting", handled: events().length }, note: null, summary: null, finished: null, visual: null, questions: [] });
    const st = JSON.parse(readFileSync(join(session, "state.json"), "utf8")); st.questions = []; st.created = new Date().toISOString();
    writeFileSync(join(session, "state.json"), JSON.stringify(st));
    patch({ questions: [question("q1", { figures: ["B1 · List", "B3 · Shared"] }), question("q2", { figures: ["B2 · Card"] }), question("q3", { figures: ["B3 · Shared"] }), question("q4"), question("q5"), question("q6")],
      visual: { kind: "prototype", version: 1, note: "a version note long enough to stretch the strip far past the edge of any phone screen if nothing stops it ".repeat(3), thread: [] } });
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    const shot = async (name) => { if (evidence) await page.screenshot({ path: join(evidence, `${width}-${name}.png`) }); };
    const settle = () => page.waitForTimeout(200);
    const press = (l) => (phone ? l.tap() : l.click());
    const frame = page.frameLocator("#visual-frame");
    const inFrame = (fn, arg) => frame.locator("body").evaluate(fn, arg);
    const state = (fn) => page.waitForFunction(fn, null, { timeout: 5000 });
    const acts = () => events().at(-1).actions;
    await page.goto(url); await page.locator(".card").waitFor();

    // ---- the page keeps its place ----
    const optTop = () => page.locator('.opt[data-opt="B"]').evaluate((el) => el.getBoundingClientRect().top);
    if (phone) await page.evaluate(() => scrollTo(0, 420)); else await page.locator("main").evaluate((m) => { m.scrollTop = 60; });
    await settle();
    let was = await optTop();
    await press(page.locator('.opt[data-opt="B"]')); await settle();
    check(`${at} tapping an option leaves the page where it is`, Math.abs((await optTop()) - was) <= 1, `${was} → ${await optTop()}`);
    await shot("option-tapped");
    was = await optTop();
    patch({ note: "The agent wrote a note above the list while you were reading, long enough to take two lines." });
    await page.locator("nav .note").waitFor({ state: "attached" }); await settle();
    check(`${at} an agent update leaves the page where it is`, Math.abs((await optTop()) - was) <= 1, `${was} → ${await optTop()}`);
    await page.locator("#thread-in").scrollIntoViewIfNeeded(); await page.locator("#thread-in").fill("typing"); await settle();
    const boxTop = () => page.locator("#thread-in").evaluate((el) => el.getBoundingClientRect().top);
    was = await boxTop();
    patch({ questions: [{ id: "q1", thread: [{ who: "agent", text: "A reply that lands above the box. ".repeat(8) }] }] });
    await page.locator("aside .msg.agent").waitFor(); await settle();
    check(`${at} a reply landing while you type leaves the box where it is`, Math.abs((await boxTop()) - was) <= 1 && await page.evaluate(() => document.activeElement.id) === "thread-in", `${was} → ${await boxTop()}`);
    await page.locator("#thread-in").fill("");
    await page.locator("nav").evaluate((n) => { n.scrollTop = 40; });
    const navWas = await page.locator("nav").evaluate((n) => n.scrollTop);
    patch({ note: "Another note, the same length as before so the list keeps its height, over two lines again." }); await page.waitForTimeout(1300);
    check(`${at} the question list keeps its own scroll through an update`, (await page.locator("nav").evaluate((n) => n.scrollTop)) === navWas);

    // ---- the visual fits the screen ----
    await page.evaluate(() => scrollTo(0, 0));
    await press(page.locator(phone ? "#view-switch" : "#visualize")); await settle();
    const fit = await page.evaluate(() => ({ visual: document.getElementById("visual").getBoundingClientRect().width, strip: document.getElementById("visual-strip").scrollWidth, page: document.documentElement.scrollWidth, w: innerWidth }));
    check(`${at} the visual view is no wider than the screen`, fit.visual <= fit.w && fit.page <= fit.w && (!phone || fit.strip <= fit.w), JSON.stringify(fit));
    await shot("visual");

    // ---- tall images show in full ----
    await inFrame(() => window.zoom(400, 4000));
    await page.locator("#zoom").waitFor(); await settle();
    const tall = await page.evaluate(() => { const i = document.getElementById("zoom-img"), p = i.parentElement.getBoundingClientRect(), r = i.getBoundingClientRect(); return { top: r.top - p.top, bottom: r.bottom, paneBottom: p.bottom, h: innerHeight, closeBottom: document.getElementById("zoom-close").getBoundingClientRect().bottom }; });
    check(`${at} a tall image fits the full-screen view, top to bottom`, tall.top >= 0 && tall.bottom <= tall.paneBottom + 1 && tall.paneBottom <= tall.h + 1, JSON.stringify(tall));
    await shot("zoom-tall");
    await press(page.locator("#zoom-close"));
    await press(page.locator(phone ? "#view-switch" : "#visualize")); await settle();

    // ---- Finish ----
    const fin = await page.evaluate(() => { const f = document.getElementById("finish").getBoundingClientRect(), s = document.getElementById("send").getBoundingClientRect(); return { inHeader: !!document.getElementById("finish").closest("header"), gap: s.top - f.bottom, right: f.right, h: f.height, w: innerWidth }; });
    check(`${at} Finish is in the header, far from Send, and on screen`, fin.inHeader && fin.gap > 300 && fin.right <= fin.w && (!phone || fin.h >= 36), JSON.stringify(fin));
    const sent = events().length;
    await press(page.locator("#finish"));
    check(`${at} Finish opens the summary and sends nothing`, await page.locator("#summary").evaluate((d) => d.open) && events().length === sent);
    check(`${at} with no summary the modal says so and names the open questions`, (await page.locator("#summary-list").textContent()).includes("has not written a summary yet") && (await page.locator("#summary-note").textContent()).includes("Still open: Q1, Q2"));
    await shot("summary-fallback");
    patch({ summary: Array.from({ length: 24 }, (_, i) => `Change ${i + 1}: a plain sentence about what will be different.`) });
    await state(() => document.querySelectorAll("#summary-list li").length === 24);
    const fixedParts = () => page.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); return { head: r("#summary h2").top, back: r("#finish-no").bottom, main: r("#finish-yes").bottom, dlg: r("#summary").height, right: r("#summary").right, h: innerHeight, w: innerWidth }; });
    const p0 = await fixedParts();
    await page.locator("#summary-body").evaluate((b) => { b.scrollTop = 300; });
    patch({ note: "An update while the summary is open, over two lines as before, so nothing else moves here." }); await page.waitForTimeout(1200);
    const p1 = await fixedParts();
    check(`${at} the heading and buttons stay fixed while the list scrolls, also through an update`, JSON.stringify(p0) === JSON.stringify(p1) && p0.head >= 0 && p0.main <= p0.h && p0.right <= p0.w && (await page.locator("#summary-body").evaluate((b) => b.scrollTop)) === 300, JSON.stringify([p0, p1]));
    if (phone) check(`${at} the summary is near full height`, p0.dlg / p0.h > 0.9);
    await shot("summary");
    await page.keyboard.press("v");
    check(`${at} the page's shortcut keys do nothing under the summary`, !(await page.evaluate(() => document.body.classList.contains("visualize"))));
    await page.keyboard.press("Meta+Enter"); await settle();
    check(`${at} the send shortcut never confirms Finish by itself`, events().length === sent && await page.locator("#summary").evaluate((d) => d.open));
    await page.keyboard.press("Escape");
    check(`${at} Escape closes the summary`, await page.locator("#summary").isHidden());
    await press(page.locator("#finish"));
    check(`${at} with no comment the main button confirms`, (await page.locator("#finish-yes").textContent()) === "Confirm and write the doc");
    await page.locator("#summary-in").fill("Where does the old list go?");
    check(`${at} with a comment it sends the comment back instead`, (await page.locator("#finish-yes").textContent()) === "Send comments, ask me more");
    await shot("summary-comment");
    await press(page.locator("#finish-no")); await press(page.locator("#finish"));
    check(`${at} Back keeps the comment`, (await page.locator("#summary-in").inputValue()) === "Where does the old list go?");
    await press(page.locator("#finish-yes")); await page.locator("#summary").waitFor({ state: "hidden" });
    check(`${at} the comment reaches the agent as summary-comment, with what was staged, and never as finish`, JSON.stringify(acts().at(-1)) === '{"type":"summary-comment","text":"Where does the old list go?"}' && acts().some((a) => a.q === "q1" && a.type === "answer") && !acts().some((a) => a.type === "finish"), JSON.stringify(acts()));
    // the agent answers with another round; the next Finish shows the updated list
    patch({ agent: { status: "waiting", handled: events().length }, summary: ["The old list moves to the archive."], questions: ["q1", "q2", "q3", "q4", "q5", "q6"].map((id) => ({ id, status: "answered", answer: { kind: "accept", option: "A" } })) });
    await page.locator("#finish.ready").waitFor();
    await press(page.locator("#finish"));
    check(`${at} the next Finish shows the updated summary and an empty comment box`, (await page.locator("#summary-list li").allTextContents()).join() === "The old list moves to the archive." && (await page.locator("#summary-in").inputValue()) === "" && await page.locator("#summary-note").isHidden());
    await press(page.locator("#finish-yes")); await page.locator("#summary").waitFor({ state: "hidden" });
    check(`${at} confirming sends finish`, acts().at(-1).type === "finish" && await page.locator("#finish").isDisabled(), JSON.stringify(acts()));
    check(`${at} no page errors`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  child.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`mobile layout e2e: ${results.length - failed.length}/${results.length} checks passed${failed.length ? " — FAILED: " + failed.map((r) => r.name).join("; ") : ""}`);
process.exit(failed.length ? 1 : 0);
