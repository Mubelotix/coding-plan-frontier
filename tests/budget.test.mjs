import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { budgetFrontier, combination } from "../site/budget.mjs";
import { withCost } from "../site/frontier.mjs";
import { plotMarkers, hitTest } from "../site/plot.mjs";
import {
  blankChart,
  decodeSelection,
  encodeSelection,
  groupFor,
  setupKey,
} from "../site/selection.mjs";

const option = (group, fee, attempts, score, apiCost = 1) => ({
  group,
  fee,
  attempts,
  score,
  apiCost,
  slug: group + "-pro",
  model: "Model",
  effort: "high",
});

test("only visible budget dots are targets, favoring the most monthly tasks", () => {
  const points = [0, 0.1, 0.2, 0.3, 30, 35, 38, 90, 150, 155].map((x, i) => ({
    x,
    y: i,
    p: { id: i, attempts: i + 1, parts: [] },
  }));
  const markers = plotMarkers(points);
  assert.deepEqual(
    markers.map((m) => m.p.attempts),
    [4, 7, 8, 10],
  );
  assert.equal(hitTest(markers, points[0]), points[3]);
  assert.equal(hitTest(markers, points[8]), points[9]);
  assert.equal(hitTest(markers, { x: 120, y: 0 }), undefined);
  assert.equal(points.length, 10);
});

test("regular chart paints all dots and prioritizes volume only at overlaps", () => {
  const a = { group: "a", attempts: 5 },
    b = { group: "b", attempts: 500, better: a },
    c = { group: "c", attempts: 50 };
  const markers = plotMarkers([
    { x: 1, y: 15, p: b, radius: 3.5 },
    { x: 0, y: 15, p: a, radius: 4.5 },
    { x: 1, y: 65, p: c, radius: 3.5 },
  ]);
  assert.deepEqual(
    markers.map((m) => m.p),
    [a, c, b],
  );
  assert.equal(hitTest(markers, { x: 0, y: 15 }).p, b);
  assert.equal(hitTest(markers, { x: 0, y: 15 }, "a").p, a);
  assert.equal(hitTest(markers, { x: -4, y: 15 }).p, a);
  assert.equal(hitTest(markers, { x: 1, y: 65 }).p, c);
});

test("monthly fees, tasks, weighted score, API cost and subsidy use unrounded inputs", () => {
  const a = option("a", 10, 300, 50, 1),
    b = option("b", 4.99, 100, 60, 3);
  b.weak = true;
  const result = budgetFrontier([a, b], 14.99, false).map(combination);
  assert.equal(result.length, 2);
  const [single, both] = result;
  assert.deepEqual(single.parts, [b]);
  assert.deepEqual(both.parts, [a, b]);
  assert.equal(both.score, 52.5);
  assert.equal(both.attempts, 400);
  assert.equal(both.apiCost, 1.5);
  assert.equal(both.cost, 14.99 / 400);
  assert.equal(both.subsidy, 600 / 14.99);
  assert.equal(both.weak, true);
  assert.equal(budgetFrontier([a, b], 14.98, false).at(-1).tasks, 300);
  assert.deepEqual(budgetFrontier([a, b], 4.98, true), []);
  assert.deepEqual(budgetFrontier([], 100, true), []);
});

test("second account can repeat a setup or mix tiers, but never adds a third", () => {
  const a = option("a", 10, 100, 50),
    b = option("a", 15, 50, 60);
  assert.deepEqual(
    budgetFrontier([a, b], 100, false).map((p) => p.tasks),
    [50, 100],
  );
  assert.deepEqual(
    budgetFrontier([a, b], 100, true).map((p) => p.parts),
    [
      [b, b],
      [a, b],
      [a, a],
    ],
  );
  const yearly = option("a", 200 / 12, 10, 50);
  assert.equal(budgetFrontier([yearly], 33.33, true)[0].tasks, 10);
  assert.equal(budgetFrontier([yearly], 33.34, true)[0].tasks, 20);
});

test("a dominated individual setup may still make the best combination", () => {
  const a = option("a", 10, 100, 60),
    b = option("b", 5, 100, 40),
    c = option("b", 5, 10, 35);
  assert.deepEqual(
    budgetFrontier([a, b, c], 15, false).map((p) => p.tasks),
    [100, 110, 200],
  );
});

// Independent brute-force reference: visit unordered multisets of setups.
function exhaustive(points, budget, twice) {
  const feasible = [],
    counts = new Map();
  function visit(start, fee, tasks, total) {
    if (tasks) feasible.push({ fee, tasks, score: total / tasks });
    for (let i = start; i < points.length; i++) {
      const p = points[i],
        n = counts.get(p.group) || 0;
      if (n >= (twice ? 2 : 1) || fee + p.fee > budget + 1e-9) continue;
      counts.set(p.group, n + 1);
      visit(i, fee + p.fee, tasks + p.attempts, total + p.score * p.attempts);
      counts.set(p.group, n);
    }
  }
  visit(0, 0, 0, 0);
  feasible.sort(
    (a, b) => b.tasks - a.tasks || b.score - a.score || a.fee - b.fee,
  );
  const front = [];
  for (const p of feasible)
    if (!front.length || p.score > front.at(-1).score + 1e-10) front.push(p);
  return front.reverse();
}

test("optimizations match exhaustive search for both account limits and tied points", () => {
  let seed = 561;
  const random = (n) =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  for (let trial = 0; trial < 100; trial++) {
    const points = Array.from({ length: 10 }, (_, i) =>
      option(String(i % 4), 1 + random(7), 1 + random(25), random(8) * 10),
    );
    const budget = 5 + random(22);
    for (const twice of [false, true]) {
      const actual = budgetFrontier(points, budget, twice);
      assert.deepEqual(
        actual.map(({ fee, tasks, score }) => ({ fee, tasks, score })),
        exhaustive(points, budget, twice),
      );
    }
  }
});

test("full snapshot yields affordable frontiers ordered by increasing volume and decreasing score", () => {
  const { rows } = JSON.parse(
    readFileSync(new URL("../site/plans.json", import.meta.url)),
  );
  const points = rows.map((p, id) => ({
    ...withCost(p),
    id,
    group: groupFor(p.slug),
  }));
  for (const twice of [false, true]) {
    const front = budgetFrontier(points, 100, twice);
    assert.ok(front.length > 0);
    for (const [i, p] of front.entries()) {
      assert.ok(p.fee <= 100 + 1e-9);
      assert.ok(p.parts.length > 0);
      assert.ok(
        p.parts.every(
          (q) =>
            p.parts.filter((r) => r.group === q.group).length <=
            (twice ? 2 : 1),
        ),
      );
      if (i)
        assert.ok(front[i - 1].tasks < p.tasks && front[i - 1].score > p.score);
    }
  }
});

test("budget links preserve repeated accounts and validate the limit", () => {
  const a = option("claude", 10, 10, 50),
    b = option("google", 5, 15, 45);
  const filters = {
    ...blankChart(),
    budget: "25.01",
    twice: true,
    strict: true,
  };
  const hash = encodeSelection(new Set([a.slug, b.slug]), filters, {
    parts: [a, b, a],
  });
  const link = decodeSelection(hash, [a, b], []);
  assert.deepEqual(link.filters, filters);
  assert.equal(link.point, setupKey({ parts: [a, a, b] }));
  for (const value of ["", "-1", "0", "1.001", "NaN", "Infinity", "1e10"])
    assert.deepEqual(
      decodeSelection(`#budget=${value}&twice=1`, [a], []).filters,
      blankChart(),
    );
});
