import assert from "node:assert/strict";
import { test } from "node:test";
import { clientKey } from "../src/auth.ts";

test("IPv6 addresses in one /64 share a login limit", () => {
  const key = clientKey("2a0d:6fc2:1234:5600::1");
  assert.equal(clientKey("2A0D:6FC2:1234:5600:ffff:ffff:ffff:ffff"), key);
  assert.equal(clientKey("2a0d:6fc2:1234:5600:0:0:0:9"), key);
  assert.notEqual(clientKey("2a0d:6fc2:1234:5601::1"), key);
  assert.equal(clientKey("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(clientKey("2001:0db8:0000:0000:1:2:3:4"), "2001:db8:0:0::/64");
});

test("IPv4 is counted per address", () => {
  assert.equal(clientKey("203.0.113.7"), "203.0.113.7");
  assert.equal(clientKey("::ffff:203.0.113.7"), "::ffff:203.0.113.7");
  assert.equal(clientKey("local"), "local");
});
