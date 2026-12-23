import { compare, samePoint, withCost } from "./frontier.mjs";
import { combination } from "./budget.mjs";
import {
  createPlot,
  display,
  costLabel,
  color,
  comparisonText,
  fee,
  taskLabel,
  accountsLabel,
} from "./plot.mjs";
import {
  providers,
  groupFor,
  catalog,
  providerFolders,
  tierName,
  preset,
  matches,
  blankList,
  blankChart,
  filterList,
  filterChart,
  encodeSelection,
  decodeSelection,
  setupKey,
  pointLinks,
} from "./selection.mjs";

const $ = (id) => document.getElementById(id);
function el(tag, cls = "", text = "") {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function icon(id) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", `./assets/icons.svg#${id}`);
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}
for (const node of document.querySelectorAll("[data-icon]"))
  node.replaceWith(icon(node.dataset.icon));
function logo(p) {
  const file = providers[p.group][1];
  if (!file) return el("span", "logo fallback", p.plan[0]);
  const mono = [
    "openai",
    "opencode",
    "githubcopilot",
    "grok",
    "zai",
    "kimi",
  ].includes(file);
  const img = el("img", mono ? "logo mono" : "logo");
  img.alt = "";
  img.src = `./assets/${file}.svg`;
  return img;
}
const modal = $("modal");
const chart = createPlot($("plot"), $("tip"), choose);
let plans, points, efforts, selection, filters, selected, highlight, links;
let worker;
let list = blankList(),
  selectedOnly = false,
  shown = [],
  results = [],
  frontier = [];

function openDialog(id, title) {
  for (const item of [
    "method",
    "sharing",
    "chartFilters",
    "budgetForm",
    "planFilters",
    "browse",
  ])
    $(item).hidden = item !== id;
  $("dialogTitle").textContent = title;
  modal.showModal();
  modal.scrollTop = 0;
}
$("close").onclick = () => modal.close();
modal.onclick = (e) => {
  const rect = modal.getBoundingClientRect();
  if (
    e.target === modal &&
    (e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom)
  )
    modal.close();
};
$("guide").onclick = () => openDialog("method", "How the chart works");
function checkboxes(id, values, names) {
  $(id).replaceChildren(
    ...values.map((v) => {
      const label = el("label"),
        input = el("input");
      input.type = "checkbox";
      input.value = v;
      label.append(input, names(v));
      return label;
    }),
  );
}
function checks(id, values) {
  const inputs = [...$(id).querySelectorAll("input")];
  if (values)
    for (const input of inputs) input.checked = values.includes(input.value);
  return inputs.filter((i) => i.checked).map((i) => i.value);
}

// Searching temporarily reveals matches without disturbing the normal folder layout.
const openFolders = new Set(),
  closedMatches = new Set();
