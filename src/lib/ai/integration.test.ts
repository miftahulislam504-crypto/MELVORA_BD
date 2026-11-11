import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { test } from "node:test";
import { MemoryBreakerStore } from "./breaker";
import { parseAiConfig } from "./config";
import { runAi } from "./router";
import { captionTask } from "./tasks";

/** Real HTTP (a local server per provider, real fetch, real timeouts) instead of a fake fetch. */
type Handler = (req: IncomingMessage, res: ServerResponse, body: string) => void;

async function serve(handler: Handler) {
  const hits: { auth: string | undefined; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      hits.push({ auth: req.headers.authorization, body });
      handler(req, res, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${port}/v1`,
    hits,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

const answer = (text: string): Handler => (_req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: "stop" }] }));
};

test("over real HTTP: a hanging provider times out, a failing one is skipped, the third answers", async () => {
  const hanging = await serve(() => { /* never answers */ });
  const broken = await serve((_req, res) => { res.statusCode = 503; res.end("overloaded"); });
  const good = await serve(answer("নরম কটনের এই পলো শার্ট প্রতিদিনের জন্য দারুণ। দাম মাত্র ৳549।"));
  try {
    const { config } = parseAiConfig({
      providers: [
        { id: "hang", type: "openai", baseUrl: hanging.url, model: "m", keyEnv: ["K1"], timeoutMs: 1000, retries: 0 },
        { id: "broken", type: "openai", baseUrl: broken.url, model: "m", keyEnv: ["K2"], timeoutMs: 5000, retries: 0 },
        { id: "good", type: "openai", baseUrl: good.url, model: "m", keyEnv: ["K3"], timeoutMs: 5000, retries: 0 },
      ],
    });
    const started = Date.now();
    const r = await runAi(captionTask, { name: "Men's Cotton Polo Shirt", description: "Soft cotton", price: 549 }, { config, env: { K1: "key-one-111", K2: "key-two-222", K3: "key-three-333" }, store: new MemoryBreakerStore() });
    assert.ok(r.ok && r.source === "provider" && r.provider === "good", JSON.stringify(r.attempts));
    assert.deepEqual(r.attempts.map((a) => a.kind), ["timeout", "server", undefined]);
    assert.ok(Date.now() - started < 4000);
    assert.equal(good.hits[0].auth, "Bearer key-three-333");
    const sent = JSON.parse(good.hits[0].body);
    assert.equal(sent.messages[0].role, "system");
    assert.ok(sent.messages[1].content.includes("Price: 549 BDT"));
  } finally {
    await Promise.all([hanging.close(), broken.close(), good.close()]);
  }
});

test("over real HTTP: a 429 with Retry-After pauses the provider for the next call, and a wrong price is refused", async () => {
  const limited = await serve((_req, res) => { res.statusCode = 429; res.setHeader("Retry-After", "30"); res.end("slow down"); });
  const wrong = await serve(answer("নরম কটনের এই পলো শার্ট প্রতিদিনের জন্য দারুণ। দাম মাত্র ৳449।"));
  try {
    const { config } = parseAiConfig({
      providers: [
        { id: "limited", type: "openai", baseUrl: limited.url, model: "m", keyEnv: ["K1"], retries: 2 },
        { id: "wrong", type: "openai", baseUrl: wrong.url, model: "m", keyEnv: ["K2"], retries: 0 },
      ],
    });
    const deps = { config, env: { K1: "key-one-111", K2: "key-two-222" }, store: new MemoryBreakerStore() };
    const first = await runAi(captionTask, { name: "Polo", description: "", price: 549 }, deps);
    assert.ok(first.ok && first.source === "template", "the wrong price never gets through");
    assert.equal(limited.hits.length, 1, "a rate limit is not retried");
    assert.ok(first.attempts.some((a) => a.detail?.includes("549 is missing")));
    await runAi(captionTask, { name: "Polo", description: "", price: 549 }, deps);
    assert.equal(limited.hits.length, 1, "paused: not called again");
    assert.equal(wrong.hits.length, 2);
  } finally {
    await Promise.all([limited.close(), wrong.close()]);
  }
});
