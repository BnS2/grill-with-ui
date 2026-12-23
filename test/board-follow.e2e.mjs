// Side by side, the right side follows the board you are on: commenting on a board, or scrolling to it,
// opens its question there, and an added board comment can be staged as that question's answer from its own
// row. The visual says so with grill-board and grill-stage-answer; this suite plays the visual's part, so
// each guard is checked against the page alone (the board page's own part is tested where it is built).
// PLAYWRIGHT_PKG=/path/to/@playwright/test/index.mjs node test/board-follow.e2e.mjs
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
const env = { ...process.env, GRILL_HOME: mkdtempSync(join(tmpdir(), "grill-follow-")) };
const cli = (args, input) => execFileSync(process.execPath, [server, ...args], { env, encoding: "utf8", input, cwd: env.GRILL_HOME });
const results = [];
const check = (name, ok, extra = "") => { results.push({ name, ok: !!ok }); if (!ok) console.log("FAIL", name, extra); };

const { session } = JSON.parse(cli(["new", "--topic", "Follow the board", "--intent", "Comment from the visual."]));
const labels = ["S1 · List", "S2 · Card", "S3 · Shared", "S4 · Nobody's"];
writeFileSync(join(session, "visual.html"), `<!doctype html><title>fixture</title><body>${labels.map((l) => `<figure style="height:700px"><figcaption>${l}</figcaption></figure>`).join("")}<textarea id="box"></textarea>
<script>window.got = []; addEventListener("message", (e) => { if (e.source === parent) window.got.push(e.data); });</script></body>`);
const question = (id, figures) => ({ id, round: 1, title: `Question ${id.toUpperCase()}`, body: "Decide this. ".repeat(80), figures, options: [{ k: "A", text: "Yes." }, { k: "B", text: "No." }], rec: { option: "A", why: "It fits." } });
cli(["patch", "--session", session], JSON.stringify({ agent: { status: "waiting" }, questions: [question("q1", ["S1 · List", "S3 · Shared"]), question("q2", ["S2 · Card"]), question("q3", ["S3 · Shared"])],
  visual: { kind: "prototype", version: 1, note: "v1", thread: [] } }));
