// The desktop text boxes (761px and wider), against a real server: every box is the text, then Add image,
// then its action. A pane with room has the buttons beside the box, level with its top; a narrow one has
// them in one row directly below. A box grows with its text up to a cap, then scrolls, and a restored draft
// opens at its full height. The phone layout has its own suite, mobile-layout.e2e.mjs.
// PLAYWRIGHT_PKG=/path/to/@playwright/test/index.mjs node test/desktop-composer.e2e.mjs
// Optional GRILL_EVIDENCE_DIR saves screenshots.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_PKG || "@playwright/test");
const evidence = process.env.GRILL_EVIDENCE_DIR;
if (evidence) mkdirSync(evidence, { recursive: true });
const server = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
const env = { ...process.env, GRILL_HOME: mkdtempSync(join(tmpdir(), "grill-desktop-")) };
const cli = (args, input) => execFileSync(process.execPath, [server, ...args], { env, encoding: "utf8", input, cwd: env.GRILL_HOME });
const results = [];
const check = (name, ok, extra = "") => { results.push({ name, ok: !!ok }); if (!ok) console.log("FAIL", name, extra); };

// what the user had typed when the box showed three rows of it and scrolled
const LONG = 'looks good my only concern here is the "get a key" we used something on the s1 a button, this is a label, i think its much better if it a short text then have a  link to click (hyperlink of course), on the bottom of the api key, make sure its near in space of the input box..';
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const { session } = JSON.parse(cli(["new", "--topic", "Desktop text boxes", "--intent", "Read what you type."]));
writeFileSync(join(session, "visual.html"), '<!doctype html><title>fixture</title><body><figure data-label="B1 · List">B1 · List</figure></body>');
cli(["patch", "--session", session], JSON.stringify({ agent: { status: "waiting" },
  questions: [{ id: "q1", round: 1, title: "Where does the link go?", body: "Pick a place.", figures: ["B1 · List"], options: [{ k: "A", text: "Below the box." }, { k: "B", text: "Beside it." }], rec: { option: "A", why: "It is near." },
    thread: Array.from({ length: 12 }, (_, i) => ({ who: i % 2 ? "agent" : "user", text: `Message ${i + 1}. ` + "A thread long enough to scroll. ".repeat(3) })) }],
  visual: { kind: "prototype", version: 1, note: "v1", thread: [] } }));
