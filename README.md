# grill-with-ui

A skill for coding agents that moves a "grilling" design interview out of the terminal and
onto a local browser page. The agent asks its questions as cards, each with lettered options
and a highlighted recommendation. You answer them in any order, defer or reopen them, discuss
any single one in its own thread without losing the rest of the session, and press one
button, **Send to Agent**, to ship everything you staged as a single turn. At the end the
agent writes an exhaustive design doc for the topic.

![A grill in progress: the recommended option accepted on one question, a question asked in
another one's discussion thread, both shipped with one Send, the agent's reply and next round
of questions arriving, a pros and cons table from Explore deeper, a prototype of the design
from Visualize, and that prototype redrawn after one note of feedback](docs/demo.gif)

Above: a recommendation accepted on Q3 and a question asked on Q4 go to the agent as one Send,
and its reply opens the next round. Then one click on **Explore deeper** lays out the pros and
cons of Q6's options, **Visualize** draws the design so far as a prototype, and one note in its
feedback thread redraws it as v2 with the change asked for. Recorded against a real session by
[`design/record-demo.mjs`](design/record-demo.mjs).

Under the hood it is small on purpose: one Node script and one HTML file, no dependencies,
no build step. The agent owns `state.json` and changes it only through
`node server.mjs patch`, sending just what changed as a small JSON patch that the script
merges, validates, and writes atomically; a whole-file rewrite would put the entire state
(60 KB by the end of a long grill) into the agent's context on every turn. The page appends
one line per Send to `events.jsonl`; the server that serves the page is also the process
whose output a persistent Monitor delivers to the agent. In wait mode the agent must keep
its foreground listener active; a page server alone cannot wake an ended agent turn.
Submissions made while the agent is not listening remain queued for resume.

## Install

The skill is a plain [Agent Skills](https://agentskills.io) folder (`SKILL.md` plus one
script and one page), so it installs the same way everywhere: put this folder where your
agent looks for skills, under the name `grill-with-ui`. A symlink keeps `git pull` as the
update path; copying the folder works too. Node 20 or newer is the only requirement.

```sh
git clone https://github.com/jasonku09/grill-with-ui ~/Projects/grill-with-ui
ln -s ~/Projects/grill-with-ui ~/.claude/skills/grill-with-ui   # Claude Code (Cursor reads it too)
ln -s ~/Projects/grill-with-ui ~/.agents/skills/grill-with-ui   # Codex, Gemini CLI, Cursor, Copilot
```

Where each agent looks, and how to start a grill once it is there:

| Agent | User-level folder | Project-level folder | Start a grill |
|---|---|---|---|
| Claude Code | `~/.claude/skills/` | `.claude/skills/` | `/grill-with-ui <topic>` |
| Codex (CLI, IDE) | `~/.agents/skills/` | `.agents/skills/` | `$grill-with-ui <topic>` |
| Gemini CLI | `~/.gemini/skills/` or `~/.agents/skills/` | `.gemini/skills/` or `.agents/skills/` | say "grill with ui: <topic>"; accept the activation prompt |
| Cursor | `~/.cursor/skills/` or `~/.agents/skills/` (also `~/.claude/skills/`) | `.cursor/skills/` or `.agents/skills/` | `/grill-with-ui <topic>` in Agent chat |
| GitHub Copilot (CLI, VS Code, JetBrains) | `~/.copilot/skills/` or `~/.agents/skills/` | `.github/skills/`, `.claude/skills/`, or `.agents/skills/` | say "grill with ui: <topic>" |
| Any other agent that reads `SKILL.md` | its skills folder | | say "grill with ui: <topic>" |

Paths are from each product's documentation as of September 2026; `/skills` (Codex,
Gemini CLI) or the agent's skill picker will show whether the install landed. The skill's
description names the phrase "grill with ui", so plain language works on every agent.

What the agent needs at run time:

