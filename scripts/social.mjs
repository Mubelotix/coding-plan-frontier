import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import chromium from "@sparticuz/chromium";
import { chromium as playwright } from "playwright-core";

const site = new URL("../site/", import.meta.url);
const snapshot = JSON.parse(await readFile(new URL("plans.json", site)));
const browser = await playwright.launch({
  executablePath: await chromium.executablePath(),
  args: ["--disable-gpu"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 800, height: 420 },
    deviceScaleFactor: 1.5,
  });
  // Serve the template and renderer from disk without running the app or analytics.
  await page.route("**/*", (route) => {
    const { pathname } = new URL(route.request().url());
    const file =
      pathname === "/"
        ? new URL("social.html", import.meta.url)
        : new URL(`.${pathname}`, site);
    return route.fulfill({ path: fileURLToPath(file) });
  });
  await page.goto("http://localhost/");
  await page.evaluate(async ({ rows, asOf }) => {
    const { compare, withCost } = await import("./frontier.mjs");
    const { groupFor } = await import("./selection.mjs");
    const { createPlot } = await import("./plot.mjs");
    const { results, frontier } = compare(
      rows.map((row, id) => ({
        ...withCost(row),
        id,
        group: groupFor(row.slug),
      })),
    );
    // Keep the entire frontier, but omit the costly tail from the social card.
    const lastCost = frontier.at(-1).cost;
    const visible = results.filter((point) => point.cost <= lastCost);
    const plans = new Set(rows.map((row) => row.slug)).size;
    document.querySelector("#summary span").textContent =
      `${plans} AI coding plans`;
    document.querySelector("#summary small").textContent = `Subvalue · ${asOf}`;
    await document.querySelector("img").decode();
    await document.fonts.load("14px Inter");
    const plot = document.querySelector("#plot");
    createPlot(plot, document.createElement("div")).draw(
      visible,
      frontier,
      null,
    );
    if (
      !frontier.length ||
      plot.querySelectorAll("g[data-group]").length !== visible.length
    )
      throw new Error("Incomplete social chart");
  }, snapshot);
  const png = await page.screenshot();
  const version = createHash("sha256").update(png).digest("hex").slice(0, 12);
  const index = new URL("index.html", site);
  const html = await readFile(index, "utf8");
  const image = /pareto\.png\?v=[0-9a-f]+/g;
  if (html.match(image)?.length !== 2)
    throw new Error("Missing social image URLs");
  await writeFile(new URL("pareto.png", site), png);
  await writeFile(index, html.replace(image, `pareto.png?v=${version}`));
  console.log(`Social chart: ${snapshot.asOf} (${version})`);
} finally {
  await browser.close();
}
