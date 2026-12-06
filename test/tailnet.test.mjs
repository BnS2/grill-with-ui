// tailnet.mjs: the shared case table (every copy runs it) plus this copy's unit tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as tailnet from "../tailnet.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const table = JSON.parse(readFileSync(join(here, "tailnet-cases.json"), "utf8"));

test("tailnet-cases.json: every case gets the expected allow or deny class from gate()", () => {
  assert.ok(table.cases.length >= 20);
  for (const c of table.cases) {
    const cfg = { ...table.cfg, ...(c.cfg || {}) };
    for (const k of Object.keys(cfg)) if (cfg[k] === null) delete cfg[k];
    const req = { ...c.req, now: c.req.now ?? (cfg.tokenIssued + (c.age || 0)) };
    const got = tailnet.gate(req, cfg);
    if (c.expect === "allow") assert.equal(got, null, c.name);
    else {
      assert.ok(c.expect in tailnet.REASONS, `${c.name}: unknown class ${c.expect}`);
      assert.equal(got, tailnet.REASONS[c.expect], c.name);
      assert.equal(tailnet.reasonClass(got), c.expect);
    }
  }
});

test("reasons: short, owner-free, and only the token ones count as token failures", () => {
  for (const r of Object.values(tailnet.REASONS)) {
    assert.ok(r.length < 40, r);
    assert.doesNotMatch(r, /@/);
  }
  assert.deepEqual(Object.keys(tailnet.REASONS).filter((k) => tailnet.isTokenReason(tailnet.REASONS[k])), ["missingToken", "invalidToken", "expiredToken"]);
  assert.equal(tailnet.reasonClass("something else"), null);
});

test("gate: a Q-encoded (RFC 2047) non-ASCII login matches its owner", () => {
  assert.equal(tailnet.decodeHeader("=?utf-8?q?j=C3=B6_s?= =?UTF-8?Q?=C3=A9@example.com?="), "jö sé@example.com");
  assert.equal(tailnet.decodeHeader("owner@example.com"), "owner@example.com");
  const cfg = { port: 1, publicHost: "mac.ts.net:1", owner: "jösé@example.com", token: "t", tokenIssued: 0, ttl: 10 };
  assert.equal(tailnet.gate({ host: "mac.ts.net:1", login: "=?utf-8?q?j=C3=B6s=C3=A9@example.com?=", token: "t", proxied: true, now: 1 }, cfg), null);
  assert.equal(tailnet.gate({ host: "mac.ts.net:1", login: "=?utf-8?q?jos=C3=A9@example.com?=", token: "t", proxied: true, now: 1 }, cfg), tailnet.REASONS.owner);
});

test("isProxied: any one of the five proxy headers, never Host, Origin or cookie", () => {
  for (const h of tailnet.PROXY_HEADERS) assert.equal(tailnet.isProxied({ host: "127.0.0.1:1", [h]: "x" }), true, h);
  assert.equal(tailnet.PROXY_HEADERS.length, 5);
  assert.equal(tailnet.isProxied({ host: "mac.ts.net:1", origin: "https://mac.ts.net:1", cookie: "x_1=t" }), false);
});

test("cookies: per-port name, exact read, Max-Age is the token's remaining lifetime", () => {
  const cfg = { tokenIssued: 1_000_000, ttl: 3_600_000 };
  assert.equal(tailnet.cookieName("grill_t", 8123), "grill_t_8123");
  assert.equal(tailnet.readCookie("a=1; grill_t_8123=tok; grill_t_81234=no", "grill_t_8123"), "tok");
  assert.equal(tailnet.readCookie("xgrill_t_8123=tok", "grill_t_8123"), undefined);
  assert.equal(tailnet.readCookie(undefined, "grill_t_8123"), undefined);
  assert.equal(tailnet.tokenCookie("grill_t_8123", "tok", cfg, 1_000_000 + 600_000), "grill_t_8123=tok; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3000");
  assert.match(tailnet.tokenCookie("n", "tok", cfg, 9e12), /Max-Age=0$/);
  assert.equal(tailnet.TOKEN_TTL, 12 * 3600 * 1000);
  assert.equal(tailnet.tokenLeft({ tokenIssued: 0 }, 0), tailnet.TOKEN_TTL, "ttl defaults to TOKEN_TTL");
  assert.match(tailnet.newToken(), /^[0-9a-f]{32}$/);
});

