import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { compare, withCost } from "../site/frontier.mjs";
import { comparisonText } from "../site/plot.mjs";

test("point comparisons explain which measure improves", () => {
  const better = {
    plan: "Pro",
    model: "Opus",
    effort: "low",
    cost: 0.02,
    score: 55,
  };
  assert.equal(comparisonText(better), "");
  assert.match(
    comparisonText({ better, score: 55, cost: 0.03 }),
    /same score for less: 2¢ per task/,
  );
  assert.match(
    comparisonText({ better, score: 50, cost: 0.02 }),
    /scores higher \(55.00\) at the same displayed cost per task/,
  );
  assert.match(
    comparisonText({ better, score: 50, cost: 0.03 }),
    /scores higher \(55.00\) and costs less: 2¢ per task/,
  );
  assert.match(
    comparisonText({ better, score: 55, cost: 0.0200001 }),
    /too small to show/,
  );
});

test("frontier retains tied plans and discards more costly or lower-scoring options", () => {
  const points = [
    [2, 50],
    [1, 40],
    [1, 39],
    [3, 50],
    [2, 50],
    [4, 51],
  ].map(([cost, score]) => ({ cost, score }));
  const { results, frontier } = compare(points);
  assert.deepEqual(frontier, [points[1], points[0], points[5]]);
  assert.equal(results.filter((p) => !p.better).length, 4);
  assert.equal(results.find((p) => p.cost === 3).better, points[0]);
  assert.equal(compare([]).frontier.length, 0);
});

test("geometric midpoint, conservative lower end and unweighted attempt costs", () => {
  const input = {
    fee: 10,
    apiCost: 2,
    usd: [100, 400],
    quota: "measured",
    benchmark: "measured",
  };
  assert.equal(withCost(input).attempts, 100);
  assert.equal(withCost(input).subsidy, 20);
  assert.equal(withCost({ ...input, score: 95 }).cost, 0.1);
  for (const quota of ["assumed", "anecdotal"]) {
    assert.equal(withCost({ ...input, quota }).cost, 0.2);
    assert.equal(withCost({ ...input, quota }).subsidy, 10);
  }
});

test("Google AI Pro Student changes the price without changing task counts", () => {
  const { rows } = JSON.parse(
    readFileSync(new URL("../site/plans.json", import.meta.url)),
  );
  const pro = rows.filter((p) => p.slug === "google-ai-pro").map(withCost);
  const student = rows.filter((p) => p.slug === "google-ai-pro-student").map(withCost);
  assert.ok(pro.length > 0);
  assert.equal(student.length, pro.length);
  for (const [i, p] of student.entries()) {
    const regular = pro[i];
    assert.equal(p.model, regular.model);
    assert.equal(p.effort, regular.effort);
    assert.equal(p.attempts, regular.attempts);
    assert.equal(p.cost, 4.99 / regular.attempts);
    assert.equal(p.subsidy, regular.apiCost / p.cost);
  }
});

test("all snapshot points are usable and the staircase is monotone", () => {
  const { rows } = JSON.parse(
    readFileSync(new URL("../site/plans.json", import.meta.url)),
  );
  const points = rows.map(withCost);
  assert.equal(
    new Set(points.map((p) => JSON.stringify([p.slug, p.model, p.effort])))
      .size,
    points.length,
  );
  for (const p of points) {
    assert.ok(
      p.cost > 0 && Number.isFinite(p.cost) && Number.isFinite(p.attempts),
    );
    assert.ok(p.score >= 0 && p.score <= 100);
    assert.ok(Math.abs(p.attempts * p.cost - p.fee) < 1e-8);
    assert.ok(Math.abs(p.subsidy * p.cost - p.apiCost) < 1e-8);
  }
  const { frontier } = compare(points);
  assert.ok(frontier.length > 0);
  for (let i = 1; i < frontier.length; i++) {
    assert.ok(
      frontier[i].cost > frontier[i - 1].cost &&
        frontier[i].score > frontier[i - 1].score,
    );
  }
  for (const p of points)
    assert.ok(
      frontier.some((f) => f.cost <= p.cost + 1e-10 && f.score >= p.score),
    );
});
