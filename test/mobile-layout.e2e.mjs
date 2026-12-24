// The phone layout decisions, each checked at 390x844, 390x700 (a tall browser toolbar), 360x780 and
// 1280 wide against a real server: a phone shows one thing at a time, the page keeps its place, the visual fits the screen, the two views stay in step, comments on a
// picture land on its question, full-screen zoom moves only the image, ratings say why, the list
// icon, "Picture coming", and Finish opens a summary first.
// Chromium phone emulation only; this is not real iPhone Safari.
// PLAYWRIGHT_PKG=/path/to/@playwright/test/index.mjs node test/mobile-layout.e2e.mjs
// Optional GRILL_EVIDENCE_DIR saves screenshots; GRILL_SIZE=390x844 runs one size, so sizes can run side by side.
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

const intent = "Try the grill page on a phone, with an intent that is too long for one line of a narrow screen.";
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

const { session } = JSON.parse(cli(["new", "--topic", "Mobile layout", "--intent", intent]));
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
  const sizes = [[390, 844], [390, 700], [360, 780], [1280, 800]].filter((s) => !process.env.GRILL_SIZE || process.env.GRILL_SIZE === s.join("x"));
  if (!sizes.length) throw new Error("GRILL_SIZE matches no size");
  for (const [width, height] of sizes) {
    const phone = width < 761, at = `${width}x${height}:`;
    // Every text box on a phone: as wide as its pane, with one row joined to its bottom, Add image left and the action right.
    const composer = async (id) => {
      const g = await page.locator("#" + id).evaluate((ta) => {
        const c = ta.closest(".composer"), r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, r: b.right, y: b.top, b: b.bottom }; };
        const pane = r(c.parentElement), style = getComputedStyle(c.parentElement);
        return { ta: r(ta), box: r(c), add: r(c.querySelector(".add-image")), acts: [...c.querySelectorAll("button:not(.add-image)")].map(r), left: pane.x + parseFloat(style.paddingLeft), right: pane.r - parseFloat(style.paddingRight) };
      });
      const ok = Math.abs(g.box.x - g.left) <= 1 && Math.abs(g.box.r - g.right) <= 1 && g.ta.x - g.box.x <= 1.5 && g.box.r - g.ta.r <= 1.5
        && g.add.y >= g.ta.b - 1 && g.add.x - g.box.x <= 8 && g.box.b - g.add.b <= 8
        && g.acts.every((a) => Math.abs(a.y - g.add.y) <= 1 && Math.abs(a.b - g.add.b) <= 1 && a.x >= g.add.r && a.r <= g.box.r) && (!g.acts.length || g.box.r - g.acts.at(-1).r <= 8);
      check(`${at} #${id} is one full-width box with its buttons in a row joined below`, ok, JSON.stringify(g));
    };

    // every width starts from the same recorded state
    patch({ agent: { status: "waiting", handled: events().length }, note: null, summary: null, finished: null, visual: null, questions: [] });
    const st = JSON.parse(readFileSync(join(session, "state.json"), "utf8")); st.questions = []; st.created = new Date().toISOString();
    writeFileSync(join(session, "state.json"), JSON.stringify(st));
    patch({ questions: [question("q1", { figures: ["B1 · List", "B3 · Shared"] }), question("q2", { figures: ["B2 · Card"] }), question("q3", { figures: ["B3 · Shared"] }), question("q4"), question("q5"), question("q6")],
      visual: { kind: "prototype", version: 1, note: "a version note long enough to stretch the strip far past the edge of any phone screen if nothing stops it ".repeat(3), thread: [] } });
    // ---- a scroll made before the page first settles ----
    // early runs right after the first render, in the microtask before the frame that settles the view.
    if (phone) {
      const cold = async (early, view = "questions") => {
        const c = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), p = await c.newPage();
        if (view !== "questions") { await p.goto(url); await p.locator(".card").waitFor(); await p.evaluate((v) => { local.view = v; save(); }, view); }
        await p.addInitScript(`if (window === top) new MutationObserver((_, o) => { if (!document.querySelector("main .card")) return; o.disconnect(); window.early = [settled(), (${early})(), scrollY]; }).observe(document, { childList: true, subtree: true }); function settled() { return document.documentElement.style.getPropertyValue("--head") !== "" && !settling; }`);
        await p.goto(url); await p.waitForFunction(() => window.early); await p.waitForTimeout(200);
        return { p, was: await p.evaluate(() => window.early), y: () => p.evaluate(() => Math.round(scrollY)), visualTop: () => p.evaluate(() => Math.max(0, $("visual").offsetTop - headH)), done: () => c.close() };
      };
      const scroll = "() => { scrollTo(0, 420); }";
      let t = await cold(scroll);
      check(`${at} a scroll made before the page first settles is kept`, !t.was[0] && t.was[2] === 420 && (await t.y()) === 420, JSON.stringify([t.was, await t.y()]));
      const opt = () => t.p.locator('.opt[data-opt="B"]').evaluate((el) => el.getBoundingClientRect().top), before = await opt();
      patch({ note: "A note that lands after an early scroll, long enough to take two lines on a phone screen." });
      await t.p.locator("nav .note").waitFor({ state: "attached" }); await t.p.waitForTimeout(200);
      check(`${at} and an agent update after it leaves the page where it is`, Math.abs((await opt()) - before) <= 1, `${before} → ${await opt()}`);
      const left = await t.y();
      await t.p.locator("#view-switch").tap(); await t.p.waitForTimeout(200);
      check(`${at} a view change after it still goes to the visual`, await t.p.evaluate(() => activeView()) === "visualize" && (await t.y()) === await t.visualTop(), `${await t.y()} vs ${await t.visualTop()}`);
      await t.p.locator("#view-switch").tap(); await t.p.waitForTimeout(200);
      check(`${at} and back to where the questions were left`, Math.abs((await t.y()) - left) <= 1, `${left} → ${await t.y()}`);
      await t.done();
      patch({ note: null });
      t = await cold("() => {}"); check(`${at} a page nobody scrolled opens at its top`, !t.was[0] && (await t.y()) === 0); await t.done();
      t = await cold("() => {}", "visualize"); check(`${at} a page left on the visual opens on it`, !t.was[0] && await t.p.evaluate(() => activeView()) === "visualize" && (await t.y()) === await t.visualTop(), `${await t.y()} vs ${await t.visualTop()}`); await t.done();
      t = await cold('() => { scrollTo(0, 420); showFigure("B1 · List"); }'); check(`${at} Look at pressed that early still opens the visual in place`, !t.was[0] && await t.p.evaluate(() => activeView()) === "visualize" && (await t.y()) === await t.visualTop(), `${await t.y()} vs ${await t.visualTop()}`); await t.done();
      t = await cold('() => { scrollTo(0, 420); local.view = "visualize"; commit(); }'); check(`${at} so does a view change made that early`, !t.was[0] && await t.p.evaluate(() => activeView()) === "visualize" && (await t.y()) === await t.visualTop(), `${await t.y()} vs ${await t.visualTop()}`); await t.done();
      t = await cold('() => { scrollTo(0, 420); openQuestion("q2"); }'); check(`${at} and a question opened that early starts at its top`, !t.was[0] && Math.abs((await t.p.evaluate(() => $("main").getBoundingClientRect().top - headH))) <= 1, String(await t.y())); await t.done();
    }

    // ---- tapping the staged option again unstages it ----
    {
      const c = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 }), p = await c.newPage();
      const opt = (k) => p.locator(`.opt[data-opt="${k}"]`);
      // past the double-tap window, as a second, meant tap is
      const tap = async (l) => { await p.waitForTimeout(600); await (phone ? l.tap() : l.click()); };
      const go = async (id) => { await p.evaluate((q) => openQuestion(q), id); await p.waitForFunction(() => !settling); }; // opening scrolls to the question's top a frame later
      const staged = () => p.evaluate(() => local.staged[selected]?.answer?.option || null);
      const top = (k) => opt(k).evaluate((el) => el.getBoundingClientRect().top);
      const snap = async (name) => { if (evidence) await p.screenshot({ path: join(evidence, `${width}x${height}-${name}.png`) }); };
      await p.goto(url); await p.locator(".card").waitFor(); await go("q4");
      await p.locator("#free").fill("half an answer"); await p.locator("#thread-in").fill("half a comment");
      await opt("B").evaluate((el) => el.scrollIntoView({ block: "center" }));
      await tap(opt("B")); check(`${at} a tap stages an option`, await staged() === "B" && await p.locator(".opt.staged").count() === 1);
      await p.waitForTimeout(200); await snap("tap-staged");
      const before = await top("B"), y = await p.evaluate(() => scrollY);
      await tap(opt("B")); await p.waitForTimeout(200); await snap("tap-unstaged");
      check(`${at} tapping the staged option again unstages it, as clear does`, await staged() === null && await p.locator(".opt.staged, .staged-line, .card.picked").count() === 0 && await p.locator("#send").textContent() === "Send 1 to Agent", `${await staged()} ${await p.locator("#send").textContent()}`);
      check(`${at} and the page keeps its place`, (!phone || y > 0) && Math.abs((await top("B")) - before) <= 1 && await p.evaluate(() => scrollY) === y, `${before} → ${await top("B")}, scroll ${y} → ${await p.evaluate(() => scrollY)}`);
      check(`${at} typed text stays in both boxes`, await p.locator("#free").inputValue() === "half an answer" && await p.locator("#thread-in").inputValue() === "half a comment");
      await tap(opt("A")); check(`${at} the recommended option stages again`, await p.evaluate(() => local.staged.q4.answer.kind) === "accept");
      await tap(opt("B")); check(`${at} another option switches to it`, await staged() === "B");
      await tap(opt("A")); await tap(opt("A")); check(`${at} the recommended option unstages too`, await staged() === null);
      const twice = async (l) => { await p.waitForTimeout(600); if (!phone) return l.dblclick(); const b = await l.boundingBox(), x = b.x + 40, yy = b.y + b.height / 2; await p.touchscreen.tap(x, yy); await p.waitForTimeout(120); await p.touchscreen.tap(x, yy); };
      await twice(opt("B")); check(`${at} a quick double tap stages once`, await staged() === "B", String(await staged()));
      await twice(opt("B")); check(`${at} a quick double tap on the staged option unstages once`, await staged() === null, String(await staged()));
      await tap(opt("A")); await tap(opt("A").locator(".chip[data-why]").first()); check(`${at} a rating chip in the staged option leaves it staged`, await staged() === "A");
      await tap(p.locator("#clear-staged")); check(`${at} the clear link still works`, await staged() === null);
      if (!phone) {
        await tap(opt("B")); await p.waitForTimeout(600);
        const words = await opt("B").evaluate((el) => { const g = document.createRange(); g.selectNodeContents(el.children[1]); const b = g.getClientRects()[0]; return { x: b.left, y: b.top + b.height / 2, w: b.width }; });
        await p.mouse.move(words.x + 2, words.y); await p.mouse.down(); await p.mouse.move(words.x + words.w - 4, words.y, { steps: 4 }); await p.mouse.up();
        check(`${at} selecting text in the staged option leaves it staged`, await p.evaluate(() => getSelection().toString().length > 3) && await staged() === "B", await p.evaluate(() => getSelection().toString()));
        await tap(opt("B")); check(`${at} and a plain click after that unstages it`, await staged() === null);
      }
      // over an answer the agent has recorded
      patch({ questions: [{ id: "q5", status: "answered", answer: { kind: "accept", option: "A" } }] });
      await p.waitForFunction(() => byId("q5").status === "answered"); await go("q5");
      const chosen = () => p.locator('.opt.chosen[data-opt="A"]').count();
      await tap(opt("B")); await tap(opt("B")); check(`${at} unstaging a change keeps the sent answer`, await staged() === null && await chosen() === 1);
      await tap(opt("A")); check(`${at} tapping the sent answer stages it, as before`, await staged() === "A" && await chosen() === 1);
      await tap(opt("A")); check(`${at} and tapping it again only drops the staging`, await staged() === null && await chosen() === 1);
      // over an answer still on its way
      await go("q4"); await tap(opt("B")); await p.locator("#send").click();
      await p.locator('.opt.pending[data-opt="B"]').waitFor();
      await tap(opt("B")); check(`${at} tapping a sending answer stages it, as before`, await staged() === "B");
      await tap(opt("B")); check(`${at} and tapping it again leaves the sending answer alone`, await staged() === null && await p.locator('.opt.pending[data-opt="B"]').count() === 1);
      patch({ agent: { status: "waiting", handled: events().length }, questions: [{ id: "q5", status: "open", answer: null }] });
      await c.close();
    }

    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    const shot = async (name) => { if (evidence) await page.screenshot({ path: join(evidence, `${width}x${height}-${name}.png`) }); };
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
    if (!phone) {
      await page.locator("nav").evaluate((n) => { n.scrollTop = 40; });
      const navWas = await page.locator("nav").evaluate((n) => n.scrollTop);
      patch({ note: "Another note, the same length as before so the list keeps its height, over two lines again." }); await page.waitForTimeout(1300);
      check(`${at} the question list keeps its own scroll through an update`, (await page.locator("nav").evaluate((n) => n.scrollTop)) === navWas);
    }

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

    // ---- the question list ----
    const row = (id) => page.locator(`.item[data-q="${id}"]`);
    await page.evaluate(() => scrollTo(0, 0));
    if (phone) {
      const toList = page.locator("#to-list"), y = () => page.evaluate(() => Math.round(scrollY));
      const boxes = () => page.evaluate(() => ["nav", "main", "aside"].filter((id) => { const e = document.getElementById(id); return e.getClientRects().length && e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== "visible"; }));
      check(`${at} the question has the screen: no list above it, no box that scrolls by itself`, await page.locator("nav").isHidden() && await page.locator("main").isVisible() && (await boxes()).length === 0, String(await boxes()));
      check(`${at} the agent's note stays in reach above the question, two lines at most until tapped`, (await page.locator("#agent-note").boundingBox()).height < 64 && (await page.locator("#agent-note").textContent()).startsWith("The agent wrote a note"));
      await page.evaluate(() => scrollTo(0, 260)); await settle();
      const b = await toList.boundingBox();
      check(`${at} Questions stays on screen while reading, finger-sized, and says where you are`, b.y >= 0 && b.y < 60 && b.height >= 44 && (await toList.innerText()).replace(/\s+/g, " ").trim() === "Questions · Q1 of 6", JSON.stringify([b, await toList.innerText()]));
      await toList.tap(); await settle();
      check(`${at} it opens the list alone, over the whole screen, marking where you were`, await page.locator("main").isHidden() && await page.locator("aside").isHidden() && await toList.isHidden() && await page.locator('.item[aria-current="true"]').getAttribute("data-q") === "q1" && (await boxes()).length === 0
        && (await page.locator("nav").boundingBox()).width === width);
      const seen = await row("q1").boundingBox(); check(`${at} that row is on screen`, seen.y >= 56 && seen.y + seen.height <= height - 60, JSON.stringify(seen));
      await shot("list");
      await row("q1").tap(); await settle();
      check(`${at} its row goes back to the same question, where you left it`, (await page.locator(".card h2").textContent()) === "Question Q1" && Math.abs((await y()) - 260) <= 1 && await page.locator("nav").isHidden(), String(await y()));
      await toList.tap(); await settle(); await row("q6").tap(); await settle();
      check(`${at} another row opens that question at its top`, (await page.locator(".card h2").textContent()) === "Question Q6" && Math.abs(await page.evaluate(() => document.getElementById("main").getBoundingClientRect().top - document.querySelector("header").offsetHeight)) <= 1);
      await toList.tap(); await settle(); await row("q1").tap(); await settle();

      // ---- the header, its menu and the text boxes ----
      const box = (sel) => page.locator(sel).boundingBox(), near = (a, b, by = 1) => Math.abs(a - b) <= by;
      const shownIn = (sel) => page.locator(sel).evaluate((h) => [...h.children].filter((e) => e.getClientRects().length && e.id !== "progress").map((e) => e.id || e.className || e.tagName));
      const bar = { list: await box("#to-list"), finish: await box("#finish"), more: await box("#hdr-more"), state: await box("header .status"), head: await box("header") };
      check(`${at} the header is one row of equal, aligned controls`, (await shownIn("header")).sort().join() === "finish,hdr-more,status,to-list" && [bar.finish, bar.more].every((b) => near(b.y, bar.list.y) && near(b.height, bar.list.height)) && bar.head.height <= 64 && near(bar.list.x, 16) && near(bar.more.x + bar.more.width, width - 16), JSON.stringify([await shownIn("header"), bar]));
      const short = page.locator("#agent-short");
      check(`${at} the agent's state is in words, inside the Questions button`, await short.isVisible() && /^(Waiting for you|Not listening)$/.test(await short.textContent()) && bar.state.y > bar.list.y && bar.state.y + bar.state.height <= bar.list.y + bar.list.height, await short.textContent());
      const headBefore = await page.evaluate(() => document.getElementById("main").getBoundingClientRect().top);
      await page.locator("#hdr-more").tap(); await settle();
      const rows = await page.evaluate(() => ["levels-toggle", "terms-toggle", "visualize", "subagent-opt", "theme-toggle"].map((id) => document.getElementById(id)).filter((e) => !e.hidden).map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, x: r.x, w: r.width, h: r.height, y: r.y, state: e.dataset.state, text: e.innerText.trim() }; }));
      check(`${at} the menu lists every control as a labelled full-width row with its state`, rows.length >= 4 && rows.every((r, i) => near(r.x, 16) && near(r.w, width - 32) && r.h >= 44 && r.state && r.text && (!i || r.y > rows[i - 1].y)), JSON.stringify(rows));
      check(`${at} the menu shows the intent and the note in full, and no second Finish`, await page.evaluate(() => ["intent", "menu-note"].every((id) => { const e = document.getElementById(id); return e.getClientRects().length && e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1; })) && (await page.locator("#intent").textContent()) === intent && await page.locator("#finish").isHidden());
      check(`${at} opening the menu does not move the page under it`, near(await page.evaluate(() => document.getElementById("main").getBoundingClientRect().top), headBefore));
      await shot("menu");
      await page.locator("#use-subagent").tap(); const off = await page.locator("#subagent-opt").getAttribute("data-state"); await page.locator("#use-subagent").tap();
      check(`${at} Use subagent says Off and On`, off === "Off" && await page.locator("#subagent-opt").getAttribute("data-state") === "On");
      await page.locator("#terms-toggle").tap();
      check(`${at} Terms unfolds under its own row`, await page.locator("#terms").isVisible() && await page.locator("#terms-toggle").getAttribute("aria-expanded") === "true" && (await box("#terms")).y >= rows[0].y + rows[0].h - 1 && (await box("#terms")).y + (await box("#terms")).height <= (await box("#subagent-opt")).y + 1);
      await page.locator("#hdr-more").tap(); await settle();
      const chips = await page.locator(".opt").first().locator(".chip").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width)]; }));
      check(`${at} four ratings sit in two even columns`, chips.length === 4 && chips[0][0] === chips[2][0] && chips[1][0] === chips[3][0] && chips[0][1] === chips[1][1] && chips[2][1] === chips[3][1] && new Set(chips.map((c) => c[2])).size === 1, JSON.stringify(chips));
      for (const id of ["free", "thread-in"]) await composer(id);
    } else {
    await press(row("q1"));
    check(`${at} clicking the open question does nothing`, await page.locator("main .card").isVisible() && await row("q1").getAttribute("aria-expanded") === "true");
    await press(page.locator("#list-only"));
    check(`${at} the list icon shows the list only`, await page.locator("main").isHidden() && await page.locator("aside").isHidden() && await row("q6").isVisible());
    await shot("list-only");
    await press(page.locator("#list-only"));
    check(`${at} the list icon brings the same question back, and the question has no close button of its own`, (await page.locator(".card h2").textContent()) === "Question Q1" && await page.getByRole("button", { name: "Close details" }).count() === 0);
    check(`${at} the phone's Questions button and note line stay off a wide screen`, await page.locator("#to-list").isHidden() && await page.locator("#agent-note").isHidden());
    }

    // ---- ratings say why ----
    const risk = page.locator('.opt[data-opt="A"] .chip', { hasText: "Risk" }), tip = page.locator("#tip");
    await risk.scrollIntoViewIfNeeded(); await settle();
    if (phone) await risk.tap(); else await risk.hover();
    const tipBox = await tip.boundingBox();
    check(`${at} ${phone ? "tapping" : "hovering"} a mixed chip shows its reason, inside the screen`, (await tip.textContent()) === "Risk: mixed. Undoing it later needs a migration." && tipBox.x >= 0 && tipBox.x + tipBox.width <= width && tipBox.y >= 0, JSON.stringify(tipBox));
    await shot("rating-reason");
    check(`${at} it does not pick the option`, await page.locator('.opt.staged[data-opt="A"]').count() === 0 && await page.locator('.opt.staged[data-opt="B"]').count() === 1);
    if (phone) await risk.tap(); else await page.mouse.move(2, 2);
    check(`${at} and it goes away again`, await tip.isHidden());
    check(`${at} a good chip needs no reason`, await page.locator('.opt[data-opt="A"] .chip.g[data-why]').count() === 0);

    // ---- the two views stay in step ----
    const sw = page.locator(phone ? "#view-switch" : "#visualize"), frameY = () => inFrame(() => scrollY);
    const near = async (want) => { for (let i = 0; i < 20; i++) { if (Math.abs((await frameY()) - want) <= 2) return true; await page.waitForTimeout(50); } return false; };
    const back = () => inFrame(() => window.got.filter((m) => m.type === "grill-staged").at(-1).figures.find((f) => f.label === "B3 · Shared").id);
    check(`${at} the visual is told which layout the page has`, await inFrame(() => window.got.filter((m) => m.type === "grill-staged").at(-1).desktop) === !phone);
    const open = async (id) => { await page.evaluate(() => scrollTo(0, 0)); if (phone && await page.locator("#to-list").isVisible()) await page.locator("#to-list").tap(); await press(row(id)); await settle(); };
    await open("q2"); await press(sw);
    check(`${at} the switch opens the current question's picture`, await near(900), String(await frameY()));
    check(`${at} the comment box says which question and picture it is for`, (await page.locator("aside h3").textContent()) === "Commenting for Q2" && (await page.locator("aside .sub").textContent()).startsWith("B2 · Card"));
    const wayBack = await sw.textContent();
    await inFrame(() => scrollTo(0, 0)); await press(sw); await settle();
    if (phone) check(`${at} on the picture, the way back named that question`, wayBack === "Question Q2", wayBack);
    check(`${at} switching back returns to that question`, (await page.locator(".item.selected").getAttribute("data-q")) === "q2" && await page.locator(".card h2").isVisible());
    await open("q3"); await press(sw);
    check(`${at} a shared picture goes back to the question you came from, not the first`, await near(1800) && (await back()) === "q3", await back());
    await press(sw); await open("q1"); await page.locator('[data-fig="B3 · Shared"]').scrollIntoViewIfNeeded(); await press(page.locator('[data-fig="B3 · Shared"]'));
    check(`${at} Look at opens that picture, and the way back is now this question`, await near(1800) && (await back()) === "q1");
    patch({ visual: { version: 2 } });
    await state(() => document.getElementById("visual-frame").getAttribute("src").includes("v=2"));
    check(`${at} a redrawn visual comes back on the same picture`, await near(1800));
    if (phone) { // the comment box is a screenful below the picture
      await page.locator("#to-comment").tap(); await settle(); await composer("thread-in");
      const b = await page.locator("#thread-in").boundingBox(), ask = await page.locator("#stage-answer").boundingBox(), foot = await page.locator("footer").boundingBox();
      check(`${at} Comment goes straight to the box, with both buttons above the footer`, b.y >= 0 && ask.y + ask.height <= foot.y && await page.evaluate(() => document.activeElement.id) === "thread-in", JSON.stringify(b));
    } else {
      const rows = await page.locator("#thread-in").evaluate((t) => t.clientHeight / parseFloat(getComputedStyle(t).lineHeight));
      check(`${at} the comment box holds more than three lines`, rows > 4, String(rows));
    }

    // ---- comments on a picture ----
    await page.locator("#thread-in").fill("Is this list too long?"); await shot("comment-for");
    check(`${at} the picture's comment buttons read like the question's own`, (await page.locator("aside .as button").allTextContents()).join() === "Stage answer,Add to discussion");
    await press(page.locator("#stage-thread"));
    check(`${at} Add to discussion stages it on the question, naming the picture`, (await page.locator("aside .msg.staged").last().textContent()).includes("On B3 · Shared") && (await page.locator("#thread-in").inputValue()) === "");
    await page.locator("#thread-in").fill("Keep the list, make it shorter");
    await press(page.locator("#stage-answer"));
    check(`${at} Stage answer stages the same words as the answer`, (await page.locator("aside").textContent()).includes("staged as your answer"));
    // a board's own comment box, inside the picture
    await inFrame(() => parent.postMessage({ type: "grill-feedback", text: "B3 · Shared: Typed under the board" }, "*"));
    await press(sw); await settle();
    check(`${at} back on the question, the answer and the comment are there with nothing retyped`, (await page.locator(".staged-line").textContent()).includes("Keep the list, make it shorter") && (await page.locator("aside .msgs").textContent()).includes("Is this list too long?"));
    await open("q3");
    const shared = await page.locator("aside .msgs").innerText();
    check(`${at} the other question on that picture shows each comment and where it was typed`, /typed on Q1\n/.test(shared) && shared.includes("typed on Q1, as its answer") && shared.includes("typed on the picture") && shared.includes("Typed under the board"), shared);
    await page.locator("aside .msgs").scrollIntoViewIfNeeded(); await shot("shared-comments");
    await press(page.locator("aside [data-use]"));
    check(`${at} a comment typed under the board can be used as the answer`, (await page.locator(".staged-line").textContent()).includes("Typed under the board") && !(await page.locator(".staged-line").textContent()).includes("B3 · Shared:"));
    await open("q2");
    check(`${at} a question that does not use the picture shows none of it`, await page.locator("aside .msg").count() === 0);
    await press(page.locator("#send"));
    await state(() => document.getElementById("staged-list").textContent.includes("Sent #"));
    const sentNotes = acts();
    check(`${at} the send names the question and the picture`, sentNotes.some((a) => a.q === "q1" && a.type === "thread" && a.text === "Is this list too long?" && a.figure === "B3 · Shared")
      && sentNotes.some((a) => a.q === "q1" && a.type === "answer" && a.kind === "text" && a.figure === "B3 · Shared") && sentNotes.some((a) => a.q === "q3" && a.type === "answer" && a.text === "Typed under the board"), JSON.stringify(sentNotes));
    patch({ agent: { status: "waiting", handled: events().length }, questions: [
      { id: "q1", status: "answered", answer: { kind: "text", text: "Keep the list, make it shorter", figure: "B3 · Shared" }, thread: [{ who: "user", text: "Is this list too long?", figure: "B3 · Shared" }, { who: "agent", text: "Six rows fit.", figure: "B3 · Shared" }] }] });
    await open("q3"); await state(() => document.querySelector("aside .msgs").textContent.includes("Six rows fit."));
    check(`${at} once recorded, the shared comment and its reply still show on both`, (await page.locator("aside .msgs").innerText()).includes("typed on Q1"));

    // ---- Picture coming ----
    patch({ visual: { drawing: { seq: 1 } }, questions: [{ id: "q5", needsVisual: 3 }] });
    await row("q5").locator(".coming").waitFor({ state: "attached" });
    await open("q5"); await press(page.locator('.opt[data-opt="A"]'));
    check(`${at} a question that needs its picture waits, marked Picture coming`, (await page.locator(".coming-line").textContent()).includes("Picture coming") && await page.locator(".opt.staged").count() === 0 && await page.locator("#free").count() === 0 && await page.locator(".item .coming").count() === 1);
    await page.evaluate(() => scrollTo(0, 0)); await shot("picture-coming");
    await open("q6"); await press(page.locator('.opt[data-opt="B"]'));
    check(`${at} the other questions are open meanwhile`, await page.locator(".opt.staged").count() === 1);
    await press(page.locator("#clear-staged"));
    patch({ visual: { version: 3, drawing: null } }); await state(() => !document.querySelector(".item .coming"));
    await open("q5"); await press(page.locator('.opt[data-opt="A"]'));
    check(`${at} once the picture lands it can be answered`, await page.locator(".opt.staged").count() === 1);
    patch({ questions: [{ id: "q4", needsVisual: 9 }] }); await page.waitForTimeout(1200);
    check(`${at} with no draw running nothing is locked`, await page.locator(".item .coming").count() === 0);

    // ---- full-screen zoom ----
    await open("q1"); await press(sw); await settle();
    await inFrame(() => { window.at = 1; window.zoom(1440, 900, 1); }); await page.locator("#zoom").waitFor(); await settle();
    const z = () => page.evaluate(() => { const i = document.getElementById("zoom-img").getBoundingClientRect(), c = document.getElementById("zoom-close").getBoundingClientRect(); return { w: i.width, x: i.x, y: i.y, close: [c.x, c.y, c.width], page: [visualViewport.scale, scrollX, scrollY], pos: document.getElementById("zoom-pos").textContent }; });
    const z0 = await z(), cx = width / 2, cy = height / 2;
    const calm = async (now) => JSON.stringify(now.close) === JSON.stringify(z0.close) && JSON.stringify(now.page) === JSON.stringify(z0.page);
    check(`${at} Previous, Next and Zoom buttons are on screen; Previous is off at the start`, await page.locator("#zoom-prev").isDisabled() && await page.locator("#zoom-next").isEnabled() && await page.locator("#zoom-reset").isVisible() && (await page.locator(".tools").boundingBox()).y + (await page.locator(".tools").boundingBox()).height <= height);
    await shot("zoom-fitted");
    if (phone) {
      const cdp = await ctx.newCDPSession(page);
      const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
      const drag = async (from, to) => { await touch("touchStart", from); for (let i = 1; i <= 6; i++) await touch("touchMove", from.map(([x, y], k) => [x + (to[k][0] - x) * i / 6, y + (to[k][1] - y) * i / 6])); await touch("touchEnd", []); await page.waitForTimeout(80); };
      await drag([[cx - 40, cy], [cx + 40, cy]], [[cx - 120, cy], [cx + 120, cy]]);
      const z1 = await z();
      check(`${at} a pinch zooms the image only; Close and the page stay put`, Math.abs(z1.w / z0.w - 3) < 0.3 && await calm(z1), JSON.stringify([z0, z1]));
      await shot("zoom-pinched");
      await drag([[cx, cy]], [[cx + 60, cy]]);
      const z2 = await z();
      check(`${at} a drag moves the zoomed image and does not change picture`, Math.abs(z2.x - z1.x - 60) < 8 && z2.pos === "1 / 3" && await calm(z2), JSON.stringify([z1, z2]));
      await page.locator("#zoom-reset").tap();
      check(`${at} Reset zoom fits it again`, (await z()).w === z0.w && (await page.locator("#zoom-reset").textContent()) === "Zoom in");
      const tap = async (x, y) => { await touch("touchStart", [[x, y]]); await touch("touchEnd", []); };
      await tap(cx, cy); await page.waitForTimeout(500);
      check(`${at} a single tap changes nothing`, (await z()).w === z0.w);
      await tap(cx, cy); await tap(cx, cy); await page.waitForTimeout(100);
      const z3 = await z(); check(`${at} a double-tap zooms in`, z3.w > z0.w * 1.9 && await calm(z3));
      await tap(cx, cy); await tap(cx, cy); await page.waitForTimeout(100);
      check(`${at} and a second one fits it again`, (await z()).w === z0.w);
      await drag([[cx + 80, cy]], [[cx - 80, cy]]); await settle();
      check(`${at} a swipe shows the next picture`, (await z()).pos === "2 / 3");
      await drag([[cx - 80, cy]], [[cx + 80, cy]]); await settle();
      check(`${at} and back`, (await z()).pos === "1 / 3");
      await drag([[8, cy]], [[190, cy]]); await drag([[cx, cy - 90]], [[cx + 20, cy + 90]]); await settle();
      check(`${at} a swipe from the screen's edge, or up and down, changes nothing`, (await z()).pos === "1 / 3");
    } else {
      await page.mouse.dblclick(cx, cy); const z1 = await z();
      check(`${at} a double-click zooms the image only`, z1.w > z0.w * 1.9 && await calm(z1));
      await page.mouse.down(); await page.mouse.move(cx + 60, cy + 10, { steps: 4 }); await page.mouse.up();
      check(`${at} a drag moves it`, Math.abs((await z()).x - z1.x - 60) < 8);
      await page.locator("#zoom-reset").click();
      check(`${at} Reset zoom fits it again`, (await z()).w === z0.w);
      await page.keyboard.down("Control"); await page.mouse.move(cx, cy); await page.mouse.wheel(0, -60); await page.keyboard.up("Control"); await settle();
      const z2 = await z(); check(`${at} a trackpad pinch zooms the image, not the page`, z2.w > z0.w * 1.3 && await calm(z2)); await page.locator("#zoom-reset").click();
    }
    await press(page.locator("#zoom-next")); await settle();
    check(`${at} Next steps and keeps focus on it`, (await z()).pos === "2 / 3" && await page.evaluate(() => document.activeElement.id) === "zoom-next");
    await press(page.locator("#zoom-next")); await settle();
    check(`${at} Next is off at the end`, (await z()).pos === "3 / 3" && await page.locator("#zoom-next").isDisabled());
    await press(page.locator("#zoom-reset")); check(`${at} Zoom in works from the button alone`, (await z()).w > z0.w * 1.9);
    await press(page.locator("#zoom-prev")); await settle();
    check(`${at} the next picture opens fitted`, (await z()).w === z0.w && (await z()).pos === "2 / 3");
    await press(page.locator("#zoom-close")); await press(sw); await settle();
    // back to where the Finish checks start: one staged answer on q1
    await open("q5"); await press(page.locator("#clear-staged")); await open("q1");
    patch({ questions: [{ id: "q1", status: "open", answer: null }] }); await state(() => !document.querySelector(".item[data-q=q1] .mark.answered"));
    await press(page.locator('.opt[data-opt="B"]'));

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
    if (phone) await composer("summary-in");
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