const child = spawn(process.execPath, [server, "serve", "--session", session], { env, stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    let out = ""; const t = setTimeout(() => reject(new Error("Server did not become ready")), 5000);
    child.stdout.on("data", (c) => { out += c; const line = out.split("\n").find((s) => s.includes('"type":"ready"')); if (line) { clearTimeout(t); resolve(JSON.parse(line).url); } });
  });
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
  // where the answer box's buttons go at each width; the panel is narrow until the screen is very wide
  for (const [width, height, answer, panel] of [[1920, 1000, "beside", "beside"], [1440, 900, "beside", "below"], [1280, 800, "beside", "below"], [1000, 800, "below", "below"], [761, 800, "below", "below"]]) {
    const at = `${width}x${height}:`;
    const ctx = await browser.newContext({ viewport: { width, height } });
    const page = await ctx.newPage(); const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
    const shot = async (name) => { if (evidence) await page.screenshot({ path: join(evidence, `${width}-${name}.png`) }); };
    const settle = () => page.waitForTimeout(150);
    const geo = (id) => page.locator("#" + id).evaluate((ta) => {
      const r = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, r: b.right, y: b.top, b: b.bottom, h: b.height }; };
      const c = ta.closest(".composer"), pane = c.parentElement, p = getComputedStyle(pane), box = r(pane);
      return { ta: r(ta), add: r(c.querySelector(".add-image")), acts: [...c.querySelectorAll("button:not(.add-image)")].map(r), thumbs: [...c.querySelectorAll(".thumbs img")].map(r),
        left: box.x + parseFloat(p.paddingLeft), right: box.r - parseFloat(p.paddingRight), scrolls: ta.scrollHeight > ta.clientHeight + 1, vh: innerHeight,
        tab: [...c.querySelectorAll("textarea, button")].map((e) => e.id || e.className) };
    });
    const near = (a, b, d = 1) => Math.abs(a - b) <= d;
    const placed = (g, where) => {
      const row = [g.add, ...g.acts], level = row.every((b) => near(b.y, g.add.y) && near(b.b, g.add.b)), order = row.every((b, i) => !i || b.x >= row[i - 1].r);
      return level && order && near(g.ta.x, g.left) && near(row.at(-1).r, where === "below" && !g.acts.length ? g.add.r : g.right)
        && (where === "beside" ? near(g.add.y, g.ta.y) && g.add.x >= g.ta.r : near(g.ta.r, g.right) && g.add.y >= g.ta.b && g.add.y - g.ta.b <= 12 && near(g.add.x, g.left));
    };
    const box = async (id, where, name) => {
      const ta = page.locator("#" + id);
      await ta.fill(""); await settle();
      const empty = await geo(id);
      check(`${at} ${name}: Add image, then the action, ${where} the box in one row`, placed(empty, where), JSON.stringify(empty));
      check(`${at} ${name}: Tab goes in the order shown`, empty.tab[1] === "add-image", empty.tab.join());
      check(`${at} ${name}: starts at a comfortable height`, empty.ta.h >= 84 && empty.ta.h <= 100, empty.ta.h);
      await ta.fill(LONG); await settle();
      const long = await geo(id);
      check(`${at} ${name}: a long comment is readable without scrolling`, !long.scrolls && placed(long, where), JSON.stringify(long));
      await ta.scrollIntoViewIfNeeded(); await shot(name.replace(/ /g, "-"));
      await ta.fill((LONG + "\n").repeat(12)); await settle();
      const full = await geo(id);
      check(`${at} ${name}: it stops growing at the cap and scrolls`, full.scrolls && full.ta.h > long.ta.h && full.ta.h <= full.vh * .45 + 1 && placed(full, where), JSON.stringify(full));
      await ta.fill(LONG);
    };
    await page.goto(url); await page.locator(".card").waitFor();
    await page.evaluate(() => localStorage.clear()); await page.reload(); await page.locator(".card").waitFor();

    await box("free", answer, "answer box");
    const msgs = page.locator("aside .msgs"), end = () => msgs.evaluate((m) => m.scrollHeight - m.scrollTop - m.clientHeight);
    await page.locator("#thread-in").fill(""); await msgs.evaluate((m) => { m.scrollTop = m.scrollHeight; }); await settle();
    await page.locator("#thread-in").fill(LONG.repeat(3)); await settle();
    check(`${at} the message you are replying to stays in view while the box grows`, (await end()) <= 1, await end());
    await msgs.evaluate((m) => { m.scrollTop = 0; }); await settle(); await page.locator("#thread-in").fill(""); await settle();
    check(`${at} a thread you scrolled back in stays where you left it`, (await msgs.evaluate((m) => m.scrollTop)) === 0);
    await box("thread-in", panel, "discussion");

    // images sit below the box, and the buttons stay where they were
    for (const [id, where] of [["free", answer], ["thread-in", panel]]) {
      const ta = page.locator("#" + id), before = await geo(id);
      await ta.locator("xpath=ancestor::*[contains(@class,'composer')]").locator('input[type="file"]').setInputFiles({ name: "shot.png", mimeType: "image/png", buffer: PNG });
      await page.waitForFunction((i) => /\[image: /.test(document.getElementById(i).value), id); await settle();
      const g = await geo(id), last = Math.max(g.ta.b, g.add.b);
      check(`${at} #${id}: an attached image shows below, and the buttons keep their place`, g.thumbs.length === 1 && g.thumbs[0].y >= last && placed(g, where) && near(g.add.x, before.add.x), JSON.stringify(g));
    }
    await shot("attached-image");
    const was = [await geo("free"), await geo("thread-in")];
    await page.reload(); await page.locator(".card").waitFor(); await settle();
    const now = [await geo("free"), await geo("thread-in")];
    check(`${at} a restored draft opens at its full height`, now.every((g, i) => g.ta.h > 100 && near(g.ta.h, was[i].ta.h)), JSON.stringify(now));

    // the visual view: a picture comment has two actions, and they still share Add image's row
    await page.locator("#visualize").click(); await page.locator("body.visualize").waitFor(); await settle();
    await page.locator('[data-panel="question"]').click(); await settle();
    check(`${at} the picture comment has both actions`, await page.locator("#stage-answer").count() === 1);
    await box("thread-in", "below", "picture comment");
    const fits = () => page.evaluate(() => { const a = document.getElementById("aside"), c = a.querySelector(".compose").getBoundingClientRect(), m = a.querySelector(".msgs"); return { over: a.scrollHeight - a.clientHeight, out: c.bottom - a.getBoundingClientRect().bottom, msgs: m.clientHeight }; });
    await page.locator("#thread-in").fill((LONG + "\n").repeat(12)); await settle();
    const f = await fits();
    check(`${at} the panel still shows its messages under a full box`, f.over <= 1 && f.out <= 1 && f.msgs >= 40, JSON.stringify(f));
    await page.locator("#thread-in").fill("");
    if (width >= 1100) { await page.locator("#free").fill(LONG); await settle(); const g = await geo("free"); check(`${at} the answer box beside the picture has one button row and shows its text`, !g.scrolls && (placed(g, "beside") || placed(g, "below")), JSON.stringify(g)); }
    await page.locator('[data-panel="visual"]').click(); await settle();
    await box("feedback-in", panel, "visual feedback");
    await page.locator("#feedback-in").fill("");

    await page.locator("#finish").click(); await page.locator("#summary[open]").waitFor();
    await box("summary-in", "beside", "summary comment");
    await page.locator("#summary-in").fill(LONG); await page.locator("#finish-no").click(); await page.locator("#finish").click(); await settle();
    check(`${at} summary comment: reopening shows the whole draft`, !(await geo("summary-in")).scrolls && (await page.locator("#summary-in").inputValue()) === LONG);
    check(`${at} no page errors`, errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
} finally {
  if (browser) await browser.close();
  child.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`desktop composer e2e: ${results.length - failed.length}/${results.length} checks passed${failed.length ? " — FAILED: " + failed.map((r) => r.name).join("; ") : ""}`);
process.exit(failed.length ? 1 : 0);
