export const color = (group) => `var(--${group})`;
export const costLabel = (n) =>
  n < 1 ? `${Number((n * 100).toPrecision(3))}¢` : `$${n.toFixed(2)}`;
export const display = (p) =>
  p.parts
    ? p.parts.map(display).join(" + ")
    : `${p.plan} · ${p.model} · ${p.effort}`;
export const taskLabel = (n) =>
  n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 1 : 0 });
export const fee = (n) => `$${Number(n.toFixed(2))}`;
export const accountsLabel = (p) =>
  `${p.parts.length} account${p.parts.length === 1 ? "" : "s"} · ${fee(p.fee)}/mo`;
export function comparisonText({ better, score, cost }) {
  if (!better) return "";
  const setup = `${better.plan} (${better.model}, ${better.effort} effort)`;
  const price = `${costLabel(better.cost)} per task`;
  if (better.score === score && costLabel(better.cost) === costLabel(cost))
    return `${setup} gets the same score. The cost difference is too small to show at this precision.`;
  if (better.score === score)
    return `${setup} gets the same score for less: ${price}.`;
  const higher = `${setup} scores higher (${better.score.toFixed(2)})`;
  return costLabel(better.cost) !== costLabel(cost)
    ? `${higher} and costs less: ${price}.`
    : `${higher} at the same displayed cost per task.`;
}