- **A shell tool and Node 20+.** Claude Code is woken per Send by its persistent Monitor
  tool. Agents without one use **wait mode**: `serve --detach` starts the page server,
  and a foreground `wait` loop receives sends. Follow [Wait mode](SKILL.md#wait-mode-agents-without-a-monitor-tool)
  for startup, harness fallback, and turn-boundary requirements.
- **Optionally a subagent tool**, for Visualize. See [Use](#use) for the drawing modes;
  without a subagent tool, the agent draws inline.

## Use

In any project:

```
/grill-with-ui <topic you want grilled>
```

The agent opens the page in your browser and prints its URL too, in case no browser
could be opened (a headless or remote machine). Answer by clicking an option (the recommended one is
outlined) or writing free text. Click the staged option again to unstage it, the same as **clear**
below the options; an answer you already sent stays. A card marked "Pick one or more" takes any number of
options, and each click toggles one. Start a discussion in the right-hand panel; use **Defer** and **Reopen** on a card when
you want to. Staged actions and typed drafts survive a reload. **Send N to Agent** (⌘↩)
ships staged actions together with text left in any question's discussion or the visual
feedback box, including questions you navigated away from. These notes count toward the
Send total and can enable Send on their own; sending clears their boxes. A free-text answer
is sent only once staged (**Stage answer**, or ⌘↩ in its box): until then it stays in its box,
does not count toward Send, and the footer names the question in a warning. If sending fails, carried notes remain
staged and removable. **Explore deeper** next to a question's title goes to
the agent the moment you click it, and the pros and cons table for that question's options
appears in the discussion panel when the agent is done. The agent answers
threads, writes the tables, records your answers, and adds the next round of questions to
the page.

New questions say how much attention they deserve: an **importance level** (Skim, Check, Decide
carefully, or Your call) with a one-line reason; **Levels** in the header explains them. The
question list puts Decide carefully and Your call first within each round and labels only
those two. Under each option a row of chips rates it on user experience, technical
correctness, risk, and cost (green good, yellow mixed, red poor), so the trade-offs read at
a glance; tap a yellow or red chip, or hover it with a mouse, for the one-line reason; the agent swaps in its own axes at the start only when those clearly do not fit
the topic. Unrated axes and axes that do not apply show no chip. A Your-call question is
taste, so it shows the agent's **My lean** and no chips. Older questions without a level
show no pill; **Levels** is hidden when no question has a level. Rounds without levels
keep their original order; otherwise, unlevelled questions sort with Check, ties use
natural question-id order, and the default open-question selection follows that order.

The icon at the top of the question list hides the question to show the list alone, and brings it
back; clicking the question that is already open does nothing.

A phone shows one thing at a time. The question has the screen, with its discussion below it;
**Questions** in the header, which also says where you are (**Q9 of 9**), opens the list as a screen
of its own, and a tap on a row opens that question, or goes back to the one you were on where you
left it. The agent's note is two lines above the question; tap it for the rest.
The agent's state is in words in the header (**Waiting for you**, **Working · 0:12**). **⋯** opens a
menu over the page: one row for each control with its state, then the agent's state, the intent and
the note in full. Every text box is one full-width box, with **Add image** and its action in a row
joined below the text.

**Visualize** in the header asks the agent for one picture of the design so far: an
interactive HTML prototype when the topic is a UI, an architecture or flow diagram
otherwise. When the topic is a change to an existing app, the prototype is drawn inside the
real page it changes, with the app's own look. It appears in place of the question list,
with its comments on the right. For a UI topic the agent draws a picture a question needs without
being asked; only the questions that need it wait, marked **Picture coming**, and they can be
answered without it if the draw fails.

The two views stay in step. From a question, the switch and **Look at** open that question's
picture; switching back returns to the same question, also when several share the picture. The
panel then reads **Commenting for Q3**, and the box offers the question's own two
buttons: **Stage answer**, or **Add to discussion** (a message in that question's discussion). A comment on a picture shows on every
question that uses it, with where it was typed; one typed under a board, inside the visual, can be
staged as the answer from there too, or with **Stage answer** on the added comment itself. That moves
the comment, so it is sent once. **Undo** on the board makes the answer a comment again, and typed words
that another board comment replaces as the answer are kept, as a comment or back in the answer box.

On a screen at least 1100 px wide the visual view is
**Side by side** by default: the visual on the left, the current question's card and the right
panel on the right, whose buttons switch it between feedback on the whole visual and the
question's comments. **Side by side** in the header is a setting, not a view: it shows pressed while the
setting is on, in either view, and pressing it turns the card beside the visual off or on
without switching views. The right side follows the board you comment on or scroll to and opens
its question, unless you are typing on the right. Narrower screens show the visual alone and hide the button. Once a
visual exists, the header button (on a phone, a button in the sticky footer, in reach at any
scroll position) names the view it switches to, **Visual · v2** or **Questions** (on a phone, the
question it returns to, such as **Question Q9**), and the **V**
key does the same (not while typing in a box, with a modifier held, or while an image or clip is
full screen). Keyboard shortcuts show as keycaps on the control they press; touch screens and
phone-width windows hide them:

| Key | Does |
| --- | --- |
| **V** | switch between the questions and the visual |
| **S** | turn **Side by side** on or off (the setting only; screens 1100 px and wider) |
| **F** / **D** | in the visual view, show the whole visual's feedback / the question's comments in the right panel |
| **T** | open or close **Terms** |
| **L** | open or close **Levels** (once a question has a level) |
| **M** | change the theme (system, light, dark) |
| **⌘↩** | send (in a compose box, the first press stages its draft) |
| **esc**, **← →**, **space** | close, step through, and play or pause in the full-screen view (**↑ ↓** move a zoomed image) |

The one-letter keys do nothing while you type in a box, with a modifier held, on key repeat, or
while an image or clip is full screen. While focus is inside the visual, all seven reach the page
when the visual forwards them as a `grill-key` message (described below).
The questions view comes back where you left it. Full screen, pinch, drag and double-tap (or
double-click, or a trackpad pinch) zoom the picture only and a swipe shows the next one;
**Previous**, **Next** and **Zoom in** / **Reset zoom** do the same without a gesture. Undecided parts are drawn from the
recommendations and marked "assumed"; feedback you add there ships with your next Send and
redraws it; a note that contradicts an answered question reopens that question rather than
silently changing your answer. Answers never delay the next round. When they change a picture an
open question needs, the agent redraws it in the background; any other visual is marked
**Out of date**; click **Regenerate** to include the latest decisions. Each requested redraw
has a version number and a one-line change note. **Use subagent** is checked by default:
the agent briefs a subagent so hundreds of lines of markup stay out of the interview's
context. The draw runs in the background, so Send keeps working and the interview goes
on while it is drawn; the header says
Visualizing… (or the strip says regenerating…) until the new version lands. Once the
grilling is done, untick **Use subagent** beside Visualize: the agent then draws inline in
its own turn, which is faster, at the cost of the markup landing in its context and Send
waiting until the draw is done. The choice is remembered per grill across reloads and
is read when the request is sent, including for staged feedback. It applies to Visualize,
Regenerate, feedback, and Finish reconciliation when a visual exists.
The checkbox hides when the grill is finished. Finish reconciles and copies the final
visual next to the design doc as
`docs/<topic>-visual.html`.

**Finish grill** sits in the header, away from Send, and writes nothing by itself. It opens
**Grill summary**: a short list, written by the agent once every question is settled, of what
will change, plus one comment box for the whole plan. **Confirm and write the doc** sends at once,
including the same pending items as Send; the agent writes the design doc to the path shown in
the header (default `docs/<topic>-design.md` in your project) and stops. With a comment in the box
the button reads **Send comments, ask me more** instead: the comment goes back (with the pending
items), the agent asks more questions, and the next Finish shows the updated summary. **Back** or
esc closes it and keeps the comment. The summary also names questions still open and items not in
it yet; when the agent has written none, it says so.

To pick up an unfinished grill, in the same project:

```
/grill-with-ui resume
```

If the agent crashed or was closed, sends you made in the meantime are replayed on resume,
and the page tab you still have open reconnects on its own. Resume does not open a second
tab; if you closed yours, open the URL the agent prints.

An unfinished, reachable page shows **No agent is listening · sends will queue until it
resumes** with a hollow amber dot when listener information confirms inactivity and the
agent is not marked as working. A send then reads **Sent #N · queued until an agent listens**.
The warning is hidden when listener information is unavailable; its absence alone does not
guarantee that an agent is listening.

## Files

Session state lives outside your repo, so there is nothing to gitignore. Session folders are
owner-only (0700), and `server.json` and `serve.log` 0600:

```
~/.grill-with-ui/
  ui.json        global UI prefs shared by every grill (theme)
  ts-mappings.json  ports `serve --tailscale` published, with the owning pid (0600)
  sessions/<project-key>/<YYYYMMDD-HHMMSS>/
    state.json     written only by the agent, through `patch` (questions, recommendations, threads, status)
    events.jsonl   appended only by the page, one line per Send
    server.json    url, port and pid of the running server
    listener.json  heartbeat written by a running `wait`
    serve.log      server output from `serve --detach`
    visual.html    the prototype or diagram, served at /visual
```

`<project-key>` is the git common root of the project with slashes turned into dashes, so
every worktree of a repo sees the same sessions; outside git it is the working directory.

In this repo: `server.mjs` (the server and CLI), `tailnet.mjs` (the Tailscale phone-page
kit: publishing, the request gate, token cookie; the reference copy other skills copy, checked
by the shared `test/tailnet-cases.json`), `page.html` (the page), `SKILL.md` (the
prompt the agent follows), `test/`, and `design/` + `docs/design.md` (how it was designed).
`design/record-demo.mjs` re-records the GIF above by driving the real page; it needs
Playwright and `ffmpeg`.

## Server commands

```
node server.mjs new      --topic T [--doc P]                  create a session, print its folder
node server.mjs serve    --session DIR [--port N] [--host ADDR | --lan | --tailscale] [--open | --open-command P] [--detach]
                                                          serve the page; print one line per Send
                                                          (--detach: in the background, output in serve.log)
node server.mjs sessions [--all]                               list this project's sessions
node server.mjs pending  --session DIR                         print sends past agent.handled
node server.mjs wait     --session DIR [--after N] [--timeout S]  block until the next send (exit 3 on timeout)
node server.mjs url      --session DIR [--timeout S] [--all]   print the running server's url (--all adds the LAN URL)
node server.mjs patch    --session DIR [--file P]              apply a JSON patch (stdin or P) to state.json
```

Loopback is the default. Pass `--lan` when you answer from a second machine on the
same network: the server listens on the LAN interface and `url` prints the LAN address
next to localhost. Without `--lan` no LAN socket opens and no LAN URL prints, so a grill
never reaches beyond its own machine by accident. LAN mode mints a random per-serve
token and puts it in the LAN URL (`http://<ip>:<port>/?t=<token>`); every request from a
non-loopback address needs it, including `/`, `/state`, `/visual`, `/events`, and `/send`,
while loopback requests work exactly as before. Treat the LAN URL like a password: anyone
with it can read the session and send to the agent, so share it only with the answering
machine. The token is fresh on every serve.

`--tailscale` reaches the grill from your own devices on your tailnet instead. The server
stays on 127.0.0.1; it reads your login and MagicDNS name from `tailscale status --json` and
runs `tailscale serve --bg --https=<port> http://127.0.0.1:<port>`, so `url --all`, the ready
line and `server.json` carry `phoneUrl` (`https://<machine>.ts.net:<port>/?t=<token>`). A request
that came through `tailscale serve` (recognised by the headers it adds, whatever Host it names)
must name that ts.net host, carry your `Tailscale-User-Login`, and present the token (`?t=`, or
the per-port HttpOnly cookie the phone URL sets); writes must carry Origin
`https://<machine>.ts.net:<port>` exactly (a write with no Origin is refused). Tagged and
shared nodes are refused. The token, and with it the cookie, expires 12 hours after the server
started; the phone then gets a short "link has expired" page (API paths answer JSON 403), and
a fresh serve prints a fresh link. Once loaded, the page drops `?t=` from the address bar. Every
response carries `Referrer-Policy: no-referrer` and `X-Content-Type-Options: nosniff`.
Stopping the server (exit, SIGINT, SIGTERM, SIGHUP) runs `tailscale serve --https=<port> off`.
Only SIGKILL leaves the mapping: every serve refuses proxied requests unless it published the
port itself, and the next `serve --tailscale` removes it (it records each published port with
its pid in `~/.grill-with-ui/ts-mappings.json`, and turns off only a dead pid's mapping that
still points to `127.0.0.1:<that port>`). To remove one by hand: `tailscale serve --https=<port> off`.
A port already published to something else, or one with Funnel on (public internet), fails
with a clear error. If Tailscale is missing,
down or logged out, the server serves locally and records `"tailscale": "unavailable — <why>"`.
`--tailscale` does not combine with `--lan` or `--host`.

`--open` opens the live page in a browser once the server is listening. The skill passes it
when it starts a grill, not on resume (your open tab reconnects) and not with `--lan` (you
answer from the other machine). It is best effort: without a usable opener a one-line note
goes to stderr, the server keeps running, and stdout carries the same ready-then-sends
lines as ever. `--open-command P` runs `P` with the URL as its argument instead of the OS
opener.

`--detach` runs the same server in the background with its output in `serve.log`, prints
its ready line (with `lanUrl` under `--lan`) once it listens, and exits. Every other flag
goes to the background server, so `--open` opens the page once, from it. A server already
running for the session is reported with `"already": true` instead of doubled, and opens
nothing.

`patch` merges by the rules in `SKILL.md` ("Patching state.json"). A bad patch exits
non-zero and leaves the file untouched; a good one prints one short summary line, never the
state.

By default `serve` listens on 127.0.0.1. Every route requires a Host header matching
`127.0.0.1:<port>`, `localhost:<port>` or `[::1]:<port>` (case-insensitive), or the host of
a URL the server printed (the LAN URL, or the `--host` address); other values receive 403.
The IPv6 spelling is accepted as a header, but the server does not listen on `::1`. This
prevents a web page that points its hostname at your machine (DNS rebinding) from reading
the session. In LAN mode a request from a non-loopback address that carries a valid token
may use any Host, so the page also works opened as `http://<name>.local:<port>/?t=<token>`;
a loopback request never gets that pass. The port is required: avoid `--port 80`, since
browsers omit that default port from Host and are refused. Local clients such as curl
remain trusted: POSTs without an Origin header are allowed after the Host check.

`/visual` is sent with `Content-Security-Policy: sandbox allow-scripts`: its scripts run
with an opaque origin, even when opened in a separate tab. They cannot read the grill's
session responses or submit an accepted Send. This sandbox does not disable networking;
the [visual brief](visual-brief.md#the-file) defines the artifact's offline requirements.
POST bodies over 1 MB on `/send` and `/theme` are refused with 413.

Any comment box on the page takes images: paste one, drop one, or use the **Add image** icon (on a
phone it opens the photo picker). The page scales large images to 2000 px, uploads them with
`POST /attach` (PNG, JPEG, WebP or GIF, checked by content, at most 8 MB), and inserts
`[image: attachments/<name>]` into the text. The file is kept in the session's `attachments/`
folder, where the agent opens it, and the page shows the marker as a picture.

Every text box grows with what you type, up to a limit, and then scrolls, in browsers that support
CSS `field-sizing: content`; in others it keeps a fixed height and a resize handle. On a desktop **Add image**
and the box's action sit to its right, level with its top; where that would squeeze the text (a
narrow panel, or a picture comment with its two actions) they share one row directly below it.
Attached images show under both.

The visual may post nine messages to the page, and the page accepts them only from its own
visual frame: `{type: "grill-open-question", id}` opens the question with that id (an unknown id is
ignored) on its card, outlined for a moment, beside the visual when side by side and otherwise in
the questions view; `{type: "grill-board", label, by, n}` says which board the user is commenting on (`by` is
`"comment"`) or has scrolled to (`"scroll"`, once the scroll settles), and side by side the page opens that
figure's question on the right, unless the user is typing there (`n` is the number from the last
`grill-show` the visual received, 0 before any, so a scroll from before a jump is not followed); `{type: "grill-key", key}` runs the page's one-letter shortcut for a key pressed inside the
visual, whose keys never reach the page (`v`, `s`, `f`, `d`, `t`, `l` or `m`; any other key, or any
key while an image or clip is full screen, is ignored); `{type: "grill-feedback", text}` stages a visual feedback note,
`{type: "grill-unstage", text}` removes one staged note, `{type: "grill-stage-answer", text}` makes one the
answer to its figure's question, `{type: "grill-unstage-answer", id, text}` turns that answer back into a note, `{type: "grill-attach", id, data}`
uploads a `data:image/…` URL and answers `{type: "grill-attached", id, ref}` (or `error`),
and `{type: "grill-zoom", src, label, kind, at, of, time}`
shows a `data:image/png|jpeg|webp` image full screen, or a `data:video/mp4|webm` clip when `kind` is
`"video"` (with 0.1×, 0.25×, 0.5× and 1× speed buttons; the choice carries to the next clip); optional
`at` and `of` show its place in its group (such as `3 / 8`), and `time` starts a clip
at that many seconds. A clip may also carry `actions`, a list sorted by `t` of
`{t, kind, label, x, y, x2, y2, thumb, estimated}`: `t` is seconds from the clip's start, `kind` is `click`, `drag`, `key`,
`type`, `scroll`, `other` or `change` (a point where the screen changed, shown as "Screen changed" when it has
no label; unknown kinds count as `other`), `label` is up to 200 characters shown as text, `x`, `y` (and a drag's
end `x2`, `y2`) are fractions 0 to 1 of the video picture, and `thumb` is an optional small frame, a
`data:image/jpeg|png|webp;base64,…` URL of at most 60,000 characters (about 160 px wide; anything else is dropped).
`estimated: true` marks an entry whose time was placed by hand on a detected change rather than logged; only
the literal `true` counts. Its row shows `≈` before the time with the tooltip "Estimated: placed by hand on a
detected change", and its tick is drawn hollow and dashed instead of solid.
With actions, the view adds a list of moments beside the clip, one row per entry with its thumbnail, time and
label (cut at three lines, the full text in a tooltip); the current row is highlighted and kept in view, and a
click plays from just before one at the chosen speed. The clip then has one control bar right under the picture, in place
of the browser's own controls: play / pause (also a click on the clip, or Space anywhere in the view, even with Close or a
bar button focused), the time, and a track with a tick per
action that seeks on click or drag (a tick plays from its moment).
The view also draws a ring or drag arrow with its label over the picture around each moment, and has a Heatmap button that shows
every action's place at once and stays on across clips. Up to 500 actions are read; bad entries are dropped. A note is never sent until the user
presses Send, and feedback is refused once the grill is finished. Back the other way, the page posts `{type: "grill-show", label, n}` when a question's **Look at**
button opens the visual, so a visual can scroll to and highlight the figure with that label, and the page
posts `{type: "grill-staged", notes, locked, figures, answers, answerable, desktop}` (`answers`: the staged answers
made on a figure, as `{label, id, text}`; `answerable`: the figure labels whose question can take an answer now) to the
frame when it loads and whenever the staged
notes, the finished state, the way back or the layout changes; `desktop` is false in the phone layout, which a
visual cannot tell from its own width; `figures` lists `{label, id}`, the question to go back
to from each figure label (the current one if it names the figure, else the one it was opened from, else the
first), so a visual can offer it. The page also sends `grill-show` when the switch opens a question's
picture and after a reload. While an image is full screen, the left and right arrow keys, the Previous and Next buttons and a swipe
post `{type: "grill-zoom-step", dir}` (`-1` or `1`), and a visual that knows its images answers
with `grill-zoom` for the previous or next one in the same group, or nothing at either end. A visual made of exported design boards uses these for a
comment box under each board with Undo, and a full-screen view on tap.

`GRILL_HOME` overrides `~/.grill-with-ui`.

## Tests

```sh
node --test test/server.test.mjs
PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/page.e2e.mjs
PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/manual-visual.e2e.mjs
PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/subagent-toggle.e2e.mjs
PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/listener.e2e.mjs
PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/view-switch.e2e.mjs
PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/mobile-layout.e2e.mjs
PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/desktop-composer.e2e.mjs
PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/board-follow.e2e.mjs
```

The page check needs Playwright with Chromium; point `PLAYWRIGHT_PKG` at an existing install
or run it with `@playwright/test` installed next to the repo. It starts a real server on a
throwaway session and drives the page end to end (staging, reload, send, working state,
server restart, finished state).
The view-switch check covers the header and phone footer switch, the V key, Side by side as a
setting apart from the view (S), the one-letter shortcuts S, F, D, T, L and M with their
keycaps, keys forwarded from the visual as `grill-key`, a visual's way back to a question, S, D,
T and M acting only when their control is on screen, and the questions view keeping its scroll position.
The mobile-layout check runs at 390x844, 360x780 and 1280 wide and covers the page keeping its
place, the visual and tall images fitting the screen, the two views staying in step, comments on a
picture, rating reasons, unstaging an option by tapping it again, the list icon, Picture coming, full-screen gestures and buttons, and the
Finish summary. It is Chromium's phone emulation, not iPhone Safari.
The desktop-composer check covers the layout and growth of every desktop text box. The board-follow
check covers the question side following the board, typing never moving to another question, and
staging an added board comment as the answer.
The manual-visual check covers explicit regeneration and sandbox isolation both in the
iframe and in a separate tab. The focused toggle check covers both drawing modes, the
choice at Send time, and per-grill persistence. The listener check starts a `serve --detach`
server and a real `wait`, and covers the page's "No agent is listening" status appearing,
clearing, and returning. Set `GRILL_EVIDENCE_DIR` to save screenshots and send evidence
from these browser checks.
