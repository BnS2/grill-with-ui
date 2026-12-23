# Visual brief

You are drawing the **visual** for a grill-with-ui design interview: one HTML file showing
the design as it stands. Use the session folder, kind (prototype or diagram), project root,
and change list from the interview context or the interviewer's brief. Drawing mode is
defined in [Subagent or inline](SKILL.md#subagent-or-inline). This file holds the artifact
rules; follow every one.

## What you read

- `<session>/state.json`: `topic`, `terms` (use these words in labels), `questions`. Each
  question has `status`, `options`, `rec` (the recommendation), `answer` when answered,
  `thread`, and sometimes `explore`. `visual.thread` holds the user's feedback on earlier
  versions, newest last.
- `<session>/visual.html` when it exists (a redraw): edit it. Keep layout, names, and
  everything the change list does not mention stable, so the user can see what moved.
- The project root when the visual should match real UI or code (a prototype of a page that
  exists, a diagram of modules that exist): look first, then draw what is there plus the
  design. The interview context or brief says whether the topic is a change to an existing app and
  where it lands (a route, page, or component).

## Source of truth

The questions are the source of truth; the visual is derived from them.

- **Answered** question: draw the decision, plain.
- **Open, reopened, or deferred** question: draw its recommended option and mark that region
  **assumed · Qn open** (dashed outline, or a small tag in the corner), so the visual reads
  as a map of what is settled and what is not.
- Never draw something the questions contradict, even if feedback asks for it. The
  interviewer handles that by reopening the question; you draw what the change list says.

## The file

`<session>/visual.html`, **one self-contained file**: inline CSS and JS, system fonts, no
network requests, no external assets except the Mermaid option below. These are artifact
requirements; see [Server commands](README.md#server-commands) for the sandbox's security
guarantees. Before you finish, run `grep -n '://' <session>/visual.html`; the only
allowed hit is the Mermaid script tag described below.

Start the file with an HTML comment: the topic, the questions it reflects (id and one
phrase each), which regions are assumed, and for a redraw what this version changed.

**Prototype** (kind = prototype): a working page, not a picture of one. Real layout, real
controls; the clicks, toggles, and states the design has; plausible fake data for the topic.

- **A change to an existing app** (an improvement or a new feature): the prototype shows
  what the user will actually see in the app, in place. Reproduce the real page it lands on,
  with the app's own chrome around it (navigation, header, sidebar, footer, neighbouring
  content), and the app's own look: read its stylesheets, design tokens, and the components
  the page uses; copy the colours, type scale, spacing, radii, borders, and control styles
  rather than approximating them. Existing parts are drawn as they are today; the new or
  changed parts are drawn as designed, so the two can be judged together. A screenshot-like
  fidelity is the goal: someone who uses the app should not be able to tell from the frame
  that it is a prototype. If the app loads a web font, use its nearest system fallback and
  say so in the header comment so the prototype stays usable offline.
- **A new UI** with nothing to match: the fidelity of a good wireframe. Neutral palette,
  clear hierarchy, no decoration the design did not decide.

**Never look like something waiting for an answer.** The user reads the visual next to real
questions, and must not try to answer the picture:

- No mock questionnaire, option cards, or "Send" about the grill itself. If the design under
  discussion is a form or a survey, fill it with sample content clearly unrelated to this grill.
- Sample content is plainly sample: other people's orders, recipes, trips. Never the grill's own
  topic, questions, or options.
- One screen at a time. Several screens get a small switcher, not one long stack.

**Fit a phone.** The visual is often read at 360 px wide: no sideways page scroll at that width;
a wide app page or diagram scrolls inside its own box or scales down.

**Fit pictures to the view.** An image in the visual (an exported board, a screenshot) shows whole
by default, on a computer too: limit its height to the frame as well as its width, for example
`max-height: calc(100vh - 160px); object-fit: contain`, leaving room for its caption and any
sticky header. Full size belongs to the full-screen view, not the page.

**Figures and `grill-show`.** The page opens the visual at the picture a question is about, so
every drawn visual handles its message:

- Give each figure named in the brief (or in a question's `figures`) an element with
  `data-label="<that label, exactly>"`. Keep labels stable across redraws.
- On `message` events whose `data.type` is `"grill-show"`, find the element whose `data-label`
  equals `data.label`; switch to its screen first if it is hidden, scroll it to the top of the
  view, and outline it for about a second. Ignore unknown labels and any other message type.

```js
addEventListener("message", (e) => {
  if (e.source !== parent || e.data?.type !== "grill-show") return;
  const el = [...document.querySelectorAll("[data-label]")].find((x) => x.dataset.label === e.data.label);
  if (!el) return;
  showScreenOf(el); // your own switcher; leave out when there is one screen
  el.scrollIntoView({ block: "start" });
  el.classList.add("shown"); setTimeout(() => el.classList.remove("shown"), 1200);
});
```

**Diagram** (kind = diagram): inline SVG, or HTML boxes with an SVG arrow layer, with a
legend; architecture, data flow, sequence, or state, whichever fits the topic. Label the
edges. Past roughly fifteen nodes hand layout stops working; then you may embed Mermaid from
a CDN inside the file, with a one-line note in the file that it needs network.

## Reply

Do not paste the file back. For a subagent draw, reply with ONE line: what the visual now
shows, or for a redraw what changed, naming question ids ("v3: discussion panel on the right
per Q3, sidebar collapsible per feedback"). The interviewer copies it into the version note.
For an inline draw, use that line as the version note and complete the send under
[Subagent or inline](SKILL.md#subagent-or-inline).
