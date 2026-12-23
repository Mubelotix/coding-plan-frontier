export const providers = {
  claude: ["Claude", "claude", "Anthropic"],
  chatgpt: ["ChatGPT", "openai", "OpenAI Codex"],
  google: ["Google AI", "gemini", "Gemini Antigravity"],
  mistral: ["Mistral", "mistral", "Vibe"],
  opencode: ["OpenCode", "opencode", ""],
  muse: ["Muse", "meta", "Meta"],
  copilot: ["Copilot", "githubcopilot", "GitHub"],
  glm: ["GLM", "zai", "Z.ai Zhipu"],
  grok: ["Grok", "grok", "xAI Cursor"],
  devin: ["Devin", "devin", "Cognition"],
  kimi: ["Kimi", "kimi", "Moonshot"],
  other: ["Other", null, ""],
};
export const popular = [
  "claude-pro",
  "chatgpt-plus",
  "google-ai-pro",
  "mistral-vibe-pro",
  "opencode-go",
];
export const groupFor = (slug) =>
  slug.startsWith("cursor-")
    ? "grok"
    : Object.keys(providers).find((key) => slug.startsWith(key + "-")) ||
      "other";
const words = (text) => text.trim().toLowerCase().split(/\s+/);
export function matches(query, source) {
  return words(query).every((w) => source.toLowerCase().includes(w));
}
export function catalog(rows) {
  const plans = new Map();
  for (const p of rows) {
    if (!plans.has(p.slug))
      plans.set(p.slug, {
        slug: p.slug,
        plan: p.plan,
        group: groupFor(p.slug),
        fee: p.fee,
        special: Boolean(p.special),
        models: new Set(),
      });
    plans.get(p.slug).models.add(p.model);
  }
  const rank = (p) =>
    popular.includes(p.slug) ? popular.indexOf(p.slug) : popular.length;
  return [...plans.values()].sort(
    (a, b) =>
      rank(a) - rank(b) || a.fee - b.fee || a.plan.localeCompare(b.plan),
  );
}
export function providerFolders(plans) {
  return Object.keys(providers).flatMap((group) => {
    const tiers = plans.filter((p) => p.group === group);
    if (!tiers.length) return [];
    tiers.sort((a, b) => a.fee - b.fee || a.plan.localeCompare(b.plan));
    return [{ group, name: providers[group][0], tiers }];
  });
}
export function tierName({ plan, group }) {
  const prefix = providers[group][0] + " ";
  return plan.startsWith(prefix) ? plan.slice(prefix.length) : plan;
}
export function preset(plans, key) {
  return plans
    .filter((p) => {
      if (key === "five") return popular.includes(p.slug);
      if (key === "all") return true;
      return !p.special && (key === "solo" || p.fee <= 20);
    })
    .map((p) => p.slug);
}
export const blankList = () => ({
  min: "",
  max: "",
  billing: "any",
  groups: [],
});
export const blankChart = () => ({
  model: "",
  floor: "",
  ceiling: "",
  efforts: [],
  strict: false,
  reliable: false,
  budget: "",
  twice: false,
});
export function filterList(plans, query, filters) {
  const { min, max, billing, groups } = filters;
  return plans.filter(
    (p) =>
      p.fee >= Number(min) &&
      (!max || p.fee <= Number(max)) &&
      (billing === "any" || p.special === (billing === "special")) &&
      (!groups.length || groups.includes(p.group)) &&
      matches(
        query,
        [
          p.plan,
          providers[p.group][0],
          providers[p.group][2],
          ...p.models,
        ].join(" "),
      ),
  );
}
export function filterChart(points, selection, filters) {
  const { model, floor, ceiling, efforts, strict, reliable } = filters;
  const queries = model
    .split(",")
    .map((q) => q.trim())
    .filter(Boolean);
  return points.filter(
    (p) =>
      selection.has(p.slug) &&
      (!queries.length || queries.some((q) => matches(q, p.model))) &&
      (!floor || p.score >= Number(floor)) &&
      (!ceiling || p.cost <= Number(ceiling)) &&
      (!efforts.length || efforts.includes(p.effort)) &&
      (!strict || p.benchmark === "measured") &&
      (!reliable || !["estimated", "assumed", "anecdotal"].includes(p.quota)),
  );
}
const identity = (p) => [p.slug, p.model, p.effort];
export const setupKey = (p) =>
  JSON.stringify(p.parts ? p.parts.map(identity).sort() : identity(p));
// Short, stable references for explicitly selected setups. Row numbers can
// change on every catalog refresh. Fall back to the full identity on a clash.
export function pointLinks(points) {
  const keys = new Map();
  function code(p) {
    let hash = 2166136261;
    for (const c of setupKey(p))
      hash = Math.imul(hash ^ c.codePointAt(0), 16777619);
    return (hash >>> 0).toString(36);
  }
  for (const p of points) {
    const key = code(p);
    keys.set(key, keys.has(key) ? null : p);
  }
  return {
    encode(p) {
      const codes = (p.parts ?? [p]).map(code);
      if (codes.some((k) => !keys.get(k))) return setupKey(p);
      return (p.parts ? "_" : "") + codes.sort().join(".");
    },
    decode(key) {
      if (!key || key.startsWith("[")) return key;
      const combination = key.startsWith("_");
      const parts = (combination ? key.slice(1) : key)
        .split(".")
        .map((k) => keys.get(k));
      if (parts.some((p) => !p) || (!combination && parts.length !== 1))
        return null;
      return setupKey(combination ? { parts } : parts[0]);
    },
  };
}
export function encodeSelection(selection, filters, selected, plans, links) {
  const query = new URLSearchParams();
  if (
    !plans ||
    selection.size !== plans.length ||
    !plans.every((p) => selection.has(p.slug))
  )
    query.set("plans", [...selection].join(","));
  for (const [key, value] of Object.entries(filters)) {
    if (value === true) query.set(key, "1");
    else if (Array.isArray(value) && value.length)
      query.set(key, value.join(","));
    else if (typeof value === "string" && value) query.set(key, value);
  }
  if (selected)
    query.set("point", links ? links.encode(selected) : setupKey(selected));
  return query.size ? "#" + query.toString() : "";
}
export function decodeSelection(hash, plans, efforts, links) {
  const query = new URLSearchParams(hash.slice(1));
  const slugs = (query.get("plans") || "")
    .split(",")
    .filter((slug) => plans.some((p) => p.slug === slug));
  const selection = new Set(
    slugs.length || query.get("plans") === "" ? slugs : preset(plans, "all"),
  );
  const filters = blankChart();
  for (const key of ["floor", "ceiling"]) {
    const n = Number(query.get(key));
    if (
      query.get(key) &&
      Number.isFinite(n) &&
      n >= 0 &&
      (key !== "floor" || n <= 100)
    )
      filters[key] = String(n);
  }
  filters.model = (query.get("model") || "").slice(0, 120);
  filters.efforts = (query.get("efforts") || "")
    .split(",")
    .filter((e) => efforts.includes(e));
  filters.strict = query.get("strict") === "1";
  filters.reliable = query.get("reliable") === "1";
  const budget = query.get("budget");
  if (/^\d{1,8}(\.\d{1,2})?$/.test(budget) && +budget > 0) {
    filters.budget = String(+budget);
    filters.twice = query.get("twice") === "1";
  }
  const point = query.get("point");
  return { selection, filters, point: links ? links.decode(point) : point };
}
