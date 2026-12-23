export const color = (group) => `var(--${group})`;
export const costLabel = (n) =>
  n < 1 ? `${Number((n * 100).toPrecision(3))}¢` : `$${n.toFixed(2)}`;
export const display = (p) => `${p.plan} · ${p.model} · ${p.effort}`;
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

export function createPlot(plot, tip, select) {
  let coords = [],
    selected,
    highlight,
    cursor;
  function mark(p) {
    const dot = coords.find((a) => a.p.id === p?.id);
    if (!dot) return;
    cursor.setAttribute("cx", dot.x);
    cursor.setAttribute("cy", dot.y);
    cursor.setAttribute("stroke", color(dot.p.group));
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
    let best = 14,
      hit;
    for (const a of coords) {
      const d = Math.hypot(
        a.x - e.clientX + rect.left,
        a.y - e.clientY + rect.top,
      );
      if (d < best || (d === best && a.p.group === highlight)) {
        best = d;
        hit = a;
      }
    }
    return hit;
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
    name.textContent = `${p.plan} · ${p.model}`;
    info.textContent = `${p.effort} · ${costLabel(p.cost)} per task · ${p.score.toFixed(2)} score`;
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
    coords = [];
    tip.hidden = true;
    const width = plot.clientWidth,
      height = plot.clientHeight,
      small = width < 530;
    if (!results.length || !width || !height) return;
    const left = small ? 36 : 52,
      right = width - (small ? 15 : 20),
      top = small ? 31 : 37,
      bottom = height - 51;
    const scores = results.map((p) => p.score),
      lowest = Math.min(...scores),
      highest = Math.max(...scores);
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
    const minCost = results[0].cost * 0.8,
      maxCost = results.at(-1).cost * 1.22;
    const x = (n) =>
      left +
      (Math.log(n / minCost) / Math.log(maxCost / minCost)) * (right - left);
    const y = (n) => bottom - 6 - ((n - minScore) / span) * (bottom - top - 6);
    coords = results.map((p) => ({ p, x: x(p.cost), y: y(p.score) }));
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
    const steps = frontier
      .map((p, i) =>
        i ? `H${x(p.cost)}V${y(p.score)}` : `M${x(p.cost)} ${y(p.score)}`,
      )
      .join("");
    add("path", {
      d: `${steps}H${right}V${bottom}H${x(frontier[0].cost)}Z`,
      fill: "url(#shade)",
    });
    add(
      "text",
      {
        transform: `translate(${small ? 9 : 12} ${(top + bottom) / 2}) rotate(-90)`,
        "text-anchor": "middle",
        class: "axis",
      },
      "Coding score",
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
      let i = Math.floor(Math.log10(minCost));
      i <= Math.ceil(Math.log10(maxCost));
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
        ...new Set([results[0].cost, results.at(-1).cost]),
      );
    for (const n of ticks) {
      const px = x(n);
      add("path", { class: "grid vertical", d: `M${px} ${top}V${bottom - 6}` });
      add(
        "text",
        { x: px, y: bottom + 15, "text-anchor": "middle" },
        n >= 1 && Number.isInteger(n) ? `$${n}` : costLabel(n),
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
      "Cost per task (log scale)",
    );
    add("path", {
      d: steps,
      fill: "none",
      stroke: "var(--accent)",
      "stroke-width": 2,
      "stroke-linejoin": "round",
    });
    add("path", {
      d: `M${x(frontier.at(-1).cost)} ${y(frontier.at(-1).score)}H${right}`,
      stroke: "var(--accent)",
      "stroke-dasharray": "4 5",
      opacity: 0.45,
    });
    for (const { p, x: cx, y: cy } of [...coords].sort(
      (a, b) => Number(!!b.p.better) - Number(!!a.p.better),
    )) {
      const dot = color(p.group),
        g = add("g", { "data-group": p.group });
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
        r: !p.better ? 4.5 : results.length > 150 ? 3.5 : 4.7,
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
      const px = x(p.cost),
        py = y(p.score);
      const node = add(
        "text",
        { class: "tag", "data-group": p.group },
        `${p.model}${p.effort === "default" ? "" : ` · ${p.effort}`}`,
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