test("hardening: no-referrer and nosniff; the logged-out page says what to do", () => {
  assert.deepEqual(tailnet.SECURITY_HEADERS, { "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" });
  assert.match(tailnet.loggedOutPage(), /This review link has expired or is invalid\. Ask the agent for a fresh link\./);
  assert.match(tailnet.loggedOutPage("<b>"), /&lt;b>/);
  assert.doesNotMatch(tailnet.loggedOutPage("<b>"), /<b>/);
});

// A fake `tailscale` for publish/unpublish/sweep: run(args) against an in-memory serve config.
const DNS = "mac.tail1234.ts.net";
function fakeRun({ serve = {}, status = { BackendState: "Running", Self: { UserID: 1, DNSName: DNS + "." }, User: { 1: { LoginName: "owner@example.com" } } } } = {}) {
  const calls = [];
  const run = (a) => {
    calls.push(a.join(" "));
    if (a[0] === "status") return JSON.stringify(status);
    if (a[1] === "status") return JSON.stringify(serve);
    const port = a.find((x) => x.startsWith("--https=")).slice(8);
    if (a.at(-1) === "off") { delete (serve.TCP || {})[port]; delete (serve.Web || {})[`${DNS}:${port}`]; }
    else { serve.TCP = { ...serve.TCP, [port]: { HTTPS: true } }; serve.Web = { ...serve.Web, [`${DNS}:${port}`]: { Handlers: { "/": { Proxy: a.at(-1) } } } }; }
    return "";
  };
  return { run, calls, serve };
}
const mine = (port) => ({ TCP: { [port]: { HTTPS: true } }, Web: { [`${DNS}:${port}`]: { Handlers: { "/": { Proxy: `http://127.0.0.1:${port}` } } } } });

test("tailnetStatus: owner and MagicDNS name, or a one-line reason", () => {
  assert.deepEqual(tailnet.tailnetStatus({ run: fakeRun().run }), { owner: "owner@example.com", dns: DNS });
  assert.deepEqual(tailnet.tailnetStatus({ run: fakeRun({ status: { BackendState: "Stopped" } }).run }), { reason: "tailscale is Stopped" });
  assert.deepEqual(tailnet.tailnetStatus({ run: () => "nope" }), { reason: "tailscale status gave no JSON" });
  assert.deepEqual(tailnet.tailnetStatus({ run: tailnet.tailscaleRunner(join(tmpdir(), "no-such-tailscale-bin")) }), { reason: "the tailscale CLI was not found" });
});

test("publish: records the mapping 0600 with its pid; unpublish turns it off and forgets it", () => {
  const registry = join(mkdtempSync(join(tmpdir(), "tailnet-")), "ts-mappings.json");
  const f = fakeRun();
  assert.deepEqual(tailnet.publish(8123, { run: f.run, registry, pid: 4242 }), { host: `${DNS}:8123`, owner: "owner@example.com" });
  assert.ok(f.calls.includes("serve --bg --https=8123 http://127.0.0.1:8123"));
  assert.deepEqual(JSON.parse(readFileSync(registry, "utf8")).map(({ port, pid, target }) => ({ port, pid, target })), [{ port: 8123, pid: 4242, target: "http://127.0.0.1:8123" }]);
  if (process.platform !== "win32") assert.equal(statSync(registry).mode & 0o777, 0o600);
  tailnet.unpublish(8123, { run: f.run, registry });
  assert.equal(f.calls.at(-1), "serve --https=8123 off");
  assert.deepEqual(JSON.parse(readFileSync(registry, "utf8")), []);
});

