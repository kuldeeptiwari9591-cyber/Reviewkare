"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const seo = require("../src/server/seo");
const markdown = require("../src/server/markdown");

const origin = "https://reviewkare.in";

test("sitemap uses the canonical .in origin and excludes aliases", () => {
  const xml = seo.sitemap(origin);
  const hosts = [...xml.matchAll(/<loc>https:\/\/([^/]+)/g)].map((m) => m[1]);
  assert.ok(hosts.length > 0);
  assert.deepEqual([...new Set(hosts)], ["reviewkare.in"]);
  assert.doesNotMatch(xml, /\/compliance/);
  assert.doesNotMatch(xml, /\/dpdp-consent/);
  assert.match(xml, /<loc>https:\/\/reviewkare\.in\/free-audit<\/loc>/);
});

test("public metadata stays within search-result limits", () => {
  for (const [pathname, page] of Object.entries(seo.PAGES)) {
    if (!page.title) continue;
    assert.ok(page.title.length <= 60, `${pathname} title is too long`);
    assert.ok(page.description.length <= 160, `${pathname} description is too long`);
  }
  assert.equal(seo.metaFor("/free-audit").canonicalPath, "/free-audit");
  assert.equal(seo.metaFor("/compliance").canonicalPath, "/security");
});

test("schema uses .in, omits unsupported ratings, and keeps offers in INR", () => {
  const schema = seo.schemaFor({ pathname: "/", origin });
  const text = JSON.stringify(schema);
  const hosts = [...text.matchAll(/https:\/\/([^"/]+)/g)]
    .map((m) => m[1])
    .filter((host) => host !== "schema.org");
  assert.deepEqual([...new Set(hosts)], ["reviewkare.in"]);
  assert.doesNotMatch(text, /aggregateRating|ratingValue/);
  assert.match(text, /"priceCurrency":"INR"/);
  assert.match(text, /"@type":"Service"/);
  assert.match(text, /"serviceType":"Google review management"/);
  assert.match(text, /"featureList":\[/);
  assert.match(seo.metaFor("/").title, /Google review/);
});

test("robots.txt publishes agent groups, Content-Signal, and the agent map", () => {
  const text = seo.robots(origin, { contentSignal: "search=yes, ai-input=yes, ai-train=no" });
  assert.match(text, /User-agent: GPTBot/);
  assert.match(text, /User-agent: Google-Agent/);
  assert.match(text, /Content-Signal: search=yes, ai-input=yes, ai-train=no/);
  assert.match(text, /Agentmap: https:\/\/reviewkare\.in\/\.well-known\/ard\.json/);
  assert.match(text, /Agentmap: https:\/\/reviewkare\.in\/\.well-known\/ai-catalog\.json/);
  assert.doesNotMatch(text, /\*\.md\$/);
});

test("ai-catalog follows the ARD 1.0 shape", () => {
  const catalog = seo.aiCatalog(origin);
  assert.equal(catalog.specVersion, "1.0");
  assert.ok(Array.isArray(catalog.entries));
  assert.ok(catalog.entries.length >= 5);
  for (const entry of catalog.entries) {
    assert.match(entry.identifier, /^urn:air:/);
    assert.ok(entry.url.startsWith(origin + "/"));
    assert.ok(entry.representativeQueries.length >= 2);
    assert.ok(entry.representativeQueries.length <= 5);
  }
});

test("markdown delivery keeps headings, links, and canonical context", () => {
  const meta = seo.metaFor("/pricing");
  const body = '<section><h1>Pricing</h1><p>One <strong>workspace</strong>.</p><ul><li><a href="/features">Features</a></li></ul></section>';
  const text = markdown.render({ origin, pathname: "/pricing", meta, html: body });
  assert.match(text, /^# Pricing$/m);
  assert.match(text, /One \*\*workspace\*\*\./);
  assert.match(text, /\[Features\]\(https:\/\/reviewkare\.in\/features\)/);
  assert.match(text, /Canonical: https:\/\/reviewkare\.in\/pricing/);
});