function planButton(p) {
  const btn = el("button", "plan"),
    tick = el("span", "tick");
  tick.append(icon("check"));
  btn.dataset.key = p.slug;
  btn.setAttribute("aria-pressed", String(selection.has(p.slug)));
  btn.setAttribute("aria-label", `${p.plan}, ${fee(p.fee)} per month`);
  btn.append(
    tick,
    el("span", "grow", tierName(p)),
    el("span", "price", fee(p.fee)),
  );
  btn.onclick = () => {
    if (selection.has(p.slug)) selection.delete(p.slug);
    else selection.add(p.slug);
    update();
  };
  return btn;
}
function planFolder({ group, name, tiers }, filtering) {
  const folder = el("div", "folder"),
    header = el("button", "provider"),
    body = el("div", "tiers"),
    checked = tiers.filter((p) => selection.has(p.slug));
  body.id = `tiers-${group}`;
  body.hidden = filtering ? closedMatches.has(group) : !openFolders.has(group);
  body.append(...tiers.map(planButton));
  header.dataset.key = `folder-${group}`;
  header.setAttribute("aria-controls", body.id);
  header.setAttribute("aria-expanded", String(!body.hidden));
  const summary =
    checked.length === 1
      ? tierName(checked[0])
      : checked.length
        ? `${checked.length} selected`
        : `${tiers.length} ${tiers.length === 1 ? "plan" : "plans"}`;
  header.title = checked.map((p) => p.plan).join(", ") || name;
  header.setAttribute(
    "aria-label",
    `${name}, ${checked.length} of ${tiers.length} selected`,
  );
  header.append(
    logo(tiers[0]),
    el("span", "grow", name),
    el("span", checked.length ? "summary selected" : "summary", summary),
    icon("chevron-right"),
  );
  header.onclick = () => {
    body.hidden = !body.hidden;
    header.setAttribute("aria-expanded", String(!body.hidden));
    const state = filtering ? closedMatches : openFolders;
    if (state.has(group)) state.delete(group);
    else state.add(group);
    if (!body.hidden) {
      const list = $("plans");
      const bounds = folder.getBoundingClientRect();
      const viewport = list.getBoundingClientRect();
      const overflow = bounds.bottom - viewport.bottom;
      if (overflow > 0)
        list.scrollTop += Math.min(
          overflow + 6,
          Math.max(0, bounds.top - viewport.top),
        );
    }
  };
  folder.append(header, body);
  return folder;
}
function renderList() {
  const container = $("plans");
  const focused = document.activeElement,
    focusKey = focused?.dataset.key;
  const rows = filterList(plans, $("search").value, list);
  shown = selectedOnly ? rows.filter((p) => selection.has(p.slug)) : rows;
  $("chosen").textContent = `${selection.size} selected`;
  $("chosen").setAttribute("aria-pressed", String(selectedOnly));
  $("chosen").title = selectedOnly
    ? "Show all plans"
    : "Show selected plans only";
  $("mobileCount").textContent = `Compare plans · ${selection.size} selected`;
  const filtered = !!(
    list.min ||
    list.max ||
    list.groups.length ||
    list.billing !== "any"
  );
  const filtering = filtered || selectedOnly || !!$("search").value.trim();
  $("matches").textContent = filtering
    ? `${shown.length} of ${plans.length} plans`
    : `${plans.length} plans`;
  $("matching").hidden = !shown.length || shown.length === plans.length;
  $("replace").textContent =
    `Compare ${shown.length} ${shown.length === 1 ? "match" : "matches"}`;
  $("filterPlans").classList.toggle("active", filtered);
  $("selectAll").disabled = shown.every((p) => selection.has(p.slug));
  $("clear").disabled = !shown.some((p) => selection.has(p.slug));
  $("clear").title = "Deselect listed plans";
  $("selectAll").title = "Select listed plans";
  $("scope").value =
    ["all", "five", "budget", "solo"].find((key) => {
      const slugs = preset(plans, key);
      return (
        slugs.length === selection.size && slugs.every((s) => selection.has(s))
      );
    }) || "custom";
  const scroll = container.scrollTop;
  container.replaceChildren(
    ...providerFolders(shown).map((folder) => planFolder(folder, filtering)),
  );
  if (!shown.length) {
    const reset = el("button", "link", "Show all plans");
    reset.onclick = () => {
      resetList();
      renderList();
    };
    const empty = el("div", "message", "No matching plans.");
    empty.append(reset);
    container.append(empty);
  }
  container.scrollTop = scroll;
  if (focusKey)
    (
      container.querySelector(`[data-key="${CSS.escape(focusKey)}"]`) ||
      $("chosen")
    ).focus({ preventScroll: true });
}
function showMatches() {
  closedMatches.clear();
  $("plans").scrollTop = 0;
  renderList();
}
function resetList() {
  list = blankList();
  selectedOnly = false;
  $("search").value = "";
  $("plans").scrollTop = 0;
}
$("chosen").onclick = () => {
  selectedOnly = !selectedOnly;
  showMatches();
};
$("scope").onchange = (e) => {
  selection = new Set(preset(plans, e.target.value));
  resetList();
  update();
};
$("reset").onclick = () => {
  openFolders.clear();
  resetList();
  filters = blankChart();
  selection = new Set(preset(plans, "all"));
  highlight = null;
  selected = null;
  update();
};
$("search").oninput = showMatches;
$("selectAll").onclick = () => {
  shown.forEach((p) => selection.add(p.slug));
  update();
};
$("replace").onclick = () => {
  selection = new Set(shown.map((p) => p.slug));
  update();
};
$("allPlans").onclick = () => {
  resetList();
  renderList();
};
$("clear").onclick = () => {
  shown.forEach((p) => selection.delete(p.slug));
  update();
};
$("filterPlans").onclick = () => {
  $("priceLow").value = list.min;
  $("priceHigh").value = list.max;
  $("billing").value = list.billing;
  checks("providers", list.groups);
  $("priceHigh").setCustomValidity("");
  openDialog("planFilters", "Filter plan list");
};
for (const id of ["priceLow", "priceHigh"])
  $(id).oninput = () => $("priceHigh").setCustomValidity("");