test("publish: a foreign mapping or Funnel on the port is refused and left alone; our own mapping is reused", () => {
  const foreign = fakeRun({ serve: { TCP: { 8123: { HTTPS: true } }, Web: { [`${DNS}:8123`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:9999" } } } } } });
  assert.throws(() => tailnet.publish(8123, { run: foreign.run }), (e) => e instanceof tailnet.TailnetConflict && /already published by tailscale serve \(to http:\/\/127\.0\.0\.1:9999\).*tailscale serve --https=8123 off/.test(e.message));
  const funnel = fakeRun({ serve: { ...mine(8123), AllowFunnel: { [`${DNS}:8123`]: true } } });
  assert.throws(() => tailnet.publish(8123, { run: funnel.run }), (e) => e instanceof tailnet.TailnetConflict && /^Funnel is on for mac\.tail1234\.ts\.net:8123, .*public internet; turn it off with: tailscale funnel --https=8123 off$/.test(e.message));
  for (const f of [foreign, funnel]) assert.ok(!f.calls.some((c) => c.includes("--bg") || c.endsWith("off")), "nothing changed");
  const funnelElsewhere = fakeRun({ serve: { AllowFunnel: { [`${DNS}:443`]: true } } });
  assert.equal(tailnet.publish(8123, { run: funnelElsewhere.run }).host, `${DNS}:8123`, "Funnel on another port does not block this one");
  const reuse = fakeRun({ serve: mine(8123) });
  assert.equal(tailnet.publish(8123, { run: reuse.run }).host, `${DNS}:8123`);
});

test("publish: a mapping it cannot record is taken down again and reported", () => {
  const dir = mkdtempSync(join(tmpdir(), "tailnet-"));
  writeFileSync(join(dir, "file"), "");
  const f = fakeRun();
  const r = tailnet.publish(8123, { run: f.run, registry: join(dir, "file", "ts-mappings.json") });
  assert.match(r.reason, /^could not record the mapping in /);
  assert.equal(f.calls.at(-1), "serve --https=8123 off");
  assert.deepEqual(f.serve.Web, {});
});

test("sweepStale: removes only recorded mappings whose pid is dead and that still point to their own port", () => {
  const registry = join(mkdtempSync(join(tmpdir(), "tailnet-")), "ts-mappings.json");
  const serve = { ...mine(1001), TCP: { 1001: { HTTPS: true }, 1002: { HTTPS: true }, 1003: { HTTPS: true } },
    Web: { ...mine(1001).Web, [`${DNS}:1002`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:5555" } } }, [`${DNS}:1003`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:1003" } } } } };
  const f = fakeRun({ serve });
  writeFileSync(registry, JSON.stringify([
    { port: 1001, pid: 11 }, // dead, still ours: removed
    { port: 1002, pid: 12 }, // dead, now points elsewhere: left alone, record dropped
    { port: 1003, pid: 13 }, // alive: kept
    { port: 1004, pid: 14 }, // dead, mapping already gone: record dropped
  ]));
  const removed = tailnet.sweepStale({ run: f.run, registry, alive: (pid) => pid === 13 });
  assert.deepEqual(removed, [1001]);
  assert.deepEqual(f.calls.filter((c) => c.endsWith("off")), ["serve --https=1001 off"]);
  assert.equal(f.serve.Web[`${DNS}:1002`].Handlers["/"].Proxy, "http://127.0.0.1:5555");
  assert.deepEqual(JSON.parse(readFileSync(registry, "utf8")), [{ port: 1003, pid: 13 }]);
  if (process.platform !== "win32") assert.equal(statSync(registry).mode & 0o777, 0o600);
  assert.deepEqual(tailnet.sweepStale({ run: f.run, registry: join(tmpdir(), "no-such-registry.json") }), [], "no registry, nothing to do");
});
