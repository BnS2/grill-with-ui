// Reference copy of the tailnet page kit. Copies: grill-with-ui/tailnet.mjs (this file, the
// reference; manual-acceptance reaches it through grill-with-ui); prompt-basket/scripts/tailnet.mjs
// (Threadkeep); planned: any later skill that serves a localhost page to the owner's phone.
// Change here first, then copy; test/tailnet-cases.json must pass in every copy.
//
// Node built-ins only, no project imports. A page server stays on 127.0.0.1 and
// `tailscale serve` publishes the port as https://<machine>.ts.net:<port> for the owner's own
// devices. This file holds everything that decides who gets in:
//
//   tailscaleRunner(bin?)            -> run(args): string    the CLI, 8 s timeout (tests pass a stub bin)
//   tailnetStatus({ run })           -> { owner, dns } | { reason }
//   publish(port, { run, registry?, pid? }) -> { host, owner } | { reason }; throws TailnetConflict
//   unpublish(port, { run, registry? })      best effort, never throws
//   sweepStale({ run, registry, alive? })    -> ports whose dead owner left a mapping (removed)
//   isProxied(headers)               -> true when the request came through `tailscale serve`
//   gate(req, cfg)                   -> null (allow) | one of REASONS (deny)
//   reasonClass(reason), isTokenReason(reason), tokenLeft(cfg, now), decodeHeader(value)
//   newToken(), cookieName(prefix, port), readCookie(header, name), tokenCookie(name, token, cfg, now)
//   SECURITY_HEADERS, loggedOutPage(message?)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

// A token lives this long after it is issued (for a per-serve token: after the server starts).
// cfg.ttl overrides it per copy or per test.
export const TOKEN_TTL = 12 * 3600 * 1000;

// Every deny reason, keyed by class. Short, and never the owner's name.
export const REASONS = {
  notPublished: "proxied requests are not served",
  host: "unrecognized Host",
  owner: "not the owner's Tailscale login",
  missingToken: "missing token",
  invalidToken: "invalid token",
  expiredToken: "expired token",
  origin: "cross-origin request",
};
export const reasonClass = (reason) => Object.keys(REASONS).find((k) => REASONS[k] === reason) || null;
export const isTokenReason = (reason) => /token$/.test(String(reason || ""));

