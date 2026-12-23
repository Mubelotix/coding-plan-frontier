import { compare, samePoint, withCost } from "./frontier.mjs";

const $ = (id) => document.getElementById(id);
const plot = $("plot");
const defaults = [
  "claude-pro",
  "chatgpt-plus",
  "google-ai-pro",
  "mistral-vibe-pro",
  "opencode-go",
];
const groups = [
  "Claude",
  "ChatGPT",
  "Google AI",
  "Mistral",
  "OpenCode",
  "Muse",
  "Other",
];
const color = (group) =>
  `var(--${["claude", "chatgpt", "google", "mistral", "opencode", "muse", "muted"][group]})`;
const display = (p) => `${p.plan} · ${p.model} · ${p.effort}`;
const costLabel = (n) =>
  n < 1 ? `${Number((n * 100).toPrecision(3))}¢` : `$${n.toFixed(2)}`;
const hidden = new Set();
let points,
  results = [],
  frontier = [],
  coords = [],
  selected;

function recalculate() {
  const scope = $("scope").value;
  const allowed = points.filter((p) => {
    if ($("strict").checked && p.benchmark !== "measured") return false;
    if (scope === "five") return defaults.includes(p.slug);
    if (scope === "all") return true;
    return !p.special && (scope !== "budget" || p.fee <= 20);
  });
  const active = [...new Set(allowed.map((p) => p.group))].sort();
  if (active.every((g) => hidden.has(g))) hidden.clear();
  $("legend").replaceChildren();
  for (const g of active) {
    const button = document.createElement("button");
    button.textContent =
      scope === "five" ? allowed.find((p) => p.group === g).plan : groups[g];
    button.style.setProperty("--dot", color(g));
    button.setAttribute("aria-pressed", String(!hidden.has(g)));
    button.onclick = () => {
      if (hidden.has(g)) hidden.delete(g);
      else if (active.filter((k) => !hidden.has(k)).length > 1) hidden.add(g);
      recalculate();
      $("legend").children[active.indexOf(g)].focus({ preventScroll: true });
    };
    $("legend").append(button);
  }
  const top = $("range").value === "top";
  ({ results, frontier } = compare(
    allowed.filter((p) => !hidden.has(p.group) && (!top || p.score >= 45)),
  ));
  $("count").textContent =
    `${results.length} setups · ${frontier.length} frontier points`;
  $("picker").replaceChildren(
    ...results.map(
      (p) =>
        new Option(
          `${display(p)} · ${costLabel(p.cost)}${p.better ? "" : " · Frontier"}`,
          p.id,
        ),
    ),
  );
  for (const id of ["prev", "next", "picker"]) $(id).disabled = !results.length;
  selected =
    results.find((p) => p.id === selected?.id) ??
    results.find((p) => !p.better && p.score >= 57) ??
    results[0];
  draw();
}

function inspect(p) {
  if (!p) {
    for (const id of ["fee", "score", "cost", "attempts"])
      $(id).textContent = "—";
    $("fact").textContent =
      "No setups in this range. Switch to Full range or enable more plans.";
    return;
  }
  $("picker").value = p.id;
  $("fee").textContent = `$${Number(p.fee.toFixed(2))}`;
  $("score").textContent = p.score.toFixed(2);
  $("cost").textContent = costLabel(p.cost);
  $("attempts").textContent = Math.round(p.attempts).toLocaleString("en-US");
  const ties = results.filter((q) => q.id !== p.id && samePoint(q, p));
  const alt = p.better;
  const why = alt
    ? `Dominated by ${display(alt)} (${costLabel(alt.cost)}, score ${alt.score.toFixed(2)}).`
    : "On the frontier.";
  const tied = ties.length
    ? ` Tied with ${ties.map((q) => q.plan).join(", ")}.`
    : "";
  const link = document.createElement("a");
  link.href = `https://subvalue.app/plans/${encodeURIComponent(p.slug)}/`;
  link.textContent = "Plan data on Subvalue";
  const narrowLabel = document.createElement("strong");
  narrowLabel.textContent = display(p);
  $("fact").replaceChildren(
    narrowLabel,
    `${why}${tied} Benchmark: ${p.benchmark}. Quota: ${p.quota}. `,
    link,
  );
  const point = coords.find((a) => a.p.id === p.id);
  $("cursor").setAttribute("cx", point.x);
  $("cursor").setAttribute("cy", point.y);
}