$("planFilters").onreset = () => $("priceHigh").setCustomValidity("");
$("planFilters").onsubmit = (e) => {
  e.preventDefault();
  const min = $("priceLow").value,
    max = $("priceHigh").value;
  if (max && +min > +max) {
    $("priceHigh").setCustomValidity("Maximum must be at least the minimum.");
    $("priceHigh").reportValidity();
    return;
  }
  list = { min, max, billing: $("billing").value, groups: checks("providers") };
  modal.close();
  showMatches();
};
$("budget").onclick = () => {
  $("amount").value = filters.budget;
  $("twice").checked = !filters.budget || filters.twice;
  $("removeBudget").disabled = !filters.budget;
  openDialog("budgetForm", "Monthly budget");
  $("amount").focus();
};
function setBudget(budget, twice) {
  filters.budget = budget;
  filters.twice = twice;
  modal.close();
  update();
}
$("budgetForm").onsubmit = (e) => {
  e.preventDefault();
  setBudget(String($("amount").valueAsNumber), $("twice").checked);
};
$("removeBudget").onclick = () => setBudget("", false);
$("filters").onclick = () => {
  $("filterNote").hidden = !filters.budget;
  for (const key of ["floor", "model", "ceiling"]) $(key).value = filters[key];
  for (const key of ["strict", "reliable"]) $(key).checked = filters[key];
  checks("efforts", filters.efforts);
  openDialog("chartFilters", "Filter chart");
};
$("chartFilters").onsubmit = (e) => {
  e.preventDefault();
  filters = {
    ...filters,
    model: $("model").value.trim(),
    floor: $("floor").value,
    ceiling: $("ceiling").value,
    efforts: checks("efforts"),
    strict: $("strict").checked,
    reliable: $("reliable").checked,
  };
  modal.close();
  update();
};
function picker(open) {
  $("app").classList.toggle("picking", open);
  $("workspace").inert = open;
  document.querySelector("header").inert = open;
  document.querySelector("footer").inert = open;
  $("mobilePlans").hidden = open;
  if (open) $("chosen").focus();
  else if (matchMedia("(max-width:900px)").matches) $("mobilePlans").focus();
}
$("mobilePlans").onclick = () => picker(true);
$("done").onclick = () => picker(false);
function expand(on) {
  $("app").classList.toggle("expanded", on);
  $("expand").replaceChildren(icon(on ? "minimize-2" : "maximize-2"));
  $("expand").title = on ? "Restore plans" : "Expand chart";
  $("expand").setAttribute("aria-label", $("expand").title);
}
$("expand").onclick = () => expand(!$("app").classList.contains("expanded"));
matchMedia("(max-width:900px)").onchange = () => {
  if ($("app").classList.contains("picking")) picker(false);
  expand(false);
};
document.addEventListener("keydown", (e) => {
  if (
    e.key !== "Escape" ||
    modal.open ||
    (e.target.type === "search" && e.target.value)
  )
    return;
  if ($("app").classList.contains("picking")) picker(false);
  else expand(false);
});