// Headers `tailscale serve` adds to every request it forwards. It overwrites client-sent
// Tailscale-User-*, but passes the client's Host through unchanged, so a tailnet peer can send
// Host: 127.0.0.1:<port>. A proxied request is recognised by these headers, never by Host or socket.
export const PROXY_HEADERS = ["tailscale-headers-info", "tailscale-user-login", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto"];
export const isProxied = (headers) => PROXY_HEADERS.some((h) => (headers || {})[h] !== undefined);

// ms the token has left; a cfg without an issue time counts as expired.
export const tokenLeft = (cfg, now = Date.now()) => (Number(cfg.tokenIssued) || 0) + (cfg.ttl ?? TOKEN_TTL) - now;

// Every request passes through here.
//   req: { host, login, token, origin, method, proxied, now }  (login = Tailscale-User-Login;
//        token = ?t= or the cookie; proxied = isProxied(headers))
//   cfg: { port, publicHost, owner, token, tokenIssued, ttl?, localHosts? }  (publicHost =
//        "<machine>.ts.net:<port>" once published, else absent; localHosts defaults to
//        127.0.0.1, localhost and [::1] on cfg.port)
// Local: a loopback Host and no proxy headers; no token, and a write's Origin, when present, must
// be http://<a local host>. Remote: Host is publicHost (proxied or not); it needs the owner's
// login and a live token, and a write needs Origin exactly https://<publicHost>. A proxied
// request is never local, and with no publicHost nothing proxied is served, so a stale mapping
// opens nothing. Tagged and shared nodes carry no login or another one.
export function gate({ host, login, token, origin, method = "GET", proxied = false, now = Date.now() } = {}, cfg) {
  const h = String(host || "").toLowerCase();
  const pub = cfg.publicHost ? String(cfg.publicHost).toLowerCase() : "";
  if (proxied && !pub) return REASONS.notPublished;
  const locals = (cfg.localHosts || ["127.0.0.1", "localhost", "[::1]"].map((x) => `${x}:${cfg.port}`)).map((x) => String(x).toLowerCase());
  const local = !proxied && locals.includes(h);
  const remote = !!pub && h === pub;
  if (!local && !remote) return REASONS.host;
  if (remote) {
    if (!cfg.owner || decodeHeader(login).toLowerCase() !== String(cfg.owner).toLowerCase()) return REASONS.owner;
    if (!token) return REASONS.missingToken;
    if (!cfg.token || !safeEqual(token, cfg.token)) return REASONS.invalidToken;
    if (tokenLeft(cfg, now) <= 0) return REASONS.expiredToken;
  }
  if (method !== "GET") {
    if (remote) { if (origin !== `https://${pub}`) return REASONS.origin; }
    else if (origin !== undefined && !locals.some((x) => origin === `http://${x}`)) return REASONS.origin;
  }
  return null;
}
// `tailscale serve` Q-encodes (RFC 2047) a non-ASCII login: =?utf-8?q?j=C3=B6@x?=, maybe split
// into several encoded words. Anything else passes through unchanged.
export const decodeHeader = (v) => String(v || "").replace(/\?=\s+=\?/g, "?==?").replace(/=\?utf-8\?q\?([^?]*)\?=/gi,
  (_, q) => Buffer.from(q.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8"));
function safeEqual(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// ---- token and cookie ----
export const newToken = () => crypto.randomBytes(16).toString("hex");
// One cookie name per port: cookies ignore ports, and two pages on one ts.net host must not clobber.
export const cookieName = (prefix, port) => `${prefix}_${port}`;
export function readCookie(header, name) {
  for (const part of String(header || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}
// Max-Age is what the token has left, so the cookie dies with it.
export const tokenCookie = (name, token, cfg, now = Date.now()) =>
  `${name}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${Math.max(0, Math.floor(tokenLeft(cfg, now) / 1000))}`;

// On every response: no URL (and so no ?t=) leaks in a Referer, and no content is sniffed.
export const SECURITY_HEADERS = { "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };
export const loggedOutPage = (message = "This review link has expired or is invalid. Ask the agent for a fresh link.") =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Link expired</title>` +
  `<style>body{font:17px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box;color:#222;background:#fafafa}` +
  `@media (prefers-color-scheme:dark){body{color:#eee;background:#161616}}p{max-width:28em;text-align:center}</style></head>` +
  `<body><p>${String(message).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p></body></html>\n`;

// ---- the tailscale CLI ----
export function tailscaleRunner(bin = "tailscale") {
  return (args) => execFileSync(bin, args, { encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "pipe"] });
}
const oneLine = (s) => String(s).replace(/\s+/g, " ").trim();
const why = (e) => (e.code === "ENOENT" ? "the tailscale CLI was not found"
  : e.code === "ETIMEDOUT" || e.signal ? "the tailscale CLI did not answer within 8s"
  : oneLine(String(e.stderr || "").split("\n").find((l) => l.trim()) || e.message));
export class TailnetConflict extends Error {}

// { owner, dns } from `tailscale status --json`, or { reason } when Tailscale is missing, down or
// logged out (the caller then serves locally only).
export function tailnetStatus({ run = tailscaleRunner() } = {}) {
  let st;
  try { st = JSON.parse(run(["status", "--json"])); } catch (e) { return { reason: e instanceof SyntaxError ? "tailscale status gave no JSON" : why(e) }; }
  if (st.BackendState !== "Running") return { reason: `tailscale is ${st.BackendState || "not running"}` };
  const owner = st.User?.[st.Self?.UserID]?.LoginName;
  const dns = String(st.Self?.DNSName || "").replace(/\.$/, "").toLowerCase();
  if (!owner) return { reason: "no Tailscale login on this machine" };
  if (!dns) return { reason: "this machine has no MagicDNS name" };
  return { owner, dns };
}
function serveStatus(run) {
  try { return { cfg: JSON.parse(run(["serve", "status", "--json"]).trim() || "{}") || {} }; } catch (e) { return { reason: `tailscale serve status failed: ${e instanceof SyntaxError ? "no JSON" : why(e)}` }; }
}
const targetOf = (port) => `http://127.0.0.1:${port}`;
const handlersOn = (cfg, port) => Object.entries(cfg.Web || {}).filter(([k]) => k.endsWith(`:${port}`)).map(([, v]) => v?.Handlers || {});
const pointsHere = (cfg, port) => { const hs = handlersOn(cfg, port); return hs.length === 1 && JSON.stringify(hs[0]) === JSON.stringify({ "/": { Proxy: targetOf(port) } }); };
const funnelOn = (cfg, port) => Object.entries(cfg.AllowFunnel || {}).some(([k, v]) => v && k.endsWith(`:${port}`));

// Publishes http://127.0.0.1:<port> as https://<dns>:<port>. Throws TailnetConflict when the port
// is published to something else (not ours to replace) or Funnel is on for it (that would put the
// page on the public internet). With a registry file, records { port, pid } so a later
// sweepStale can remove the mapping if this process dies without unpublishing (SIGKILL).
export function publish(port, { run = tailscaleRunner(), registry, pid = process.pid } = {}) {
  const st = tailnetStatus({ run });
  if (st.reason) return st;
  const s = serveStatus(run);
  if (s.reason) return s;
  const host = `${st.dns}:${port}`;
  if (funnelOn(s.cfg, port)) throw new TailnetConflict(`Funnel is on for ${host}, which would put the page on the public internet; turn it off with: tailscale funnel --https=${port} off`);
  if ((s.cfg.TCP?.[port] || handlersOn(s.cfg, port).length) && !pointsHere(s.cfg, port)) {
    const to = handlersOn(s.cfg, port).flatMap((h) => Object.values(h).map((x) => x?.Proxy || x?.Path || x?.Text || "?")).join(", ") || "a TCP forwarder";
    throw new TailnetConflict(`port ${port} is already published by tailscale serve (to ${to}); pass another --port, or remove that mapping with: tailscale serve --https=${port} off`);
  }
  try { run(["serve", "--bg", `--https=${port}`, targetOf(port)]); } catch (e) { return { reason: `tailscale serve failed: ${why(e)}` }; }
  // without its record a SIGKILL would leave the mapping for good, so an unrecorded mapping is taken down
  if (registry) try { updateRegistry(registry, (list) => [...list.filter((m) => m.port !== port), { port, pid, target: targetOf(port), at: new Date().toISOString() }]); }
  catch (e) { try { run(["serve", `--https=${port}`, "off"]); } catch { /* best effort */ } return { reason: `could not record the mapping in ${registry}: ${e.message}` }; }
  return { host, owner: st.owner };
}
export function unpublish(port, { run = tailscaleRunner(), registry } = {}) {
  try { run(["serve", `--https=${port}`, "off"]); } catch { /* best effort on the way out */ }
  if (registry) try { updateRegistry(registry, (list) => list.filter((m) => m.port !== port)); } catch { /* best effort */ }
}
// Removes the mappings this registry recorded whose pid is dead, but only while the mapping still
// proxies to 127.0.0.1:<that port> (anything else there is someone else's now). Dead records are
// dropped either way. Returns the ports it turned off.
export function sweepStale({ run = tailscaleRunner(), registry, alive = isAlive } = {}) {
  let list;
  try { list = JSON.parse(fs.readFileSync(registry, "utf8")); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const dead = list.filter((m) => !alive(m.pid));
  if (!dead.length) return [];
  const s = serveStatus(run);
  if (s.reason) return [];
  const removed = [];
  for (const m of dead) {
    if (!pointsHere(s.cfg, m.port)) continue;
    try { run(["serve", `--https=${m.port}`, "off"]); removed.push(m.port); } catch { /* leave it for next time */ }
  }
  const gone = new Set(dead.filter((m) => removed.includes(m.port) || !pointsHere(s.cfg, m.port)).map((m) => m.pid + ":" + m.port));
  updateRegistry(registry, (cur) => cur.filter((m) => !gone.has(m.pid + ":" + m.port)));
  return removed;
}
function isAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; }
}
// Owner-only (0600), written atomically.
function updateRegistry(file, fn) {
  let list = [];
  try { list = JSON.parse(fs.readFileSync(file, "utf8")); if (!Array.isArray(list)) list = []; } catch { /* none yet */ }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(fn(list), null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(tmp, file);
  fs.chmodSync(file, 0o600);
}
