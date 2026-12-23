// Switching between the questions and the visual: the switch in reach at any scroll position
// (header on wide screens, sticky footer on a phone), the V key, side by side on a wide screen,
// the visual's way back to a question (grill-open-question, grill-key), each view keeping
// its scroll position, Side by side as a setting apart from the view, the one-letter shortcuts
// (S, F, D, T, L, M) and their visible keycaps.
// PLAYWRIGHT_PKG=/path/to/@playwright/test/index.mjs node test/view-switch.e2e.mjs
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
const env = { ...process.env, GRILL_HOME: mkdtempSync(join(tmpdir(), "grill-view-switch-")) };
const { session } = JSON.parse(execFileSync(process.execPath, [server, "new", "--topic", "View switch"], { env, encoding: "utf8", cwd: mkdtempSync(join(tmpdir(), "grill-view-proj-")) }));
const stateFile = join(session, "state.json");
const state = JSON.parse(readFileSync(stateFile, "utf8"));
const long = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of a long body, so the card scrolls.`).join("\n");
const pixel = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const question = (id, fig) => ({ id, round: 1, deps: [], title: `Case ${id.toUpperCase()}`, body: long, options: [{ k: "A", text: "Pass" }, { k: "B", text: "Fail" }],
  rec: { option: "A", why: "It passed." }, status: "open", durable: false, updated: false, thread: [], figures: [fig] });
state.questions = [question("q1", "B1 · First case"), question("q2", "B2 · Second case"), { ...question("q3", "B3 · Third case"), level: "skim" }];
state.agent = { status: "waiting", since: new Date().toISOString(), handled: 0 };
state.visual = { kind: "prototype", version: 1, at: new Date().toISOString(), note: "Evidence", thread: [], stale: false };
writeFileSync(stateFile, JSON.stringify(state, null, 2));
// A tall visual that speaks the bridge: it keeps what the page sends, scrolls to a figure on
// grill-show, and posts grill-open-question and grill-key as a board visual does.
writeFileSync(join(session, "visual.html"), `<!doctype html><title>fixture</title><body style="margin:0">
${["B1 · First case", "B2 · Second case", "B3 · Third case"].map((l, i) => `<figure data-label="${l}" style="height:900px;margin:0;border-bottom:1px solid #ccc"><figcaption>${l}</figcaption><button id="open-${i + 1}" onclick="parent.postMessage({type:'grill-open-question',id:'q${i + 1}'},'*')">Back to Q${i + 1}</button></figure>`).join("")}
<button id="open-bad" onclick="parent.postMessage({type:'grill-open-question',id:'nope'},'*')">bad</button>
<button id="zoom-it" onclick="parent.postMessage({type:'grill-zoom',src:'data:image/png;base64,${pixel}',label:'Board',kind:'image',at:1,of:3},'*')">zoom</button>
<textarea id="ta"></textarea>
<script>
window.got = [];
addEventListener("message", (e) => { if (e.source !== parent) return; window.got.push(e.data);
  if (e.data.type === "grill-show") { const f = [...document.querySelectorAll("figure")].find((x) => x.dataset.label === e.data.label); if (f) scrollTo(0, f.offsetTop); } });
