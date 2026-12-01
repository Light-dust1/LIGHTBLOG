import assert from "node:assert/strict";
import test from "node:test";
import { drawIndex, stepPage } from "../templates/assets/journal.mjs";

test("empty and single article pools never produce invalid selections", () => {
  assert.equal(drawIndex(0, -1), -1);
  assert.equal(drawIndex(1, 0), 0);
});

test("every other article remains reachable after a draw", () => {
  for (const previous of [0, 1, 2, 3]) {
    const candidates = [0, 0.4, 0.9].map(value => drawIndex(4, previous, () => value));
    assert.deepEqual(candidates, [0, 1, 2, 3].filter(index => index !== previous));
  }
});

test("archive navigation wraps at both ends and handles a single page", () => {
  assert.equal(stepPage(0, -1, 3), 2);
  assert.equal(stepPage(2, 1, 3), 0);
  assert.equal(stepPage(0, 1, 1), 0);
  assert.equal(stepPage(0, 1, 0), -1);
});