// Set text separately so imported names never become HTML or SVG markup.
function svg(tag, attributes, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  plot.append(node);
  return node;
}

function draw() {
  plot.replaceChildren();
  const width = plot.clientWidth,
    height = plot.clientHeight,
    small = width < 550;
  if (!results.length) {
    coords = [];
    svg(
      "text",
      { x: width / 2, y: height / 2, "text-anchor": "middle" },
      "No setups in this range",
    );
    inspect(null);
    return;
  }
  const left = small ? 28 : 38,
    right = width - 18,
    top = 43,
    bottom = height - 54;
  const zoom = $("range").value === "top";
  const minScore = zoom
    ? 45
    : Math.min(...results.map((p) => Math.floor(p.score / 10) * 10));
  const high = Math.ceil(Math.max(...results.map((p) => p.score)) / 5) * 5 + 1;
  const minCost = results[0].cost * 0.84,
    maxCost = results.at(-1).cost * 1.16;
  const x = (n) =>
    left +
    (Math.log(n / minCost) / Math.log(maxCost / minCost)) * (right - left);
  const y = (s) =>
    bottom - ((s - minScore) / (high - minScore)) * (bottom - top);
  coords = results.map((p) => ({ p, x: x(p.cost), y: y(p.score) }));
  svg("text", { x: left, y: 15, class: "label" }, "↑ Coding score");
  svg("text", { x: right, y: 15, "text-anchor": "end" }, "Best: upper left");
  const interval = high - minScore > 35 ? 10 : 5;
  for (let n = minScore; n < high; n += interval) {
    svg("path", { class: "grid", d: `M${left} ${y(n)}H${right}` });
    svg("text", { x: left - 8, y: y(n) + 4, "text-anchor": "end" }, n);
  }
  let prev = -100;
  for (
    let i = Math.floor(Math.log10(minCost));
    i <= Math.ceil(Math.log10(maxCost));
    i++
  ) {
    for (const f of [1, 2, 5]) {
      const n = f * 10 ** i,
        px = x(n);
      if (px < left || px > right || px - prev < (small ? 39 : 45)) continue;
      prev = px;
      svg("path", { class: "grid", d: `M${px} ${top}V${bottom}` });
      svg(
        "text",
        { x: px, y: bottom + 20, "text-anchor": "middle" },
        n < 1 ? `${+(n * 100).toFixed(3)}¢` : `$${n}`,
      );
    }
  }
  svg(
    "text",
    {
      x: (left + right) / 2,
      y: height - 10,
      "text-anchor": "middle",
      class: "label",
    },
    "Cost per benchmark attempt · log scale →",
  );
  const steps = frontier
    .map((p, i) =>
      i ? `H${x(p.cost)}V${y(p.score)}` : `M${x(p.cost)} ${y(p.score)}`,
    )
    .join("");
  svg("path", {
    d: `${steps}H${right}V${bottom}H${x(frontier[0].cost)}Z`,
    fill: "var(--ink)",
    opacity: 0.035,
  });
  svg("path", {
    d: steps,
    fill: "none",
    stroke: "var(--ink)",
    "stroke-width": 1.8,
  });
  svg("path", {
    d: `M${x(frontier.at(-1).cost)} ${y(frontier.at(-1).score)}H${right}`,
    stroke: "var(--ink)",
    "stroke-dasharray": "3 4",
    opacity: 0.45,
  });
  for (const { p, x: cx, y: cy } of [...coords].sort(
    (a, b) => Number(!!b.p.better) - Number(!!a.p.better),
  )) {
    const dot = color(p.group);
    if (!p.better)
      svg("circle", {
        cx,
        cy,
        r: 6.7,
        fill: "var(--paper)",
        stroke: "var(--ink)",
        "stroke-width": 1.4,
      });
    svg("circle", {
      cx,
      cy,
      r: !p.better ? 4.4 : results.length > 150 ? 3.4 : 4.2,
      fill: p.weak ? "var(--paper)" : dot,
      stroke: p.weak ? dot : "var(--paper)",
      "stroke-width": p.weak ? 1.8 : 0.7,
      opacity: !p.better ? 1 : results.length > 150 ? 0.6 : 0.9,
    });
  }
  // Place only labels that fit without covering dots or other labels.
  const boxes = [];
  const labeled = new Set();
  function tag(p, str) {
    if (!p || labeled.has(p.id)) return;
    const px = x(p.cost),
      py = y(p.score);
    const node = svg(
      "text",
      { class: "label" },
      str || `${p.model} · ${p.effort}`,
    );
    const w = node.getComputedTextLength() + 5;
    for (const [dx, dy] of [
      [11, -12],
      [11, 22],
      [-w - 11, -12],
      [-w - 11, 22],
      [11, -28],
      [-w - 11, -28],
      [12, 35],
    ]) {
      const l = px + dx,
        r = l + w,
        t = py + dy - 13,
        b = py + dy + 5;
      if (
        l < left ||
        r > width - 2 ||
        t < 20 ||
        b > bottom ||
        boxes.some((a) => a.l < r && a.r > l && a.t < b && a.b > t) ||
        coords.some(
          (a) => a.x > l - 6 && a.x < r + 6 && a.y > t - 6 && a.y < b + 6,
        )
      )
        continue;
      boxes.push({ l, r, t, b });
      labeled.add(p.id);
      svg("path", {
        stroke: "var(--muted)",
        d: `M${px} ${py}l${dx > 0 ? 9 : -9} ${dy - 4}`,
      });
      node.setAttribute("x", l);
      node.setAttribute("y", py + dy);
      return;
    }
    node.remove();
  }
  tag(frontier[0]);
  tag(frontier.at(-1));
  for (const n of [57, 48, 53, 45, 59]) tag(frontier.find((p) => p.score >= n));
  if (!small && $("scope").value === "five") {
    for (const g of [1, 2, 3])
      tag(
        results
          .filter((p) => p.group === g)
          .sort((a, b) => b.score - a.score)[0],
      );
  }
  svg("circle", {
    id: "cursor",
    r: 10,
    stroke: "var(--ink)",
    fill: "none",
    "stroke-dasharray": "2 2",
    "pointer-events": "none",
  });
  inspect(selected);
}

