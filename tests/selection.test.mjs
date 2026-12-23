import assert from "node:assert/strict";
import test from "node:test";
import {
  catalog,
  providerFolders,
  tierName,
  preset,
  filterChart,
  filterList,
  blankList,
  blankChart,
  encodeSelection,
  decodeSelection,
  setupKey,
  pointLinks,
} from "../site/selection.mjs";

const points = [
  {
    slug: "claude-pro",
    plan: "Claude Pro",
    fee: 20,
    model: "Opus",
    score: 59,
    cost: 0.1,
    effort: "max",
    benchmark: "measured",
    quota: "derived",
  },
  {
    slug: "claude-pro",
    plan: "Claude Pro",
    fee: 20,
    model: "Sonnet",
    score: 52,
    cost: 0.02,
    effort: "low",
    benchmark: "measured",
    quota: "measured",
  },
  {
    slug: "claude-ultra",
    plan: "Claude Ultra",
    fee: 200,
    model: "Opus",
    score: 59,
    cost: 0.1,
    effort: "max",
    benchmark: "estimated",
    quota: "measured",
  },
  {
    slug: "google-ai-pro",
    plan: "Google AI Pro",
    fee: 19.99,
    model: "Neon",
    score: 58,
    cost: 0.01,
    effort: "high",
    benchmark: "measured",
    quota: "assumed",
  },
  {
    slug: "mistral-student",
    plan: "Student",
    fee: 5,
    model: "Opus",
    special: true,
    score: 57,
    cost: 1,
    effort: "low",
    benchmark: "measured",
    quota: "published",
  },
];
const plans = catalog(points);
test("folders keep each tier once in price order and preserve the catalog", () => {
  const expanded = catalog([
    ...points,
    {
      slug: "claude-pro-yearly",
      plan: "Claude Pro yearly",
      fee: 16.67,
      model: "Opus",
    },
    { slug: "cursor-plus", plan: "Grok Build Plus", fee: 8, model: "Grok" },
  ]);
  const original = [...expanded];
  const folders = providerFolders(expanded);
  assert.deepEqual(
    folders.map(({ name, tiers }) => [name, tiers.map(tierName)]),
    [
      ["Claude", ["Pro yearly", "Pro", "Ultra"]],
      ["Google AI", ["Pro"]],
      ["Mistral", ["Student"]],
      ["Grok", ["Build Plus"]],
    ],
  );
  assert.deepEqual(expanded, original);
  assert.deepEqual(
    providerFolders(filterList(expanded, "mistral", blankList())).map(
      (f) => f.group,
    ),
    ["mistral"],
  );
  assert.deepEqual(providerFolders([]), []);
});
test("presets keep distinct tiers and exclude special plans from individual budgets", () => {
  assert.equal(plans.length, 4);
  assert.deepEqual(preset(plans, "budget"), ["claude-pro", "google-ai-pro"]);
  assert.deepEqual(preset(plans, "solo"), [
    "claude-pro",
    "google-ai-pro",
    "claude-ultra",
  ]);
  assert.equal(preset(plans, "all").length, 4);
});
test("list search combines model, provider alias, fee and billing independently of chart filters", () => {
  const filtered = filterList(plans, "anthropic opus", {
    ...blankList(),
    max: "20",
    groups: ["claude"],
    billing: "individual",
  });
  assert.deepEqual(
    filtered.map((p) => p.slug),
    ["claude-pro"],
  );
  assert.equal(
    filterList(plans, "", { ...blankList(), billing: "special" }).length,
    1,
  );
  assert.equal(
    filterList(plans, "neon", { ...blankList(), min: "20" }).length,
    0,
  );
});
test("chart filters handle multiple efforts, model alternatives and both kinds of evidence", () => {
  const selection = new Set(preset(plans, "all"));
  const filters = {
    ...blankChart(),
    model: "OPUS, neon",
    floor: "58",
    ceiling: "0.1",
    efforts: ["max", "high"],
  };
  assert.deepEqual(filterChart(points, selection, filters), [
    points[0],
    points[2],
    points[3],
  ]);
  assert.deepEqual(
    filterChart(points, selection, {
      ...filters,
      strict: true,
      reliable: true,
    }),
    [points[0]],
  );
  assert.equal(filterChart(points, new Set(), filters).length, 0);
});
test("the default comparison includes every plan and configuration", () => {
  const { selection, filters } = decodeSelection("", plans, []);
  assert.deepEqual(selection, new Set(plans.map((p) => p.slug)));
  assert.deepEqual(filterChart(points, selection, filters), points);
  assert.deepEqual(
    decodeSelection("#plans=retired", plans, []).selection,
    selection,
  );
});
test("links omit all plans in any order and distinguish an empty selection", () => {
  const all = new Set(plans.map((p) => p.slug).reverse());
  const filters = blankChart();
  assert.equal(encodeSelection(all, filters, null, plans), "");
  assert.equal(encodeSelection(new Set(), filters, null, plans), "#plans=");
  assert.equal(
    encodeSelection(new Set(["claude-pro"]), filters, null, plans),
    "#plans=claude-pro",
  );
  filters.budget = "40";
  const hash = encodeSelection(all, filters, null, plans);
  assert.equal(hash, "#budget=40");
  assert.deepEqual(decodeSelection(hash, plans, []), {
    selection: all,
    filters,
    point: null,
  });
});
test("short point references survive reordered rows, repeated accounts and legacy links", () => {
  const links = pointLinks(points),
    reordered = pointLinks([...points].reverse());
  const all = new Set(plans.map((p) => p.slug));
  for (const p of [
    points[0],
    { parts: [points[0]] },
    { parts: [points[2], points[0], points[2]] },
  ]) {
    const filters = {
      ...blankChart(),
      budget: p.parts ? "40" : "",
      twice: !!p.parts,
    };
    const hash = encodeSelection(all, filters, p, plans, links);
    assert.ok(hash.length < 60 && !hash.includes("plans="));
    assert.deepEqual(decodeSelection(hash, plans, [], reordered), {
      selection: all,
      filters,
      point: setupKey(p),
    });
    const old = encodeSelection(all, filters, p);
    assert.equal(decodeSelection(old, plans, [], links).point, setupKey(p));
  }
  assert.equal(links.decode("_unknown.unknown"), null);
  assert.equal(
    pointLinks([points[0], points[0]]).encode(points[0]),
    setupKey(points[0]),
  );
});
test("links preserve comparison, filters and stable selected point, ignoring unavailable tiers", () => {
  const selection = new Set(["claude-pro", "stale"]);
  const filters = {
    ...blankChart(),
    model: "Opus, GPT+",
    floor: "45",
    ceiling: "0.2",
    efforts: ["max"],
    strict: true,
  };
  const hash = encodeSelection(selection, filters, points[0]);
  assert.deepEqual(decodeSelection(hash, plans, ["max"]), {
    selection: new Set(["claude-pro"]),
    filters,
    point: setupKey(points[0]),
  });
  assert.equal(decodeSelection("#plans=", plans, []).selection.size, 0);
});
