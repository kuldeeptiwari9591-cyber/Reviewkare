"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { clientIp } = require("../src/server/security");

test("clientIp ignores forwarded headers unless the proxy is trusted", () => {
  const req = {
    headers: { "x-forwarded-for": "203.0.113.9, 198.51.100.7" },
    socket: { remoteAddress: "10.0.0.5" },
  };
  assert.equal(clientIp(req, false), "10.0.0.5");
  assert.equal(clientIp(req, true), "198.51.100.7");
});

test("clientIp falls back safely for missing or invalid input", () => {
  assert.equal(
    clientIp({ headers: {}, socket: { remoteAddress: "10.0.0.6" } }, true),
    "10.0.0.6",
  );
  assert.equal(
    clientIp({ headers: { "x-forwarded-for": "" }, socket: {} }, true),
    "unknown",
  );
  assert.equal(
    clientIp(
      {
        headers: { "x-forwarded-for": ["1.2.3.4"] },
        socket: { remoteAddress: "10.0.0.7" },
      },
      true,
    ),
    "10.0.0.7",
  );
  assert.equal(clientIp({}, false), "unknown");
});