const child = spawn(process.execPath, [server, "serve", "--session", session], { env, stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    let out = ""; const t = setTimeout(() => reject(new Error("Server did not become ready")), 5000);
    child.stdout.on("data", (c) => { out += c; const line = out.split("\n").find((s) => s.includes('"type":"ready"')); if (line) { clearTimeout(t); resolve(JSON.parse(line).url); } });
  });
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  const open = async (width) => {
    const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage(); page.errors = []; page.on("pageerror", (e) => page.errors.push(String(e)));
    await page.goto(url); await page.locator(".card").waitFor();
    await page.locator(width < 761 ? "#view-switch" : "#visualize").click(); await page.locator("body.visualize").waitFor(); await page.waitForTimeout(600);
    return page;
  };
  const page = await open(1440), frame = (p) => p.frameLocator("#visual-frame").locator("body");
  const post = async (data, p = page) => { await frame(p).evaluate((_, d) => parent.postMessage(d, "*"), data); await p.waitForTimeout(150); };
  // like the board page, a report names the last jump (grill-show) the visual has received
  const lastJump = (p) => frame(p).evaluate(() => window.got.filter((m) => m.type === "grill-show").at(-1)?.n || 0);
  const board = async (label, by, p = page, n) => post({ type: "grill-board", label, by, n: n ?? await lastJump(p) }, p);
  const right = async (p = page) => ({ card: await p.locator(".card h2").textContent(), head: await p.locator("aside .head").textContent() });
  const on = (r, q, label) => r.card === `Question ${q}` && r.head.includes(`Commenting for ${q}`) && r.head.includes(label);
  const shows = () => frame(page).evaluate(() => window.got.filter((m) => m.type === "grill-show").length);

  // commenting
  const before = await shows();
  await frame(page).evaluate(() => document.getElementById("box").focus());
  await page.locator("main").evaluate((m) => { m.scrollTop = 200; }); await page.waitForTimeout(50);
  await board("S2 · Card", "comment");
  check("commenting on a board opens its question, with its comment panel", on(await right(), "Q2", "S2 · Card"), JSON.stringify(await right()));
  check("a question opened by following starts at its top", (await page.locator("main").evaluate((m) => m.scrollTop)) === 0);
  check("focus stays in the board's box", await page.evaluate(() => document.activeElement.id) === "visual-frame" && await frame(page).evaluate(() => document.activeElement.id) === "box");
  await post({ type: "grill-feedback", text: "S2 · Card: the button is too low" });
  check("the added comment is in view with its staging link", await page.locator("aside .msg.staged", { hasText: "the button is too low" }).isVisible() && await page.locator("aside [data-use]", { hasText: "Stage as answer to Q2" }).isVisible());
  if (evidence) await page.screenshot({ path: join(evidence, "follow-comment.png") });

  // scrolling
  await board("S1 · List", "scroll");
  check("scrolling to a board opens its question", on(await right(), "Q1", "S1 · List"), JSON.stringify(await right()));
  await board("S3 · Shared", "scroll");
  check("a shared board keeps the current question and shows that board", on(await right(), "Q1", "S3 · Shared"), JSON.stringify(await right()));
  await board("S2 · Card", "scroll"); await board("S3 · Shared", "scroll");
  check("else a shared board opens the question its caption names", on(await right(), "Q1", "S3 · Shared"), JSON.stringify(await right()));
  await board("S4 · Nobody's", "comment"); await board("nothing", "scroll"); await post({ type: "grill-board", label: 7 }); await post({ type: "grill-board" });
  check("a board with no question, or a malformed message, changes nothing", on(await right(), "Q1", "S3 · Shared"), JSON.stringify(await right()));
  check("following never scrolls the boards", (await shows()) === before, `${before} → ${await shows()}`);

  // typing on the right
  await page.locator("#thread-in").fill("half a thought"); await page.locator("#thread-in").evaluate((t) => t.setSelectionRange(4, 4));
  await board("S2 · Card", "scroll");
  check("nothing switches while you type on the right", on(await right(), "Q1", "S3 · Shared") && await page.evaluate(() => document.activeElement.id === "thread-in" && document.activeElement.selectionStart === 4), JSON.stringify(await right()));
  await frame(page).evaluate(() => document.getElementById("box").focus());
  await board("S2 · Card", "comment");
  check("the draft stays with its question", on(await right(), "Q2", "S2 · Card") && (await page.locator("#thread-in").inputValue()) === "");
  await board("S1 · List", "scroll");
  check("and with the board it was typed on", on(await right(), "Q1", "S3 · Shared") && (await page.locator("#thread-in").inputValue()) === "half a thought", JSON.stringify(await right()));
  await page.locator("#thread-in").fill("");

  // a choice made on the right wins over a scroll that was still settling
  await page.locator("#thread-in").evaluate((t) => t.blur());
  const earlier = await lastJump(page);
  await page.locator("[data-fig]", { hasText: "S1 · List" }).click(); await board("S2 · Card", "scroll", page, earlier);
  check("Look at is not undone by a scroll reported just after it", on(await right(), "Q1", "S1 · List"), JSON.stringify(await right()));
  await page.waitForTimeout(700); await board("S2 · Card", "scroll", page, earlier);
  check("nor by one a slow visual reports late, from before the jump reached it", on(await right(), "Q1", "S1 · List"), JSON.stringify(await right()));
  await board("S2 · Card", "scroll");
  check("a scroll after the jump arrived is followed", on(await right(), "Q2", "S2 · Card"), JSON.stringify(await right()));
  await page.evaluate(() => new Promise((r) => { const f = document.getElementById("visual-frame"); showPending = null; setPanel("visual"); f.addEventListener("load", r, { once: true }); f.src = f.src; })); await page.waitForTimeout(200);
  await board("S1 · List", "scroll");
  check("a reloaded visual that was sent to no board is followed too", on(await right(), "Q1", "S1 · List"), JSON.stringify(await right()));

  // focus on the right: a box that is only focused, or was just staged from, does not stop the following
  const inBox = () => page.evaluate(() => ({ id: document.activeElement.id, value: document.activeElement.value, caret: document.activeElement.selectionStart }));
  await page.locator("#thread-in").click(); await board("S2 · Card", "scroll");
  check("an empty focused box does not hold the question", on(await right(), "Q2", "S2 · Card") && (await inBox()).id === "thread-in", JSON.stringify(await inBox()));
  await page.keyboard.type("on two"); await page.keyboard.press("Meta+Enter"); await page.waitForTimeout(100); await board("S1 · List", "scroll");
  check("nor does a box just staged from", on(await right(), "Q1", "S1 · List") && (await page.evaluate(() => local.staged.q2.thread.length)) === 1, JSON.stringify(await right()));
  await page.keyboard.press("Space"); await board("S2 · Card", "scroll"); await page.keyboard.type("lead");
  check("words begun with a space stay in the question they were begun in", on(await right(), "Q1", "S1 · List") && (await inBox()).value === " lead", JSON.stringify([await right(), await inBox()]));
  for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
  await board("S2 · Card", "scroll"); await page.keyboard.type("again");
  check("and so do words typed over ones just deleted", on(await right(), "Q1", "S1 · List") && (await inBox()).value === "again", JSON.stringify([await right(), await inBox()]));
  await page.locator("#thread-in").fill(""); await page.waitForTimeout(1100);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "に", selectionStart: 1, selectionEnd: 1 });
  await board("S2 · Card", "scroll"); await cdp.send("Input.insertText", { text: "日" });
  check("an IME composition is not moved or cut off", on(await right(), "Q1", "S1 · List") && (await inBox()).value === "日", JSON.stringify([await right(), await inBox()]));

  // following into a question that has a draft: the box was filled by the page, not by typing now
  await page.locator("#thread-in").fill(""); await page.evaluate(() => { (local.drafts.q2 ||= {}).thread = "kept"; local.drafts.q2.figure = "S2 · Card"; save(); }); await page.waitForTimeout(1100);
  await board("S2 · Card", "scroll");
  check("following into a drafted question puts the caret after the draft", on(await right(), "Q2", "S2 · Card") && (await inBox()).value === "kept" && (await inBox()).caret === 4, JSON.stringify(await inBox()));
  await board("S1 · List", "scroll");
  check("and that draft does not hold the question", on(await right(), "Q1", "S1 · List"), JSON.stringify(await right()));
  await board("S2 · Card", "scroll"); await page.keyboard.type("!"); await page.waitForTimeout(1100); await board("S1 · List", "scroll");
  check("until it is typed in", on(await right(), "Q2", "S2 · Card") && (await inBox()).value === "kept!", JSON.stringify([await right(), await inBox()]));
  await page.locator("#thread-in").fill(""); await page.waitForTimeout(1100);

  // the box typed in is gone after the switch: its keys must not become one-letter shortcuts
  await page.evaluate(() => setPanel("visual")); await page.locator("#feedback-in").click(); await board("S1 · List", "scroll"); await page.keyboard.type("so");
  check("focus moves on with the box, so typing never runs a shortcut", on(await right(), "Q1", "S1 · List") && (await inBox()).value === "so" && await page.evaluate(() => splitOn()), JSON.stringify([await right(), await inBox()]));
  await page.locator("#thread-in").fill(""); await page.locator("#thread-in").evaluate((t) => t.blur());

  // an older board page only sends the comment itself
  await post({ type: "grill-feedback", text: "S2 · Card: from an older board page" });
  check("an older board page's comment opens its question too", on(await right(), "Q2", "S2 · Card"), JSON.stringify(await right()));
  check("no page errors", page.errors.length === 0, page.errors.join(" | "));

  for (const width of [1000, 390]) {
    const p = await open(width), was = await p.locator("aside .head").textContent();
    await board("S2 · Card", "comment", p); await board("S2 · Card", "scroll", p);
    check(`${width} wide, with no question beside the visual, nothing follows`, (await p.locator("aside .head").textContent()) === was);
  }

  // ---- Stage answer on an added board comment (grill-stage-answer), and its Undo ----
  const events = () => readFileSync(join(session, "events.jsonl"), "utf8").trim().split("\n").filter(Boolean).map(JSON.parse);
  for (const width of [1440, 390]) {
    const p = await open(width), at = `answer, ${width} wide:`;
    const told = async () => (await frame(p).evaluate(() => window.got.filter((m) => m.type === "grill-staged").at(-1)));
    const stored = () => p.evaluate(() => ({ staged: local.staged, notes: local.vfeedback, drafts: local.drafts }));
    const add = (text) => post({ type: "grill-feedback", text }, p), stage = (text) => post({ type: "grill-stage-answer", text }, p);
    const undo = (a) => post({ type: "grill-unstage-answer", id: a.id, text: a.text }, p);
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const image = "Like this\n[image: attachments/0123456789abcdef.png]";

    check(`${at} the visual hears which boards can answer`, same((await told()).answerable, ["S1 · List", "S3 · Shared", "S2 · Card"]), JSON.stringify((await told()).answerable));
    await add("S2 · Card: " + image); await stage("S2 · Card: " + image);
    let s = await stored(), m = await told();
    check(`${at} the comment becomes its question's answer, image and all, and is no longer a comment`, same(s.staged.q2, { answer: { kind: "text", text: image, figure: "S2 · Card" } }) && !s.notes.length, JSON.stringify(s));
    check(`${at} the visual hears it is the answer`, same(m.answers, [{ label: "S2 · Card", id: "q2", text: image }]) && !m.notes.length, JSON.stringify(m));
    check(`${at} it counts once`, (await p.locator("#send").textContent()).includes("Send 1"), await p.locator("#send").textContent());
    if (width > 1100) check(`${at} the right side shows it as the answer`, on(await right(p), "Q2", "S2 · Card") && (await p.locator("aside .msgs").innerText()).toLowerCase().includes("staged as your answer"));

    await add("S2 · Card: a better answer"); await stage("S2 · Card: a better answer"); s = await stored();
    check(`${at} a new answer replaces it, and the replaced words go back to being a comment`, s.staged.q2.answer.text === "a better answer" && same(s.notes, ["S2 · Card: " + image]), JSON.stringify(s));
    await undo((await told()).answers[0]); s = await stored(); m = await told();
    check(`${at} Undo takes back the answer and keeps the comment`, !s.staged.q2 && s.notes.includes("S2 · Card: a better answer") && !m.answers.length, JSON.stringify(s));

    await p.evaluate(() => { stageAnswer("q1", { kind: "text", text: "typed in the card" }); });
    await add("S1 · List: from the board"); await stage("S1 · List: from the board"); s = await stored();
    check(`${at} an answer typed in the card goes back to its box when replaced`, s.staged.q1.answer.text === "from the board" && s.drafts.q1.free === "typed in the card", JSON.stringify(s));
    await undo({ id: "q1", text: "from the board" }); await p.evaluate(() => { stageAnswer("q1", { kind: "accept", option: "A" }); });
    await stage("S1 · List: from the board"); s = await stored();
    check(`${at} it replaces a picked option`, s.staged.q1.answer.text === "from the board" && !s.staged.q1.answer.option, JSON.stringify(s));

    await add("S4 · Nobody's: hello"); const was = JSON.stringify(await stored());
    await stage("S4 · Nobody's: hello"); await stage("S2 · Card: never added"); await stage(7); await post({ type: "grill-stage-answer" }, p);
    await undo({ id: "q1", text: "other words" }); await undo({ id: "nope", text: "x" }); await undo({});
    check(`${at} a board with no question, or a message that matches nothing, changes nothing`, JSON.stringify(await stored()) === was && !(await told()).answerable.includes("S4 · Nobody's"), JSON.stringify(await stored()));

    cli(["patch", "--session", session], JSON.stringify({ visual: { drawing: { seq: 1 } }, questions: [{ id: "q2", needsVisual: 9 }] }));
    await p.waitForFunction(() => pictureComing(byId("q2"))); await p.waitForTimeout(150);
    await stage("S2 · Card: a better answer");
    check(`${at} no answer while its picture is coming`, !(await told()).answerable.includes("S2 · Card") && !(await stored()).staged.q2);
    cli(["patch", "--session", session], JSON.stringify({ visual: { drawing: null }, questions: [{ id: "q2", needsVisual: null }] }));
    await p.waitForFunction(() => !pictureComing(byId("q2"))); await p.waitForTimeout(150);

    const sent = events().length;
    await p.locator("#send").click(); await p.waitForFunction(() => local.pending.length > 0);
    for (let i = 0; i < 40 && events().length === sent; i++) await p.waitForTimeout(50);
    const actions = events().at(-1).actions;
    check(`${at} it is sent once, as the answer`, actions.filter((a) => (a.text || "").includes("from the board")).length === 1 && actions.some((a) => a.type === "answer" && a.q === "q1" && a.text === "from the board" && a.figure === "S1 · List"), JSON.stringify(actions));
    cli(["patch", "--session", session], JSON.stringify({ agent: { status: "waiting", handled: events().length } }));
    check(`${at} no page errors`, p.errors.length === 0, p.errors.join(" | "));
    await p.close();
  }
} finally {
  if (browser) await browser.close();
  child.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`board follow e2e: ${results.length - failed.length}/${results.length} checks passed${failed.length ? " — FAILED: " + failed.map((r) => r.name).join("; ") : ""}`);
process.exit(failed.length ? 1 : 0);