addEventListener("keydown", (e) => { if ("vsfdtlm".includes(e.key) && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.repeat && !e.target.closest("textarea")) { e.preventDefault(); parent.postMessage({ type: "grill-key", key: e.key }, "*"); } });
</script></body>`);

const results = [];
const check = (name, ok, extra = "") => { results.push({ name, ok }); if (!ok) console.log("FAIL", name, extra); };
// one keydown on the focused element, as the browser would send it (keyCode set by hand: the init ignores it)
const keydown = (page, init) => page.evaluate((init) => {
  const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  if (init.keyCode) Object.defineProperty(e, "keyCode", { value: init.keyCode });
  (document.activeElement || document.body).dispatchEvent(e);
}, init);
// after a visual's open-question, keyboard focus sits on the opened card's heading
const headFocused = (page, title) => page.evaluate((title) => { const a = document.activeElement; return a.matches(".card h2") && a.textContent === title; }, title);
// each key once with each modifier held, dispatched on the focused element as the browser would
const withModifiers = (page, keys) => page.evaluate((keys) => {
  for (const key of keys) for (const mod of ["shiftKey", "altKey", "ctrlKey", "metaKey"])
    (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key, [mod]: true, bubbles: true, cancelable: true }));
}, keys);
const child = spawn(process.execPath, [server, "serve", "--session", session], { env, stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    let out = ""; const t = setTimeout(() => reject(new Error("Server did not become ready")), 5000);
    child.stdout.on("data", (c) => { out += c; const line = out.split("\n").find((s) => s.includes('"type":"ready"')); if (line) { clearTimeout(t); resolve(JSON.parse(line).url); } });
  });
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  const shot = async (p, name) => { if (evidence) await p.screenshot({ path: join(evidence, name) }); };
  const body = (p) => p.evaluate(() => ({ visualize: document.body.classList.contains("visualize"), split: document.body.classList.contains("split") }));
  const frameY = (p) => p.frameLocator("#visual-frame").locator("body").evaluate(() => scrollY);
  const got = (p) => p.frameLocator("#visual-frame").locator("body").evaluate(() => window.got);

  // ---- wide screen ----
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  await page.locator(".card").waitFor();
  const vz = page.locator("#visualize"), vzLabel = () => vz.locator(".lbl").textContent();
  const sp = page.locator("#split-toggle"), pressed = () => sp.getAttribute("aria-pressed");
  check("wide: the header switch names where it goes and its key", (await vzLabel()) === "Visual · v1" && (await vz.getAttribute("title")) === "Show the visual (V)" && (await vz.getAttribute("aria-keyshortcuts")) === "v");
  check("wide: the header switch shows its V keycap, hidden from its accessible name", await vz.locator("kbd").isVisible() && (await vz.locator("kbd").textContent()) === "V" && (await vz.locator("kbd").getAttribute("aria-hidden")) === "true");
  check("wide: the footer shows the send keycaps", await page.locator("footer .keys").isVisible() && (await page.locator("footer .keys kbd").allTextContents()).join("") === "⌘↩");
  check("wide: Side by side shows the setting, on by default, in the questions view; the footer switch stays hidden", await sp.isVisible() && (await pressed()) === "true" && await page.locator("#view-switch").isHidden());
  check("wide: the page itself never scrolls, so the header switch is always on screen", await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1));
  await page.locator(".item", { hasText: "Q2" }).click();
  await page.locator("main").evaluate((m) => { m.scrollTop = 400; });
  await page.waitForTimeout(100);
  await page.keyboard.press("v");
  check("wide: V opens the visual, side by side by default", JSON.stringify(await body(page)) === '{"visualize":true,"split":true}' && (await pressed()) === "true");
  check("wide: side by side keeps the card where it was", Math.abs((await page.locator("main").evaluate((m) => m.scrollTop)) - 400) <= 1);
  await page.frameLocator("#visual-frame").locator("#open-1").waitFor();
  const g0 = await got(page);
  check("wide: grill-staged carries each figure's question", JSON.stringify(g0.filter((m) => m.type === "grill-staged").pop().figures) === JSON.stringify([{ label: "B1 · First case", id: "q1" }, { label: "B2 · Second case", id: "q2" }, { label: "B3 · Third case", id: "q3" }]));
  await shot(page, "wide-side-by-side.png");

  // visual → question, side by side: the card changes beside the visual, flashed, scrolled to its top
  await page.frameLocator("#visual-frame").locator("body").evaluate(() => scrollTo(0, 1700));
  await page.frameLocator("#visual-frame").locator("#open-3").click();
  await page.waitForFunction(() => document.querySelector(".item.selected")?.dataset.q === "q3");
  check("wide: a visual's open-question selects the question and keeps side by side", JSON.stringify(await body(page)) === '{"visualize":true,"split":true}' && (await page.locator(".card h2").textContent()) === "Case Q3");
  check("wide: the opened card is outlined and at its top", await page.locator("main.flash").count() === 1 && (await page.locator("main").evaluate((m) => m.scrollTop)) === 0);
  check("wide: the visual stays where it was", Math.abs((await frameY(page)) - 1700) <= 2);
  check("wide: side by side, focus moves to the opened question's heading", await headFocused(page, "Case Q3"));
  await shot(page, "wide-open-question-flash.png");
  await page.waitForFunction(() => !document.querySelector("main.flash"), null, { timeout: 4000 });
  check("wide: the outline fades after a moment", true);
  await page.frameLocator("#visual-frame").locator("#open-bad").click();
  await page.evaluate(() => postMessage({ type: "grill-open-question", id: "q1" }, "*"));
  await page.waitForTimeout(300);
  check("wide: an unknown id, or the message from anything but the frame, is ignored", (await page.locator(".item.selected").getAttribute("data-q")) === "q3");

  // Look at from the card side by side: the visual scrolls, the card stays
  await page.frameLocator("#visual-frame").locator("body").evaluate(() => scrollTo(0, 0));
  await page.locator('[data-fig="B3 · Third case"]').click();
  await page.waitForTimeout(200);
  check("wide: Look at side by side scrolls the visual and keeps the card", Math.abs((await frameY(page)) - 1800) <= 2 && (await page.locator(".card h2").textContent()) === "Case Q3" && (await body(page)).split);

  // right panel switches between the visual's feedback and the discussion
  check("wide: the right panel starts on the current question and its picture", (await page.locator("aside .head h3").textContent()) === "Commenting for Q3" && await page.locator(".aside-tabs [aria-pressed=true]").getAttribute("data-panel") === "question");
  await page.locator('.aside-tabs [data-panel="question"]').click();
  check("wide: the panel's Discussion tab shows the question's thread", (await page.locator("aside .head h3").textContent()) === "Commenting for Q3" && await page.locator("#thread-in").count() === 1);
  await page.locator('.aside-tabs [data-panel="visual"]').click();

  // V: ignored in a text box, with a modifier, and while an image is full screen; works from inside the visual
  await page.locator("#feedback-in").focus(); await page.keyboard.press("v");
  check("wide: V typed in a text box stays text", (await page.locator("#feedback-in").inputValue()) === "v" && (await body(page)).visualize);
  await page.locator("#feedback-in").fill(""); await page.locator("main").click({ position: { x: 5, y: 5 } });
  // synthetic keydowns keep the key lowercase: a real Shift+V arrives as "V", which no shortcut matches anyway
  await withModifiers(page, ["v"]);
  check("wide: V with a modifier does nothing", (await body(page)).visualize);
  await page.evaluate(() => { document.getElementById("zoom").hidden = false; });
  await page.keyboard.press("v");
  check("wide: V does nothing while the full-screen view is open", (await body(page)).visualize);
  await page.evaluate(() => { document.getElementById("zoom").hidden = true; });
  await page.frameLocator("#visual-frame").locator("#open-2").focus();
  await page.keyboard.press("v");
  await page.waitForFunction(() => !document.body.classList.contains("visualize"));
  check("wide: V pressed inside the visual switches to the questions (grill-key)", (await vzLabel()) === "Visual · v1" && (await vz.getAttribute("title")) === "Show the visual (V)");

  // V only switches views: the Side by side setting stays as it is through any number of presses
  await page.locator("main").click({ position: { x: 5, y: 5 } });
  const seen = [];
  for (let i = 0; i < 4; i++) { await page.keyboard.press("v"); await page.waitForTimeout(60); seen.push(`${(await body(page)).visualize}:${await pressed()}`); }
  check("wide: V flips the view and never the Side by side pressed state", seen.join(",") === "true:true,false:true,true:true,false:true", seen.join(","));

  // Side by side only changes the setting: never the view, in either view
  await page.locator(".item", { hasText: "Q2" }).click();
  await page.locator("main").evaluate((m) => { m.scrollTop = 300; });
  await page.waitForTimeout(100);
  await sp.click();
  check("wide: Side by side in the questions view turns the setting off and stays on the questions", !(await body(page)).visualize && (await pressed()) === "false" && Math.abs((await page.locator("main").evaluate((m) => m.scrollTop)) - 300) <= 1);
  const seenOff = [];
  for (let i = 0; i < 2; i++) { await page.keyboard.press("v"); await page.waitForTimeout(60); seenOff.push(`${(await body(page)).visualize}:${await pressed()}`); }
  check("wide: with the setting off, V still keeps it off", seenOff.join(",") === "true:false,false:false", seenOff.join(","));
  await page.keyboard.press("v");
  check("wide: the visual view with the setting off is the visual alone", JSON.stringify(await body(page)) === '{"visualize":true,"split":false}' && await page.locator("main").isHidden());
  await sp.click();
  check("wide: Side by side in the visual view turns the card on and stays on the visual", JSON.stringify(await body(page)) === '{"visualize":true,"split":true}' && (await pressed()) === "true");
  await sp.click();
  check("wide: Side by side off leaves the visual alone", JSON.stringify(await body(page)) === '{"visualize":true,"split":false}' && await page.locator("main").isHidden() && (await pressed()) === "false");
  await shot(page, "wide-visual-alone.png");
  await page.frameLocator("#visual-frame").locator("body").evaluate(() => scrollTo(0, 1000));
  await page.keyboard.press("v");
  await page.waitForFunction(() => !document.body.classList.contains("visualize"));
  await page.waitForTimeout(100);
  check("wide: back on the questions, the card is where it was left", Math.abs((await page.locator("main").evaluate((m) => m.scrollTop)) - 300) <= 1);
  await vz.click();
  await page.waitForTimeout(100);
  check("wide: back on the visual, it shows the current question's picture", Math.abs((await frameY(page)) - 900) <= 2);
  await page.frameLocator("#visual-frame").locator("#open-1").click();
  await page.waitForFunction(() => !document.body.classList.contains("visualize") && document.querySelector("main").scrollTop === 0);
  check("wide: with the visual alone, open-question goes to the questions on that card", (await page.locator(".item.selected").getAttribute("data-q")) === "q1" && (await page.locator("main").evaluate((m) => m.scrollTop)) === 0);
  check("wide: in the questions view, focus moves to the opened question's heading", await headFocused(page, "Case Q1"));
  await page.locator("#terms-toggle").focus(); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab");
  check("wide: a keyboard-focused button shows a focus ring", await page.evaluate(() => { const b = document.activeElement; return b.tagName === "BUTTON" && b.matches(":focus-visible") && getComputedStyle(b).outlineStyle === "solid"; }));
  // the other one-letter shortcuts: S, F, D, T, L, M, each with its keycap and aria-keyshortcuts
  const cap = async (sel, k) => (await page.locator(`${sel} kbd`).isVisible()) && (await page.locator(`${sel} kbd`).textContent()) === k
    && (await page.locator(`${sel} kbd`).getAttribute("aria-hidden")) === "true" && (await page.locator(sel).getAttribute("aria-keyshortcuts")) === k.toLowerCase();
  check("keys: S, T, L and M show their keycaps", await cap("#split-toggle", "S") && await cap("#terms-toggle", "T") && await cap("#levels-toggle", "L") && await cap("#theme-toggle", "M"));
  await page.locator("main").click({ position: { x: 5, y: 5 } });
  const seenS = [];
  for (let i = 0; i < 3; i++) { await page.keyboard.press("s"); await page.waitForTimeout(60); seenS.push(`${(await body(page)).visualize}:${await pressed()}`); }
  check("keys: S in the questions view flips the setting and never the view", seenS.join(",") === "false:true,false:false,false:true", seenS.join(","));
  await page.keyboard.press("v");
  check("keys: with S on, V opens side by side", JSON.stringify(await body(page)) === '{"visualize":true,"split":true}');
  check("keys: the right panel tabs show F and D", await cap('.aside-tabs [data-panel="visual"]', "F") && await cap('.aside-tabs [data-panel="question"]', "D"));
  await shot(page, "wide-keycaps-side-by-side.png");
  await page.keyboard.press("d");
  check("keys: D shows the discussion", (await page.locator("aside .head h3").textContent()) === "Commenting for Q1");
  await page.keyboard.press("f");
  check("keys: F shows the visual's feedback", (await page.locator("aside .head h3").textContent()) === "Visual feedback");
  await page.keyboard.press("s");
  check("keys: S in the visual view turns the card off and stays on the visual", JSON.stringify(await body(page)) === '{"visualize":true,"split":false}' && (await pressed()) === "false");
  await page.keyboard.press("d");
  check("keys: D and F work with the visual alone too", (await page.locator("aside .head h3").textContent()) === "Commenting for Q1");
  await page.keyboard.press("f");
  await page.keyboard.press("s");
  check("keys: S turns the card back on", JSON.stringify(await body(page)) === '{"visualize":true,"split":true}' && (await pressed()) === "true");
  const termsOpen = () => page.locator("#terms").evaluate((t) => t.classList.contains("show"));
  const levelsOpen = () => page.locator("#levels").evaluate((t) => t.classList.contains("show"));
  await page.keyboard.press("t");
  const t1 = await termsOpen(); await page.keyboard.press("t");
  check("keys: T opens and closes Terms", t1 && !(await termsOpen()));
  await page.keyboard.press("l");
  const l1 = await levelsOpen(); await page.keyboard.press("l");
  check("keys: L opens and closes Levels", l1 && !(await levelsOpen()));
  const mode = () => page.locator("#theme-toggle").getAttribute("data-mode");
  const m0 = await mode(); await page.keyboard.press("m"); const m1 = await mode(); await page.keyboard.press("m"); await page.keyboard.press("m");
  check("keys: M changes the theme (three presses come back round)", m1 !== m0 && (await mode()) === m0, `${m0} ${m1}`);
  // ignored in a text box, with a modifier, on repeat and while full screen
  const snap = async () => JSON.stringify([await body(page), await pressed(), await page.locator("aside .head h3").textContent(), await termsOpen(), await levelsOpen(), await mode()]);
  const before = await snap();
  await page.locator("#feedback-in").focus(); await page.keyboard.type("sfdtlm");
  check("keys: S F D T L M typed in a text box stay text", (await page.locator("#feedback-in").inputValue()) === "sfdtlm" && (await snap()) === before);
  await page.locator("#feedback-in").fill(""); await page.locator("main").click({ position: { x: 5, y: 5 } });
  await withModifiers(page, ["s", "f", "d", "t", "l", "m"]);
  check("keys: with a modifier they do nothing", (await snap()) === before);
  await keydown(page, { key: "S" }); const capsS = JSON.stringify(await body(page)); await keydown(page, { key: "S" });
  check("keys: Caps Lock S (key S, no Shift) turns Side by side off and on", capsS === '{"visualize":true,"split":false}' && (await snap()) === before, capsS);
  await keydown(page, { key: "S", shiftKey: true });
  check("keys: Shift+S does nothing", (await snap()) === before);
  await keydown(page, { key: "s", isComposing: true }); const composing = await snap();
  await keydown(page, { key: "s", keyCode: 229 });
  check("keys: a key during IME composition (isComposing, or keyCode 229) does nothing", composing === before && (await snap()) === before);
  await page.evaluate(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "s", repeat: true, bubbles: true })));
  check("keys: a repeated key does nothing", (await snap()) === before);
  await page.evaluate(() => { document.getElementById("zoom").hidden = false; });
  for (const k of ["s", "d", "t", "l", "m"]) await page.keyboard.press(k);
  await page.evaluate(() => { document.getElementById("zoom").hidden = true; });
  check("keys: they do nothing while the full-screen view is open", (await snap()) === before);
  // pressed with focus inside the visual, each key reaches the page as grill-key
  // the message is asynchronous, so each press waits a moment for the page to act on it
  const frameKey = async (k) => { await page.frameLocator("#visual-frame").locator("#open-2").focus(); await page.keyboard.press(k); await page.waitForTimeout(80); };
  const panelH = () => page.locator("aside .head h3").textContent();
  await frameKey("d");
  check("frame keys: D shows the discussion", (await panelH()) === "Commenting for Q1");
  await frameKey("f");
  check("frame keys: F shows the visual's feedback", (await panelH()) === "Visual feedback");
  await frameKey("s");
  const sOff = JSON.stringify(await body(page)); await frameKey("s");
  check("frame keys: S turns side by side off and on", sOff === '{"visualize":true,"split":false}' && JSON.stringify(await body(page)) === '{"visualize":true,"split":true}', sOff);
  await frameKey("t"); const ft = await termsOpen(); await frameKey("t");
  check("frame keys: T opens and closes Terms", ft && !(await termsOpen()));
  await frameKey("l"); const fl = await levelsOpen(); await frameKey("l");
  check("frame keys: L opens and closes Levels", fl && !(await levelsOpen()));
  const fm0 = await mode(); await frameKey("m"); const fm1 = await mode();
  await frameKey("m"); await frameKey("m");
  check("frame keys: M changes the theme", fm1 !== fm0 && (await mode()) === fm0);
  check("frame keys: the page leaves focus in the visual", await page.evaluate(() => document.activeElement.id) === "visual-frame");
  await page.frameLocator("#visual-frame").locator("#ta").focus(); await page.keyboard.type("sfdtlm");
  check("frame keys: typed in the visual's text box they stay text", (await page.frameLocator("#visual-frame").locator("#ta").inputValue()) === "sfdtlm" && (await snap()) === before);
  const post = (key) => page.frameLocator("#visual-frame").locator("body").evaluate((b, key) => parent.postMessage({ type: "grill-key", key }, "*"), key);
  for (const k of ["x", "S", "toString", "constructor", "", "Enter"]) await post(k);
  await page.waitForTimeout(100);
  check("frame keys: any other grill-key is ignored", (await snap()) === before && errors.length === 0, errors.join(" | "));
  await page.evaluate(() => { document.getElementById("zoom").hidden = false; });
  for (const k of ["s", "d", "t", "l", "m", "v"]) await post(k);
  await page.waitForTimeout(100);
  await page.evaluate(() => { document.getElementById("zoom").hidden = true; });
  check("frame keys: ignored while the full-screen view is open", (await snap()) === before);
  // a clicked button keeps focus, and the keys still work (none of them presses it)
  await page.locator("#terms-toggle").click(); await page.locator("#terms-toggle").click();
  await page.keyboard.press("d");
  check("focused button: D works with the Terms button focused", (await panelH()) === "Commenting for Q1" && !(await termsOpen()));
  await page.locator('.aside-tabs [data-panel="question"]').click(); await page.keyboard.press("f");
  check("focused button: F works after clicking the Discussion tab", (await panelH()) === "Visual feedback");
  await page.locator("#split-toggle").click(); await page.locator("#split-toggle").click();
  await page.keyboard.press("s");
  const sFocus = JSON.stringify(await body(page)); await page.keyboard.press("s");
  check("focused button: S works with the Side by side button focused, once per press", sFocus === '{"visualize":true,"split":false}' && JSON.stringify(await body(page)) === '{"visualize":true,"split":true}', sFocus);
  await page.locator("#theme-toggle").click(); await page.locator("#theme-toggle").click(); await page.locator("#theme-toggle").click();
  await page.keyboard.press("t"); const bt = await termsOpen(); await page.keyboard.press("t");
  check("focused button: T works with the theme button focused, and the theme is unchanged", bt && !(await termsOpen()) && (await snap()) === before);
  await page.keyboard.press("v");
  await page.waitForFunction(() => !document.body.classList.contains("visualize"));
  // the full-screen view shows its keys: esc on Close, the arrows when there are several items
  await vz.click();
  await page.frameLocator("#visual-frame").locator("#zoom-it").click();
  await page.locator("#zoom").waitFor();
  check("wide: the full-screen view shows esc on Close and the arrow keycaps", await page.locator("#zoom-close kbd").isVisible() && (await page.locator("#zoom-close").getAttribute("aria-keyshortcuts")) === "Escape"
    && (await page.locator("#zoom-hint .keys kbd").allTextContents()).join("") === "←→");
  await shot(page, "wide-zoom-keys.png");
  await page.keyboard.press("Escape");
  check("wide: esc closes the full-screen view", await page.locator("#zoom").isHidden());
  await vz.click();

  const q2 = page.getByRole("button", { name: /Case Q2/ });
  const navWidth = async () => (await page.locator("nav").boundingBox()).width;
  const listWidth = await navWidth();
  await q2.focus();
  await page.keyboard.press("Enter");
  check("wide: Enter on another row switches details", await q2.getAttribute("aria-expanded") === "true"
    && await page.locator(".card h2").textContent() === "Case Q2");
  await page.keyboard.press("Space");
  check("wide: activating the open question's row does nothing", await q2.getAttribute("aria-expanded") === "true" && await page.locator("main").isVisible());
  const listOnly = page.locator("#list-only");
  await listOnly.focus(); await page.keyboard.press("Enter");
  check("wide: the list icon hides the question and widens the list, keeping focus", await page.locator("main").isHidden() && await navWidth() > listWidth
    && await listOnly.getAttribute("aria-pressed") === "true" && await listOnly.evaluate((el) => el === document.activeElement));
  await page.keyboard.press("Enter");
  check("wide: the same icon brings the question back", await page.locator("main").isVisible() && await navWidth() === listWidth && await page.locator(".card h2").textContent() === "Case Q2");

  await vz.click();
  const visualWidth = async () => (await page.locator("#visual").boundingBox()).width;
  const splitWidth = await visualWidth();
  await page.locator("#split-toggle").click();
  check("wide: Side by side gives the visual the card's room, with no close button on the card", await page.locator("main").isHidden() && await visualWidth() > splitWidth
    && await page.getByRole("button", { name: "Close details" }).count() === 0);
  await page.locator("#split-toggle").click();
  await vz.click(); await listOnly.click(); await vz.click(); // list alone, then the visual: no question beside it
  check("wide: with the question hidden the visual has the room", await page.locator("main").isHidden() && await visualWidth() > splitWidth && (await pressed()) === "true");
  await page.frameLocator("#visual-frame").locator("#open-2").click();
  await page.locator("main .card").waitFor();
  check("wide: a verdict link opens the detail beside the visual", await visualWidth() === splitWidth
    && (await body(page)).split && await headFocused(page, "Case Q2"));
  await vz.click();
  check("wide: no page errors", errors.length === 0, errors.join(" | "));

  // ---- narrower desktop: no side by side ----
  await page.setViewportSize({ width: 1000, height: 800 });
  await vz.click();
  check("medium: below 1100 px the visual view is the visual alone and Side by side hides", JSON.stringify(await body(page)) === '{"visualize":true,"split":false}' && await page.locator("#split-toggle").isHidden());
  await page.keyboard.press("s");
  check("medium: S does nothing while Side by side is hidden", (await pressed()) === "true" && JSON.stringify(await body(page)) === '{"visualize":true,"split":false}');
  await vz.click();
  await page.close();

  // ---- phone ----
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const ph = await ctx.newPage();
  const perr = []; ph.on("pageerror", (e) => perr.push(String(e)));
  await ph.goto(url);
  await ph.locator(".card").waitFor();
  const sw = ph.locator("#view-switch");
  check("phone: the switch sits in the footer and the header one is hidden", await sw.isVisible() && await ph.locator("header #visualize").isHidden() && (await sw.textContent()) === "Visual · v1");
  check("phone: no keycaps on a touch screen", await ph.locator("footer .keys").isHidden() && await ph.locator("#split-toggle").isHidden()
    && await ph.locator("header kbd").evaluateAll((ks) => ks.every((k) => getComputedStyle(k).display === "none")));
  await ph.evaluate(() => scrollTo(0, 700));
  await ph.waitForTimeout(100);
  const box = await sw.boundingBox();
  check("phone: mid-scroll the switch is on screen, at the bottom, finger-sized", box.y > 844 - 140 && box.y + box.height <= 844 && box.height >= 44, JSON.stringify(box));
  check("phone: the footer does not cover the page's end", await ph.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight); const f = document.querySelector("footer").getBoundingClientRect(), a = document.querySelector("aside").getBoundingClientRect(); return a.bottom <= f.top + 1; }));
  await ph.evaluate(() => scrollTo(0, 700));
  await ph.waitForTimeout(100);
  await shot(ph, "phone-questions-mid-scroll.png");
  const qY = await ph.evaluate(() => scrollY);
  await sw.click();
  await ph.waitForFunction(() => document.body.classList.contains("visualize"));
  await ph.waitForTimeout(150);
  const visTop = await ph.evaluate(() => document.getElementById("visual").offsetTop - document.querySelector("header").offsetHeight);
  check("phone: the first visit to the visual puts it under the header", Math.abs((await ph.evaluate(() => scrollY)) - visTop) <= 2 && (await sw.textContent()) === "Questions");
  await shot(ph, "phone-visual.png");
  await ph.frameLocator("#visual-frame").locator("body").evaluate(() => scrollTo(0, 1200));
  await sw.click();
  await ph.waitForFunction(() => !document.body.classList.contains("visualize"));
  await ph.waitForTimeout(150);
  check("phone: back on the questions, the page is where it was left", Math.abs((await ph.evaluate(() => scrollY)) - qY) <= 2, `${qY} vs ${await ph.evaluate(() => scrollY)}`);
  await sw.click();
  await ph.waitForFunction(() => document.body.classList.contains("visualize"));
  await ph.waitForTimeout(150);
  check("phone: back on the visual, it shows the current question's picture", Math.abs(await frameY(ph)) <= 2);
  await ph.frameLocator("#visual-frame").locator("#open-2").click();
  await ph.waitForFunction(() => !document.body.classList.contains("visualize"));
  await ph.waitForTimeout(150);
  const mainTop = await ph.evaluate(() => document.getElementById("main").offsetTop - document.querySelector("header").offsetHeight);
  check("phone: open-question shows that card at the top of the screen, outlined", (await ph.locator(".item.selected").getAttribute("data-q")) === "q2" && Math.abs((await ph.evaluate(() => scrollY)) - mainTop) <= 2 && await ph.locator("main.flash").count() === 1);
  check("phone: focus moves to the opened question's heading", await headFocused(ph, "Case Q2"));
  await shot(ph, "phone-open-question.png");
  await ph.evaluate(() => scrollTo(0, 0));
  await ph.frameLocator("#visual-frame").locator("body").evaluate(() => scrollTo(0, 0));
  await ph.locator(`[data-fig="B2 · Second case"]`).click();
  await ph.waitForFunction(() => document.body.classList.contains("visualize"));
  await ph.waitForTimeout(250);
  check("phone: Look at goes to the visual's top, scrolled to its figure", Math.abs((await ph.evaluate(() => scrollY)) - visTop) <= 2 && Math.abs((await frameY(ph)) - 900) <= 2);
  // a key acts only when its control is on screen: Terms and theme fold away in the phone header until ⋯ opens it
  const phState = () => ph.evaluate(() => JSON.stringify([document.getElementById("terms").classList.contains("show"), document.getElementById("theme-toggle").dataset.mode]));
  const phBefore = await phState();
  await keydown(ph, { key: "t" }); await keydown(ph, { key: "m" });
  check("phone: T and M do nothing while the header is folded", (await phState()) === phBefore && await ph.locator("#terms-toggle").isHidden());
  await ph.locator("#hdr-more").click();
  await keydown(ph, { key: "t" }); const phTerms = await phState(); await keydown(ph, { key: "t" });
  await keydown(ph, { key: "m" }); const phTheme = await phState(); await keydown(ph, { key: "m" }); await keydown(ph, { key: "m" });
  check("phone: with ⋯ open, T opens Terms and M changes the theme", JSON.parse(phTerms)[0] && JSON.parse(phTheme)[1] !== JSON.parse(phBefore)[1] && (await phState()) === phBefore, `${phTerms} ${phTheme}`);
  await ph.locator("#hdr-more").click();
  const phView = (await body(ph)).visualize; await keydown(ph, { key: "v" });
  check("phone: V switches views through the footer switch", (await body(ph)).visualize !== phView && await ph.locator("header #visualize").isHidden());
  await keydown(ph, { key: "v" });

  await ph.frameLocator("#visual-frame").locator("#open-2").tap();
  await ph.locator(".card h2").filter({ hasText: "Case Q2" }).waitFor();
  await ph.locator('.opt[data-opt="B"]').tap();
  await ph.locator("#free").fill("Draft verdict");
  await ph.locator("#thread-in").fill("Draft discussion");
  await ph.evaluate(() => { document.activeElement.blur(); scrollTo(0, 0); });
  const phoneRow = ph.getByRole("button", { name: /Case Q2/ });
  const navHeight = async () => (await ph.locator("nav").boundingBox()).height;
  const detailHeight = await navHeight();
  await phoneRow.tap();
  check("phone: tapping the open case does nothing", await ph.locator("main").isVisible() && await navHeight() === detailHeight);
  await ph.locator("#list-only").tap();
  check("phone: the list icon expands the list and keeps its staged mark", await ph.locator("main").isHidden()
    && await ph.locator("aside").isHidden() && await navHeight() > detailHeight
    && await phoneRow.locator(".mark.staged").isVisible());
  state.note = "The agent updated the session.";
  writeFileSync(stateFile, JSON.stringify(state, null, 2));
  await ph.locator("nav .note").waitFor();
  check("phone: an incoming state update leaves the detail closed", await ph.locator("main").isHidden()
    && await phoneRow.getAttribute("aria-expanded") === "false");
  await phoneRow.tap();
  check("phone: reopening restores the staged verdict and both drafts", await ph.locator('.opt.staged[data-opt="B"]').isVisible()
    && await ph.locator("#free").inputValue() === "Draft verdict"
    && await ph.locator("#thread-in").inputValue() === "Draft discussion");
  // the way back to the list: scroll up from the question, then the icon above it
  const phoneList = ph.locator("#list-only");
  await ph.locator("#free").scrollIntoViewIfNeeded();
  let finishUpload;
  const uploadGate = new Promise((resolve) => { finishUpload = resolve; });
  await ph.route("**/attach", async (route) => { await uploadGate; await route.continue(); });
  try {
    await ph.locator('aside .att-row input[type="file"]').setInputFiles({
      name: "evidence.png", mimeType: "image/png", buffer: Buffer.from(pixel, "base64"),
    });
    await ph.locator("body.uploading").waitFor();
    await ph.evaluate(() => scrollTo(0, 0));
    const icon = await phoneList.boundingBox(), hit = await phoneList.evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("button") === el; });
    await phoneList.tap();
    check("phone: from a scrolled question, the icon above it is in reach and goes back to the list", icon.width >= 44 && hit
      && await ph.locator("main").isHidden() && await phoneRow.isVisible() && await ph.getByRole("button", { name: "Close details" }).count() === 0
      && await phoneRow.locator(".mark.staged").isVisible());
    await ph.getByRole("button", { name: /Case Q1/ }).tap();
  } finally { finishUpload(); }
  await ph.waitForFunction(() => !document.body.classList.contains("uploading"));
  check("phone: a pending upload stays with its originating case", await ph.locator("#thread-in").inputValue() === "");
  await phoneRow.tap();
  check("phone: reopening restores the completed attachment to the draft",
    /^Draft discussion\n\[image: attachments\/[a-f0-9]{16}\.png\]\n$/.test(await ph.locator("#thread-in").inputValue()));
  const lastRow = ph.getByRole("button", { name: /Case Q3/ });
  const lastRowHasRoom = () => lastRow.evaluate((row) => {
    const box = row.getBoundingClientRect(), list = row.closest("nav").getBoundingClientRect();
    return row.getAttribute("aria-expanded") === "true" && box.top >= list.top && list.bottom - box.bottom >= 12;
  });
  await phoneList.tap();
  await lastRow.tap();
  check("phone: opening the last case from the list keeps the full row clear of the detail", await lastRowHasRoom());
  await phoneRow.tap();
  await lastRow.tap();
  check("phone: switching to the last case also leaves room below the selected row", await lastRowHasRoom());
  check("phone: no page errors", perr.length === 0, perr.join(" | "));
  await ctx.close();

  // ---- a question id of any length (the server sets no cap) and a figure label with a CR ----
  const longId = "q" + "x".repeat(200), crLabel = "B4 ·\rCR case";
  state.questions.push({ ...question(longId, crLabel), body: "First line\rSecond line [x](https://example.com/a\rb)" });
  writeFileSync(stateFile, JSON.stringify(state, null, 2));
  const lp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const lerr = []; lp.on("pageerror", (e) => lerr.push(String(e)));
  await lp.goto(url);
  await lp.locator(".card").waitFor();
  await lp.frameLocator("#visual-frame").locator("body").evaluate((b, id) => parent.postMessage({ type: "grill-open-question", id }, "*"), longId);
  await lp.waitForFunction((id) => document.querySelector(".item.selected")?.dataset.q === id, longId);
  check("long id: a 201-character question id opens its question", (await lp.locator(".card h2").textContent()) === `Case ${longId.toUpperCase()}`);
  check("CR text: a bare CR in the body still breaks the line, and a link with a CR stays text",
    (await lp.locator(".card .body").innerText()) === "First line\nSecond line [x](https://example.com/a\nb)" && await lp.locator(".card .body a").count() === 0);
  check("long id: grill-staged links the CR label to that id", (await got(lp)).filter((m) => m.type === "grill-staged").pop().figures.some((f) => f.label === crLabel && f.id === longId));
  await lp.locator(".card [data-fig]").click();
  await lp.waitForTimeout(200);
  check("CR label: Look at sends the label exactly, CR included", (await got(lp)).some((m) => m.type === "grill-show" && m.label === crLabel));
  check("long id: no page errors", lerr.length === 0, lerr.join(" | "));
  await lp.close();
} finally {
  if (browser) await browser.close();
  child.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`view switch e2e: ${results.length - failed.length}/${results.length} checks passed${failed.length ? " — FAILED: " + failed.map((r) => r.name).join("; ") : ""}`);
process.exit(failed.length ? 1 : 0);
