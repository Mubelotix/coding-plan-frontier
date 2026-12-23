export function withCost(row) {
  const [low, high] = row.usd;
  const uncertain = ["assumed", "anecdotal", "estimated"].includes(row.quota);
  // Subvalue's USD range already reflects any per-model cap.
  const allowance = uncertain ? low : Math.sqrt(low * high);
  const attempts = allowance / row.apiCost;
  const cost = row.fee / attempts;
  return {
    ...row,
    attempts,
    cost,
    subsidy: row.apiCost / cost,
    weak: uncertain || row.benchmark !== "measured",
  };
}

export function samePoint(a, b) {
  return a.score === b.score && Math.abs(a.cost - b.cost) < 1e-10;
}

// Every tied setup is efficient; draw a single step for coincident points.
export function compare(points) {
  const ordered = [...points].sort(
    (a, b) => a.cost - b.cost || b.score - a.score || a.fee - b.fee,
  );
  const frontier = [];
  const results = ordered.map((p) => {
    const better = ordered.find(
      (q) => q.score >= p.score && q.cost <= p.cost + 1e-10 && !samePoint(p, q),
    );
    if (!better && !frontier.some((q) => samePoint(p, q))) frontier.push(p);
    return { ...p, better };
  });
  return { results, frontier };
}
