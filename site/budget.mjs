// In (tasks, tasks × score) space, combining accounts is vector addition.
// The upper hull bounds the best possible total score at every task count.
// Only use it to rule out branches: non-vertices can still be Pareto points.
function upperHull(points) {
  points.sort((a, b) => a.tasks - b.tasks || b.total - a.total);
  const hull = [];
  for (const p of points) {
    if (hull.at(-1)?.tasks === p.tasks) continue;
    while (hull.length >= 2) {
      const a = hull.at(-2),
        b = hull.at(-1);
      if (
        (b.total - a.total) * (p.tasks - b.tasks) >
        (p.total - b.total) * (b.tasks - a.tasks)
      )
        break;
      hull.pop();
    }
    hull.push(p);
  }
  return hull;
}

function lowerBound(front, tasks) {
  let lo = 0,
    hi = front.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (front[mid].tasks < tasks) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Test the translated upper bound against the staircase, right to left.
// If the rightmost feasible point falls short, no smaller combination
// can win until the bound crosses that same average score.
function competitive(front, tasks, total, hull) {
  let i = hull.length - 1;
  let right = tasks + hull[i].tasks,
    value = total + hull[i].total;
  if (!right) return false;
  let j = lowerBound(front, right);
  if (j === front.length) return true;
  let score = front[j].score - 1e-10;
  if (value >= right * score) return true;
  while (i--) {
    const left = tasks + hull[i].tasks,
      low = total + hull[i].total;
    if (!left) return false;
    if (low >= left * score) {
      const slope = (value - low) / (right - left);
      while (low >= left * score) {
        if (!(score > slope)) return true;
        const crossing = left + (low - left * score) / (score - slope);
        if (!j || crossing >= front[j - 1].tasks - 1e-9) return true;
        j = lowerBound(front, crossing);
        score = front[j].score - 1e-10;
      }
    }
    right = left;
    value = low;
  }
  return false;
}

const zero = { tasks: 0, total: 0, fee: 0 };

export function budgetFrontier(points, budget, twice) {
  const groups = new Map();
  for (const p of points) {
    if (p.fee > budget) continue;
    if (!groups.has(p.group)) groups.set(p.group, []);
    groups.get(p.group).push({
      tasks: p.attempts,
      total: p.attempts * p.score,
      fee: p.fee,
      point: p,
    });
  }
  // Replacing an option is safe only when the extra tasks are worth at
  // least the highest possible average. Ordinary per-plan Pareto pruning
  // can discard a low-volume account that dilutes a strong average less.
  const top = Math.max(...points.map((p) => p.score));
  const slots = [...groups.values()]
    .map((options) =>
      options.filter(
        (p) =>
          !options.some(
            (q) =>
              q.fee <= p.fee &&
              (q.tasks > p.tasks || (q.tasks === p.tasks && q.fee < p.fee)) &&
              top * (q.tasks - p.tasks) <= q.total - p.total,
          ),
      ),
    )
    .map((options) => [
      ...options.sort((a, b) => b.tasks - a.tasks || a.fee - b.fee),
      zero,
    ])
    .sort((a, b) => b[0].tasks - a[0].tasks)
    .flatMap((options) => (twice ? [options, options] : [options]));

  // Memoize the upper bound for the remaining accounts and budget. Repeated
  // slots may choose the same plan, including the same model and effort.
  const cache = slots.map(() => new Map());
  const tiers = slots.map((options) => {
    const fees = new Map();
    for (const o of options) {
      if (!fees.has(o.fee)) fees.set(o.fee, []);
      fees.get(o.fee).push(o);
    }
    return [...fees.values()].flatMap(upperHull);
  });
  // Use twelfths of a cent for memoization (including annual plans).
  // Round fees down for the bound only; test actual fees when searching.
  const units = (fee) => Math.floor(fee * 1200 + 1e-8);
  const limits = [0];
  for (const options of [...slots].reverse())
    limits.unshift(limits[0] + Math.max(...options.map((o) => units(o.fee))));
  function bound(i, remaining) {
    if (i === slots.length) return [zero];
    remaining = Math.min(remaining, limits[i]);
    if (cache[i].has(remaining)) return cache[i].get(remaining);
    const sums = [];
    for (const o of tiers[i]) {
      if (units(o.fee) > remaining) continue;
      for (const b of bound(i + 1, remaining - units(o.fee)))
        sums.push({ tasks: o.tasks + b.tasks, total: o.total + b.total, o, b });
    }
    const hull = upperHull(sums);
    cache[i].set(remaining, hull);
    return hull;
  }

  const front = [],
    path = [];
  function record(tasks, total, fee) {
    if (!tasks) return;
    const score = total / tasks;
    const pos = lowerBound(front, tasks - 1e-9);
    const best = front[pos];
    if (
      best &&
      best.score >= score - 1e-10 &&
      (best.tasks > tasks + 1e-9 ||
        best.score > score + 1e-10 ||
        best.fee <= fee)
    )
      return;
    let first = pos;
    while (first && front[first - 1].score <= score + 1e-10) first--;
    const end = best && best.tasks <= tasks + 1e-9 ? pos + 1 : pos;
    front.splice(first, end - first, {
      tasks,
      score,
      fee,
      parts: path.slice(),
    });
  }
  function visit(i, tasks, total, fee, start, remaining) {
    const options = slots[i];
    for (let k = start; k < options.length; k++) {
      const o = options[k],
        spend = fee + o.fee;
      if (spend > budget + 1e-9) continue;
      const x = tasks + o.tasks,
        y = total + o.total;
      const rest = remaining - units(o.fee);
      const hull = bound(i + 1, rest);
      if (!competitive(front, x, y, hull)) continue;
      if (o.point) path.push(o.point);
      if (hull.length === 1) record(x, y, spend);
      else visit(i + 1, x, y, spend, slots[i + 1] === options ? k : 0, rest);
      if (o.point) path.pop();
    }
  }
  // Start with feasible hull vertices to prune even the first branches.
  const limit = Math.ceil(budget * 1200);
  for (const h of bound(0, limit)) {
    let spend = 0;
    for (let cur = h; cur.o; cur = cur.b)
      if (cur.o.point) {
        path.push(cur.o.point);
        spend += cur.o.fee;
      }
    if (spend <= budget + 1e-9) record(h.tasks, h.total, spend);
    path.length = 0;
  }
  if (slots.length) visit(0, 0, 0, 0, 0, limit);
  return front;
}

export function combination({ tasks, score, fee, parts }) {
  const apiTotal = parts.reduce((sum, p) => sum + p.apiCost * p.attempts, 0);
  return {
    id: parts.map((p) => p.id).join("/"),
    parts,
    score,
    fee,
    attempts: tasks,
    cost: fee / tasks,
    apiCost: apiTotal / tasks,
    subsidy: apiTotal / fee,
    weak: parts.some((p) => p.weak),
    group: "accent",
  };
}