function near(event) {
  const rect = plot.getBoundingClientRect();
  let best = 14,
    hit;
  for (const a of coords) {
    const d = Math.hypot(
      a.x - event.clientX + rect.left,
      a.y - event.clientY + rect.top,
    );
    if (d < best) {
      best = d;
      hit = a.p;
    }
  }
  return hit;
}

function move(dir) {
  let j = frontier.findIndex((p) => samePoint(p, selected));
  if (j < 0) j = dir > 0 ? -1 : 0;
  const point = frontier[(j + dir + frontier.length) % frontier.length];
  selected = results.find((p) => p.id === point.id);
  inspect(selected);
}

async function start() {
  const response = await fetch("./plans.json", { cache: "no-cache" });
  if (!response.ok) throw Error(`Snapshot HTTP ${response.status}`);
  const snapshot = await response.json();
  points = snapshot.rows.map((row, id) => ({
    ...withCost(row),
    id,
    group: groups.findIndex((g) => row.plan.startsWith(g) || g === "Other"),
  }));
  $("date").textContent = `· ${snapshot.asOf}`;
  $("status").hidden = true;
  $("app").hidden = false;
  recalculate();
  plot.onpointermove = (e) => {
    if (e.pointerType === "mouse") {
      const hit = near(e);
      plot.style.cursor = hit ? "pointer" : "default";
      inspect(hit || selected);
    }
  };
  plot.onpointerleave = () => inspect(selected);
  plot.onclick = (e) => {
    selected = near(e) || selected;
    inspect(selected);
  };
  $("picker").onchange = (e) => {
    selected = results.find((p) => p.id === +e.target.value);
    inspect(selected);
  };
  $("prev").onclick = () => move(-1);
  $("next").onclick = () => move(1);
  $("scope").onchange = () => {
    hidden.clear();
    recalculate();
  };
  $("range").onchange = $("strict").onchange = recalculate;
  new ResizeObserver(draw).observe(plot);
}
start().catch((error) => {
  console.error(error);
  $("app").hidden = true;
  $("status").hidden = false;
  $("status").textContent =
    "The saved chart data could not be loaded. Please reload the page.";
});
