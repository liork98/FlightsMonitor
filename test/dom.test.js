import assert from "node:assert/strict";
import { test } from "node:test";
import { el } from "../public/dom.js";

test("a switched-off option renders nothing, not a 0", () => {
  const appended = [];
  globalThis.document = { createElement: () => ({ append: (...children) => appended.push(...children) }) };
  try {
    el("ul", {}, 0 && "Checked bag", false, null, undefined, "Carry-on");
  } finally {
    delete globalThis.document;
  }
  assert.deepEqual(appended, ["Carry-on"]);
});
