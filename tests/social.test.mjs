import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

test("social metadata points to the current large chart image without JavaScript", () => {
  const site = new URL("../site/", import.meta.url);
  const html = readFileSync(new URL("index.html", site), "utf8");
  const tags = new Map(
    [
      ...html
        .split("</head>")[0]
        .matchAll(/<meta\s+(?:name|property)="([^"]+)"\s+content="([^"]+)"/g),
    ].map(([, name, value]) => [name, value]),
  );
  const png = readFileSync(new URL("pareto.png", site));
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  const version = createHash("sha256").update(png).digest("hex").slice(0, 12);
  // The web server's checkout may contain only the LFS pointer.
  const url = `https://media.githubusercontent.com/media/Mubelotix/subscription-pareto/main/site/pareto.png?v=${version}`;
  for (const prefix of ["og", "twitter"]) {
    assert.equal(tags.get(`${prefix}:image`), url);
    assert.ok(tags.get(`${prefix}:image:alt`));
    assert.ok(tags.get(`${prefix}:description`));
    assert.equal(tags.get(`${prefix}:title`), "Subscription Pareto");
  }
  assert.equal(tags.get("twitter:card"), "summary_large_image");
  assert.equal(tags.get("og:image:width"), "1200");
  assert.equal(tags.get("og:image:height"), "630");
});
