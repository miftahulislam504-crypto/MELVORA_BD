import assert from "node:assert/strict";
import { test } from "node:test";
import { checkRateLimits, clientAddress, ipv6Network, limitKey, RULES, type Hit } from "./rate-limit";

const headers = (value?: string) => new Headers(value === undefined ? {} : { "cf-connecting-ip": value });

test("clientAddress reads only Cloudflare's header and checks its shape", () => {
  assert.equal(clientAddress(headers("203.0.113.7")), "203.0.113.7");
  assert.equal(clientAddress(headers(" 203.0.113.7 ")), "203.0.113.7");
  assert.equal(clientAddress(headers()), null);
  assert.equal(clientAddress(headers("")), null);
  assert.equal(clientAddress(headers("999.1.1.1")), null);
  assert.equal(clientAddress(headers("not an address")), null);
  assert.equal(clientAddress(headers("1.2.3")), null);
  assert.equal(clientAddress(headers("1".repeat(60))), null);
  // A visitor-supplied x-forwarded-for must never be trusted
  assert.equal(clientAddress(new Headers({ "x-forwarded-for": "203.0.113.9" })), null);
});

test("IPv6 visitors are grouped by their /64 network", () => {
  assert.equal(clientAddress(headers("2001:db8:85a3:8d3:1319:8a2e:370:7348")), "2001:0db8:85a3:08d3::/64");
  assert.equal(clientAddress(headers("2001:db8:85a3:8d3:ffff:ffff:ffff:ffff")), "2001:0db8:85a3:08d3::/64");
  assert.equal(clientAddress(headers("2001:DB8::1")), "2001:0db8:0000:0000::/64");
  assert.equal(clientAddress(headers("::1")), "0000:0000:0000:0000::/64");
  assert.equal(clientAddress(headers("::")), "0000:0000:0000:0000::/64");
  assert.equal(clientAddress(headers("fe80::1%eth0")), "fe80:0000:0000:0000::/64");
});

test("ipv6Network expands :: and embedded IPv4 and refuses nonsense", () => {
  assert.equal(ipv6Network("1:2:3:4:5:6:7:8"), "0001:0002:0003:0004");
  assert.equal(ipv6Network("1::8"), "0001:0000:0000:0000");
  assert.equal(ipv6Network("::ffff:192.0.2.1"), "0000:0000:0000:0000");
  assert.equal(ipv6Network("1:2:3:4:5:6:7"), null);
  assert.equal(ipv6Network("1::2::3"), null);
  assert.equal(ipv6Network("1:2:3:4:5:6:7:8:9"), null);
  assert.equal(ipv6Network("12345::1"), null);
  assert.equal(ipv6Network("::ffff:1.2.3.999"), null);
  assert.equal(ipv6Network("1.2.3.4"), null);
  assert.equal(ipv6Network("zzzz::1"), null);
});

test("limitKey is stable, keyed and never contains the subject", async () => {
  const a = await limitKey("orders-ip", "203.0.113.7", "secret-1");
  assert.equal(a, await limitKey("orders-ip", "203.0.113.7", "secret-1"));
  assert.notEqual(a, await limitKey("orders-ip", "203.0.113.8", "secret-1"));
  assert.notEqual(a, await limitKey("orders-ip", "203.0.113.7", "secret-2"));
  assert.notEqual(a, await limitKey("track-ip", "203.0.113.7", "secret-1"));
  assert.match(a, /^orders-ip:[0-9a-f]{40}$/);
  assert.ok(!a.includes("203"));
  assert.ok(a.length <= 200);
});

const counter = (limit: number) => {
  const counts = new Map<string, number>();
  const calls: { key: string; limit: number; windowSeconds: number }[] = [];
  const hit: Hit = async (key, l, windowSeconds) => {
    calls.push({ key, limit: l, windowSeconds });
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return { allowed: n <= limit, retryAfter: 42 };
  };
  return { hit, calls };
};

test("checkRateLimits lets requests through until the limit and then blocks with the rule's message", async () => {
  const { hit } = counter(2);
  const deps = { hit, secret: "s" };
  const check = [{ rule: RULES.trackOrder, subject: "MSB-1001" }];
  assert.deepEqual(await checkRateLimits(check, deps), { blocked: false });
  assert.deepEqual(await checkRateLimits(check, deps), { blocked: false });
  const third = await checkRateLimits(check, deps);
  assert.equal(third.blocked, true);
  if (third.blocked) {
    assert.equal(third.retryAfter, 42);
    assert.equal(third.message, RULES.trackOrder.message);
  }
  // another order number has its own count
  assert.deepEqual(await checkRateLimits([{ rule: RULES.trackOrder, subject: "MSB-1002" }], deps), { blocked: false });
});

test("a check without a subject is skipped, and the rule's limit and window are passed on", async () => {
  const { hit, calls } = counter(5);
  const result = await checkRateLimits(
    [
      { rule: RULES.ordersIp, subject: null },
      { rule: RULES.trackOrder, subject: "MSB-1001" },
    ],
    { hit, secret: "s" },
  );
  assert.deepEqual(result, { blocked: false });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].limit, RULES.trackOrder.limit);
  assert.equal(calls[0].windowSeconds, RULES.trackOrder.windowSeconds);
});

test("checks stop at the first one over its limit", async () => {
  const { hit, calls } = counter(0);
  const result = await checkRateLimits(
    [
      { rule: RULES.trackIp, subject: "1.2.3.4" },
      { rule: RULES.trackOrder, subject: "MSB-1001" },
    ],
    { hit, secret: "s" },
  );
  assert.equal(result.blocked, true);
  assert.equal(calls.length, 1);
});

test("if the counter fails the request goes through and the failure is reported", async () => {
  const errors: unknown[] = [];
  const hit: Hit = async () => {
    throw new Error("database down");
  };
  const result = await checkRateLimits([{ rule: RULES.ordersIp, subject: "1.2.3.4" }], { hit, secret: "s", onError: (e) => errors.push(e) });
  assert.deepEqual(result, { blocked: false });
  assert.equal(errors.length, 1);
});

test("the limits keep room for a shared mobile address but are strict per order number", () => {
  assert.ok(RULES.ordersIp.limit >= 30);
  assert.ok(RULES.trackIp.limit >= 60);
  assert.ok(RULES.trackOrder.limit <= 20, "guessing a phone number for one order must stay impractical");
  assert.ok(RULES.claimOrder.limit <= 20);
  for (const rule of Object.values(RULES)) {
    assert.ok(rule.windowSeconds >= 1 && rule.windowSeconds <= 86_400, `${rule.scope}: the database accepts windows up to a day`);
    assert.ok(rule.message.length > 10);
  }
  const scopes = Object.values(RULES).map((r) => r.scope);
  assert.equal(new Set(scopes).size, scopes.length, "scopes must be unique or two rules would share a counter");
});