function renderLegend() {
  $("legend").hidden = !!filters.budget;
  if (filters.budget) {
    highlight = null;
    chart.emphasize(null);
    return;
  }
  const groups = Object.keys(providers).filter((g) =>
    results.some((p) => p.group === g),
  );
  if (!groups.includes(highlight)) highlight = null;
  $("legend").replaceChildren(
    ...groups.map((g) => {
      const names = new Set(
        results.filter((p) => p.group === g).map((p) => p.plan),
      );
      const button = el(
        "button",
        "",
        names.size === 1 ? [...names][0] : providers[g][0],
      );
      button.style.setProperty("--dot", color(g));
      button.title = `Highlight ${button.textContent}`;
      button.setAttribute("aria-pressed", String(highlight === g));
      button.onmouseenter = () => chart.emphasize(g);
      button.onmouseleave = () => chart.emphasize(highlight);
      button.onclick = () => {
        highlight = highlight === g ? null : g;
        for (const b of $("legend").children)
          b.setAttribute(
            "aria-pressed",
            String(b === button && highlight === g),
          );
        chart.emphasize(highlight);
      };
      return button;
    }),
  );
  chart.emphasize(highlight);
}
function source(p) {
  return p.slug === "google-ai-pro-student"
    ? "https://one.google.com/ai-student"
    : `https://subvalue.app/plans/${encodeURIComponent(p.slug)}/`;
}
function accountRow(p) {
  const row = el("div", "row account");
  const link = el("a", "", p.plan);
  link.href = source(p);
  link.target = "_blank";
  link.rel = "noopener";
  link.append(icon("arrow-up-right"));
  const name = el("span", "grow");
  name.append(link, el("small", "", `${p.model} · ${p.effort} effort`));
  const values = el(
    "span",
    "",
    `${taskLabel(p.attempts)} tasks · ${fee(p.fee)}`,
  );
  values.append(el("small", "", `${p.score.toFixed(2)} score`));
  row.append(logo(p), name, values);
  return row;
}
function inspect() {
  const p = selected;
  $("details").hidden = !results.length;
  $("stats").hidden = $("evidence").hidden = !p;
  $("frontBadge").hidden = !p || !!p.better;
  $("accounts").hidden = !p?.parts;
  $("comparison").hidden = !p?.better;
  $("pick").setAttribute(
    "aria-label",
    p?.parts ? "Browse combinations" : "Browse configurations",
  );
  if (!p) {
    $("selectedLogo").replaceChildren(icon("chart-scatter"));
    $("name").textContent = "Select a point to see details";
    $("subtitle").textContent = "Browse configurations";
    $("prev").disabled = $("next").disabled = !frontier.length;
    return;
  }
  $("selectedLogo").replaceChildren(p.parts ? icon("layers-3") : logo(p));
  $("name").textContent = p.parts ? accountsLabel(p) : p.model;
  $("subtitle").textContent = p.parts
    ? "Browse combinations"
    : `${p.plan} · ${p.effort} effort`;
  $("accounts").replaceChildren(...(p.parts || []).map(accountRow));
  $("scoreLabel").textContent = p.parts ? "Avg. score" : "Coding score";
  $("fee").textContent = fee(p.fee);
  $("score").textContent = p.score.toFixed(2);
  $("cost").textContent = costLabel(p.cost);
  $("apiCost").textContent = costLabel(p.apiCost);
  $("subsidy").textContent = `${Number(p.subsidy.toPrecision(3))}×`;
  $("attempts").textContent =
    p.attempts < 10
      ? p.attempts.toFixed(1)
      : Math.round(p.attempts).toLocaleString("en-US");
  $("comparison").textContent = comparisonText(p);
  $("prev").disabled = $("next").disabled = !p.better && frontier.length < 2;
  $("source").hidden = !!p.parts;
  if (p.parts) {
    $("fact").textContent =
      `${fee(Math.max(0, +filters.budget - p.fee))} left in budget${p.weak ? " · Includes estimated data" : ""}`;
    return;
  }
  const ties = results.filter((q) => q.id !== p.id && samePoint(q, p));
  const student = p.slug === "google-ai-pro-student";
  $("fact").textContent =
    (ties.length
      ? `Tied with ${ties.length} other setup${ties.length > 1 ? "s" : ""}. `
      : "") +
    `Benchmark: ${p.benchmark} · ${student ? "Pro quota" : "Quota"}: ${p.quota}`;
  $("source").href = source(p);
}
function defaultPoint() {
  return filters.budget ? results.at(-1) : null;
}
function saveLink() {
  const point = results.length && selected !== defaultPoint() ? selected : null;
  const hash = encodeSelection(selection, filters, point, plans, links);
  if (location.hash !== hash)
    history.replaceState(null, "", location.pathname + location.search + hash);
}
function choose(p) {
  selected = p;
  inspect();
  chart.focus(p);
  saveLink();
}
function move(dir) {
  let j = frontier.indexOf(selected);
  if (j < 0) j = dir > 0 ? -1 : 0;
  const point = frontier[(j + dir + frontier.length) % frontier.length];
  choose(point);
}
$("prev").onclick = () => move(-1);
$("next").onclick = () => move(1);
function browse() {
  const sort = $("sort").value;
  const matchesQuery = results.filter(
    (p) =>
      (!$("efficient").checked || !p.better) &&
      (!$("find").value || matches($("find").value, display(p))),
  );
  if (sort !== "cost") matchesQuery.sort((a, b) => b[sort] - a[sort]);
  else if (filters.budget) matchesQuery.sort((a, b) => a.cost - b.cost);
  $("configs").replaceChildren();
  let offset = 0;
  const more = el("button", "", "Show more");
  function page() {
    more.remove();
    $("configs").append(
      ...matchesQuery.slice(offset, offset + 100).map((p) => {
        const btn = el("button"),
          name = el(
            "span",
            "grow",
            p.parts
              ? `${taskLabel(p.attempts)} tasks/mo · ${fee(p.fee)}`
              : p.model + " · " + p.effort,
          );
        name.append(
          el(
            "small",
            "",
            p.parts
              ? display(p)
              : `${p.plan} · ${Math.round(p.attempts).toLocaleString("en-US")} tasks/mo`,
          ),
        );
        const value = el("span", "", costLabel(p.cost));
        value.append(el("small", "", p.score.toFixed(2) + " score"));
        btn.append(p.parts ? icon("layers-3") : logo(p), name, value);
        btn.onclick = () => {
          modal.close();
          choose(p);
        };
        return btn;
      }),
    );
    offset += 100;
    if (offset < matchesQuery.length) $("configs").append(more);
  }
  more.onclick = page;
  page();
  if (!matchesQuery.length)
    $("configs").append(el("p", "message", "No matching setups."));
  $("configs").scrollTop = 0;
}
$("pick").onclick = () => {
  $("find").value = "";
  $("efficient").checked = false;
  $("efficient").parentElement.hidden = !!filters.budget;
  $("sort").value = filters.budget ? "attempts" : "cost";
  browse();
  openDialog(
    "browse",
    filters.budget ? "Frontier combinations" : "Browse configurations",
  );
  $("find").focus();
};
$("find").oninput = $("sort").onchange = $("efficient").onchange = browse;
$("share").onclick = () => {
  if (!selection) return;
  saveLink();
  $("url").value = location.href;
  $("copy").replaceChildren(icon("copy"), "Copy");
  openDialog("sharing", "Share comparison");
  $("url").select();
};
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText($("url").value);
    $("copy").replaceChildren(icon("check"), "Copied");
  } catch {
    $("url").select();
    $("copy").textContent = "Select link";
  }
};
function draw() {
  chart.draw(results, frontier, selected);
}
function update(pointKey) {
  worker?.terminate();
  worker = null;
  renderList();
  const eligible = filterChart(points, selection, filters);
  const { budget, twice, ...chartFilters } = filters;
  $("chartTitle").textContent = budget
    ? "Tasks vs. average score"
    : "Cost vs. coding score";
  $("budgetLabel").textContent = budget ? `${fee(+budget)}/mo` : "Budget";
  $("budget").classList.toggle("active", !!budget);
  $("budget").setAttribute(
    "aria-label",
    budget ? `Change monthly budget: ${fee(+budget)}` : "Set monthly budget",
  );
  $("budgetNote").hidden = !budget;
  $("budgetNote").textContent =
    `${twice ? "Multiple accounts" : "One account"} per provider · More tasks and higher scores are better.`;
  $("plot").setAttribute("role", budget ? "group" : "img");
  $("plot").setAttribute(
    "aria-label",
    budget
      ? "Pareto frontier of average coding score versus monthly tasks. Browse combinations below to inspect points."
      : "Pareto frontier of coding score versus cost per task. Browse configurations below to inspect points.",
  );
  const n = Object.values(chartFilters).filter((v) =>
    Array.isArray(v) ? v.length : v,
  ).length;
  $("filterCount").hidden = !n;
  $("filterCount").textContent = n;
  $("filters").classList.toggle("active", n > 0);
  $("recover").hidden = false;
  $("emptyText").textContent = selection.size
    ? "No configurations match these filters"
    : "Select plans to compare";
  $("recover").textContent = selection.size
    ? "Clear chart filters"
    : "Restore all plans";
  $("recover").onclick = () => {
    if (!selection.size) $("reset").click();
    else {
      filters = { ...blankChart(), budget, twice };
      update();
    }
  };
  if (!budget || !eligible.length) {
    ({ results } = compare(eligible));
    // Keep ties reachable with the arrows, starting with the largest quota.
    frontier = results
      .filter((p) => !p.better)
      .sort((a, b) =>
        samePoint(a, b) ? b.attempts - a.attempts : a.cost - b.cost,
      );
    finish(pointKey);
    return;
  }
  results = frontier = [];
  const minimum = Math.min(...eligible.map((p) => p.fee));
  $("recover").textContent = "Edit budget";
  $("recover").onclick = () => $("budget").click();
  if (minimum > +budget) {
    $("emptyText").textContent = `Matching plans start at ${fee(minimum)}/mo`;
    finish(pointKey);
    return;
  }
  $("details").hidden = true;
  $("empty").hidden = false;
  $("emptyText").textContent = "Finding combinations…";
  $("recover").onclick = () => setBudget("", false);
  $("recover").textContent = "Clear budget";
  renderLegend();
  draw();
  if (pointKey === undefined) saveLink();
  function failed() {
    worker?.terminate();
    worker = null;
    $("emptyText").textContent =
      "Couldn’t calculate combinations. Try fewer plans or a smaller budget.";
  }
  try {
    const job = (worker = new Worker(
      new URL("./budget-worker.mjs", import.meta.url),
      { type: "module" },
    ));
    job.onerror = () => {
      if (worker === job) failed();
    };
    job.onmessage = ({ data }) => {
      if (worker !== job) return;
      job.terminate();
      worker = null;
      results = frontier = data.map(combination);
      finish(pointKey);
    };
    job.postMessage({ points: eligible, budget: +budget, twice });
  } catch {
    failed();
  }
}
function finish(pointKey) {
  $("empty").hidden = !!results.length;
  selected =
    results.find((p) =>
      pointKey
        ? setupKey(p) === pointKey
        : pointKey === undefined && !filters.budget && p.id === selected?.id,
    ) ?? defaultPoint();
  renderLegend();
  inspect();
  draw();
  saveLink();
}
function loadLink() {
  const link = decodeSelection(location.hash, plans, efforts, links);
  selection = link.selection;
  filters = link.filters;
  resetList();
  update(link.point);
}
async function start() {
  const response = await fetch("./plans.json", { cache: "no-cache" });
  if (!response.ok) throw Error(`Snapshot HTTP ${response.status}`);
  const snapshot = await response.json();
  plans = catalog(snapshot.rows);
  points = snapshot.rows.map((row, id) => ({
    ...withCost(row),
    id,
    group: groupFor(row.slug),
  }));
  links = pointLinks(points);
  efforts = [...new Set(points.map((p) => p.effort))].sort((a, b) => {
    const order = ["default", "none", "low", "medium", "high", "xhigh", "max"];
    return order.indexOf(a) - order.indexOf(b);
  });
  checkboxes(
    "providers",
    Object.keys(providers).filter((g) => plans.some((p) => p.group === g)),
    (g) => providers[g][0],
  );
  checkboxes("efforts", efforts, (e) => e[0].toUpperCase() + e.slice(1));
  $("mobileDate").textContent = $("date").textContent =
    "Updated " +
    new Date(snapshot.asOf + "T00:00:00Z").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    });
  $("status").hidden = true;
  $("app").hidden = false;
  loadLink();
  window.addEventListener("hashchange", loadLink);
  new ResizeObserver(draw).observe($("canvas"));
  document.fonts.ready.then(draw);
}
start().catch((error) => {
  console.error(error);
  $("app").hidden = true;
  $("status").hidden = false;
  $("status").textContent =
    "The saved chart data could not be loaded. Please reload the page.";
});
