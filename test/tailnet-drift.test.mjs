import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const threadkeep = process.env.THREADKEEP_DIR ?? "/Volumes/MM_Extend/0_Code/agent-skills/threadkeep";
const scripts = join(threadkeep, "skills", "prompt-basket", "scripts");

function tailnetBody(file) {
  return readFileSync(file, "latin1").replace(/^(?:\/\/[^\r\n]*(?:\r?\n|$))+/, "");
}

test("prompt-basket tailnet copy matches the reference", {
  skip: !statSync(scripts, { throwIfNoEntry: false })?.isDirectory(),
}, () => {
  assert.equal(
    tailnetBody(new URL("../tailnet.mjs", import.meta.url)),
    tailnetBody(join(scripts, "tailnet.mjs")),
    "prompt-basket tailnet.mjs differs from the reference below the header",
  );
  assert.ok(
    readFileSync(new URL("tailnet-cases.json", import.meta.url))
      .equals(readFileSync(join(scripts, "tailnet-cases.json"))),
    "prompt-basket tailnet-cases.json differs from the reference",
  );
});