function svg(parent, tag, attributes, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

const byTasks = (a, b) =>
  b.p.attempts - a.p.attempts || b.p.score - a.p.score || a.p.fee - b.p.fee;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Every setup keeps its own position. Paint the highest-volume dot last.
// On the monotone budget staircase, only give a marker and pointer target
// to the highest-volume point where the frontier rings would overlap.
export function plotMarkers(points) {
  if (!points[0]?.p.parts) return [...points].sort((a, b) => byTasks(b, a));
  const visible = [];
  for (let i = points.length - 1; i >= 0; i--) {
    const point = points[i],
      last = visible.at(-1);
    if (!last || distance(last, point) >= 16) visible.push(point);
  }
  return visible.reverse();
}

export function hitTest(markers, pointer, highlight) {
  let nearest,
    best = 14;
  let top;
  for (const dot of markers) {
    const d = distance(dot, pointer);
    if (
      d < best ||
      (d === best &&
        nearest &&
        (nearest.p.group !== highlight || dot.p.group === highlight))
    ) {
      nearest = dot;
      best = d;
    }
    if (
      d <= dot.radius &&
      (!top || top.p.group !== highlight || dot.p.group === highlight)
    )
      top = dot;
  }
  return top ?? nearest;
}

export function createPlot(plot, tip, select) {
  let coords = [],
    markers = [],
    selected,
    highlight,
    cursor,
    center;
  function mark(p) {
    const dot = coords.find((a) => a.p === p);
    if (!cursor) return;
    cursor.style.display = center.style.display = dot ? "" : "none";
    if (!dot) return;
    cursor.setAttribute("cx", dot.x);
    cursor.setAttribute("cy", dot.y);
    cursor.setAttribute("stroke", color(p.group));
    center.setAttribute("cx", dot.x);
    center.setAttribute("cy", dot.y);
    center.setAttribute("r", dot.radius);
    center.setAttribute("fill", p.weak ? "var(--card)" : color(p.group));
    center.setAttribute("stroke", p.weak ? color(p.group) : "var(--card)");
  }
  function focus(p) {
    selected = p;
    tip.hidden = true;
    mark(p);
  }
  function emphasize(group) {
    highlight = group;
    for (const node of plot.querySelectorAll("[data-group]"))
      node.classList.toggle("muted", !!group && node.dataset.group !== group);
  }
  function near(e) {
    const rect = plot.getBoundingClientRect();
    return hitTest(
      markers,
      { x: e.clientX - rect.left, y: e.clientY - rect.top },
      highlight,
    );
  }
  function hover(hit) {
    plot.style.cursor = hit ? "pointer" : "default";
    if (!hit) {
      tip.hidden = true;
      mark(selected);
      return;
    }
    const { p, x, y } = hit;
    mark(p);
    const name = document.createElement("b"),
      info = document.createElement("span");
    name.textContent = p.parts ? accountsLabel(p) : `${p.plan} · ${p.model}`;
    info.textContent = p.parts
      ? `${taskLabel(p.attempts)} tasks/mo · ${p.score.toFixed(2)} avg. score`
      : `${p.effort} · ${costLabel(p.cost)} per task · ${p.score.toFixed(2)} score · ${taskLabel(p.attempts)} tasks/mo`;
    tip.replaceChildren(name, info);
    tip.hidden = false;
    tip.style.left = `${Math.max(0, Math.min(x - tip.offsetWidth / 2, plot.clientWidth - tip.offsetWidth))}px`;
    tip.style.top = `${y > tip.offsetHeight + 17 ? y - tip.offsetHeight - 15 : y + 15}px`;
  }
  plot.onpointermove = (e) => {
    if (e.pointerType === "mouse") hover(near(e));
  };
  plot.onpointerleave = () => hover(null);
  plot.onclick = (e) => {
    const hit = near(e);
    if (hit) select(hit.p);
  };

  function draw(results, frontier, current) {
    plot.replaceChildren();
    coords = markers = [];
    tip.hidden = true;
    const width = plot.clientWidth,
      height = plot.clientHeight,
      small = width < 530;
    if (!results.length || !width || !height) return;
    const budget = !!results[0].parts;
    const left = small ? 36 : 52,
      right = width - (small ? 15 : 20),
      top = small ? 31 : 37,
      bottom = height - (budget ? 59 : 51);
    const axisValue = budget ? (p) => p.attempts : (p) => p.cost;
    const lowest = budget
        ? results.at(-1).score
        : Math.min(...results.map((p) => p.score)),
      highest = budget
        ? results[0].score
        : Math.max(...results.map((p) => p.score));
    const interval =
      highest - lowest > 35
        ? 10
        : highest - lowest > 15
          ? 5
          : highest - lowest > 6
            ? 2
            : 1;
    const minScore = Math.floor(lowest / interval) * interval,
      maxScore = Math.ceil(highest / interval) * interval;
    const span = Math.max(maxScore - minScore, interval);
    const minX = axisValue(results[0]) * 0.8,
      maxX = axisValue(results.at(-1)) * 1.22;
    const x = (n) =>
      left + (Math.log(n / minX) / Math.log(maxX / minX)) * (right - left);
    const y = (n) => bottom - 6 - ((n - minScore) / span) * (bottom - top - 6);
    coords = results.map((p) => ({
      p,
      x: x(axisValue(p)),
      y: y(p.score),
      radius: !p.better ? 4.5 : results.length > 150 ? 3.5 : 4.7,
    }));
    markers = plotMarkers(coords);
    const add = (...args) => svg(plot, ...args);
    const grad = svg(add("defs", {}), "linearGradient", {
      id: "shade",
      x2: 0,
      y2: 1,
    });
    svg(grad, "stop", {
      offset: "0%",
      "stop-color": "var(--accent)",
      "stop-opacity": 0.075,
    });
    svg(grad, "stop", {
      offset: "100%",
      "stop-color": "var(--accent)",
      "stop-opacity": 0.003,
    });
    // Trace from the volume end toward the score end in budget mode.
    const path = budget ? [...frontier].reverse() : frontier;
    const edge = budget ? left : right;
    const steps = path
      .map((p, i) =>
        i
          ? `H${x(axisValue(p))}V${y(p.score)}`
          : `M${x(axisValue(p))} ${y(p.score)}`,
      )
      .join("");
    add("path", {
      d: `${steps}H${edge}V${bottom}H${x(axisValue(path[0]))}Z`,
      fill: "url(#shade)",
    });
    add(
      "text",
      {
        transform: `translate(${small ? 9 : 12} ${(top + bottom) / 2}) rotate(-90)`,
        "text-anchor": "middle",
        class: "axis",
      },
      budget ? "Average coding score" : "Coding score",
    );
    for (let n = minScore; n <= minScore + span; n += interval) {
      add("path", { class: "grid", d: `M${left} ${y(n)}H${right}` });
      add(
        "text",
        { x: left - (small ? 5 : 10), y: y(n) + 4, "text-anchor": "end" },
        n,
      );
    }
    let prev = -100;
    const ticks = [];
    for (
      let i = Math.floor(Math.log10(minX));
      i <= Math.ceil(Math.log10(maxX));
      i++
    ) {
      for (const f of [1, 2, 5]) {
        const n = f * 10 ** i,
          px = x(n);
        if (px < left || px > right || px - prev < (small ? 40 : 48)) continue;
        prev = px;
        ticks.push(n);
      }
    }
    if (ticks.length < 2)
      ticks.splice(
        0,
        ticks.length,
        ...new Set([axisValue(results[0]), axisValue(results.at(-1))]),
      );
    if (budget && ticks.length === 2 && x(ticks[1]) - x(ticks[0]) < 50)
      ticks.pop();
    for (const n of ticks) {
      const px = x(n);
      add("path", { class: "grid vertical", d: `M${px} ${top}V${bottom - 6}` });
      add(
        "text",
        { x: px, y: bottom + (budget ? 22 : 15), "text-anchor": "middle" },
        budget
          ? taskLabel(n)
          : n >= 1 && Number.isInteger(n)
            ? `$${n}`
            : costLabel(n),
      );
    }
    add(
      "text",
      {
        x: (left + right) / 2,
        y: height - 10,
        "text-anchor": "middle",
        class: "axis",
      },
      budget ? "Monthly tasks (log scale)" : "Cost per task (log scale)",
    );
    add("path", {
      d: steps,
      fill: "none",
      stroke: "var(--accent)",
      "stroke-width": 2,
      "stroke-linejoin": "round",
    });
    add("path", {
      d: `M${x(axisValue(path.at(-1)))} ${y(path.at(-1).score)}H${edge}`,
      stroke: "var(--accent)",
      "stroke-dasharray": "4 5",
      opacity: 0.45,
    });
    for (const hit of markers) {
      const { p, x: cx, y: cy, radius } = hit;
      const dot = color(p.group),
        g = add("g", { "data-group": p.group });
      if (budget) {
        g.setAttribute("role", "button");
        g.setAttribute("tabindex", "0");
        g.setAttribute(
          "aria-label",
          `${taskLabel(p.attempts)} tasks, ${p.score.toFixed(2)} average score`,
        );
        g.onkeydown = (e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          select(p);
        };
      }
      if (!p.better)
        svg(g, "circle", {
          cx,
          cy,
          r: 7.1,
          fill: "var(--card)",
          stroke: "var(--accent)",
          "stroke-width": 1.5,
        });
      svg(g, "circle", {
        cx,
        cy,
        r: radius,
        fill: p.weak ? "var(--card)" : dot,
        stroke: p.weak ? dot : "var(--card)",
        "stroke-width": p.weak ? 1.9 : 0.8,
        opacity: p.better && results.length > 150 ? 0.75 : 1,
      });
    }
    const boxes = [],
      labeled = new Set();
    function tag(p) {
      if (!p || labeled.has(p.id)) return;
      if (budget && !markers.some((c) => c.p === p)) return;
      const px = x(axisValue(p)),
        py = y(p.score);
      const node = add(
        "text",
        { class: "tag", "data-group": p.group },
        budget
          ? `${taskLabel(p.attempts)} tasks · ${p.score.toFixed(2)}`
          : `${p.model}${p.effort === "default" ? "" : ` · ${p.effort}`}`,
      );
      const w = node.getComputedTextLength() + 5;
      for (const [dx, dy] of [
        [12, -15],
        [12, 24],
        [-w - 12, -15],
        [-w - 12, 24],
      ]) {
        const l = px + dx,
          r = l + w,
          t = py + dy - 12,
          b = py + dy + 4;
        if (
          l < left ||
          r > width - 1 ||
          t < 2 ||
          b > bottom ||
          boxes.some(
            (a) => a.l < r + 12 && a.r > l - 12 && a.t < b + 6 && a.b > t - 6,
          ) ||
          coords.some(
            (a) => a.x > l - 6 && a.x < r + 6 && a.y > t - 6 && a.y < b + 6,
          )
        )
          continue;
        boxes.push({ l, r, t, b });
        labeled.add(p.id);
        add("path", {
          stroke: "var(--muted)",
          "data-group": p.group,
          d: `M${px + (dx > 0 ? 4 : -4)} ${py + (dy > 0 ? 8 : -8)}L${px + (dx > 0 ? 10 : -10)} ${py + dy - 4}`,
        });
        node.setAttribute("x", l);
        node.setAttribute("y", py + dy);
        return;
      }
      node.remove();
    }
    tag(frontier[0]);
    tag(frontier.at(-1));
    if (!small) {
      tag(frontier[Math.floor(frontier.length / 2)]);
      tag(frontier[Math.floor(frontier.length / 4)]);
    }
    center = add("circle", { "pointer-events": "none", "stroke-width": 1.5 });
    cursor = add("circle", {
      id: "cursor",
      r: 10.7,
      "stroke-width": 2,
      fill: "none",
      "pointer-events": "none",
    });
    focus(current);
    emphasize(highlight);
  }
  return { draw, focus, emphasize };
}
