import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { parseAiConfig } from "./config";
import { callProvider, classifyStatus, extractText, parseRetryAfter } from "./providers";
import { AiProviderError, type FetchLike, type ProviderRequest } from "./types";

const { config } = parseAiConfig({
  providers: [
    { id: "gemini", type: "gemini", model: "gemini-test", keyEnv: ["GEMINI_API_KEY"], jsonMode: true },
    { id: "groq", type: "openai", baseUrl: "https://groq.test/openai/v1/", model: "gpt-test", keyEnv: ["GROQ_API_KEY"], jsonMode: true, headers: { "X-Title": "Shop" } },
    { id: "cf", type: "cloudflare", model: "@cf/test/model", keyEnv: ["CF_ACCOUNT", "CF_TOKEN"] },
  ],
});
const [gemini, groq, cf] = config.providers;
const env = { GEMINI_API_KEY: "gem-secret", GROQ_API_KEY: "groq-secret", CF_ACCOUNT: "acc123", CF_TOKEN: "cf-secret" };
const req: ProviderRequest = { system: "SYS", user: "USER", json: false, maxTokens: 300, temperature: 0.2, timeoutMs: 5000 };

const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });

function capture(response: Response) {
  const seen: { url: string; init: RequestInit }[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    seen.push({ url, init: init ?? {} });
    return response;
  };
  return { seen, fetchImpl };
}

async function failure(p: Parameters<typeof callProvider>[0], response: Response | (() => Promise<Response>)) {
  const fetchImpl: FetchLike = async () => (typeof response === "function" ? response() : response);
  try {
    await callProvider(p, req, env, fetchImpl);
  } catch (e) {
    assert.ok(e instanceof AiProviderError, String(e));
    return e;
  }
  assert.fail("expected a failure");
}

test("Gemini: the key goes in a header, JSON mode only when asked, the answer is read from the parts", async () => {
  const { seen, fetchImpl } = capture(reply({ candidates: [{ content: { parts: [{ text: "হ্যালো " }, { text: "বিশ্ব" }] }, finishReason: "STOP" }] }));
  assert.equal(await callProvider(gemini, req, env, fetchImpl), "হ্যালো বিশ্ব");
  assert.equal(seen[0].url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent");
  assert.ok(!seen[0].url.includes("gem-secret"), "the key is never in the address");
  assert.equal((seen[0].init.headers as Record<string, string>)["x-goog-api-key"], "gem-secret");
  const body = JSON.parse(String(seen[0].init.body));
  assert.equal(body.systemInstruction.parts[0].text, "SYS");
  assert.equal(body.contents[0].parts[0].text, "USER");
  assert.equal(body.generationConfig.maxOutputTokens, 300);
  assert.equal(body.generationConfig.responseMimeType, undefined);
  const json = capture(reply({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }));
  await callProvider(gemini, { ...req, json: true }, env, json.fetchImpl);
  assert.equal(JSON.parse(String(json.seen[0].init.body)).generationConfig.responseMimeType, "application/json");
});

test("Gemini: thinking parts are dropped, blocked and cut-off answers are named", () => {
  assert.equal(extractText("gemini", { candidates: [{ content: { parts: [{ text: "plan", thought: true }, { text: "উত্তর" }] } }] }), "উত্তর");
  assert.throws(() => extractText("gemini", { promptFeedback: { blockReason: "SAFETY" } }), (e: AiProviderError) => e.kind === "blocked");
  assert.throws(() => extractText("gemini", { candidates: [{ finishReason: "SAFETY" }] }), (e: AiProviderError) => e.kind === "blocked");
  assert.throws(() => extractText("gemini", { candidates: [{ content: { parts: [{ text: "অর্ধেক" }] }, finishReason: "MAX_TOKENS" }] }), (e: AiProviderError) => e.kind === "bad_response");
  assert.throws(() => extractText("gemini", {}), (e: AiProviderError) => e.kind === "bad_response");
  assert.throws(() => extractText("gemini", { candidates: [{ content: { parts: [] }, finishReason: "STOP" }] }), /empty/);
});

test("OpenAI style (Groq, OpenRouter): bearer key, trailing slash handled, extra headers, JSON mode", async () => {
  const { seen, fetchImpl } = capture(reply({ choices: [{ message: { content: "<think>x</think>ঠিক আছে" }, finish_reason: "stop" }] }));
  assert.equal(await callProvider(groq, { ...req, json: true }, env, fetchImpl), "ঠিক আছে");
  assert.equal(seen[0].url, "https://groq.test/openai/v1/chat/completions");
  const headers = seen[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer groq-secret");
  assert.equal(headers["X-Title"], "Shop");
  const body = JSON.parse(String(seen[0].init.body));
  assert.equal(body.model, "gpt-test");
  assert.deepEqual(body.messages.map((m: { role: string }) => m.role), ["system", "user"]);
  assert.deepEqual(body.response_format, { type: "json_object" });
  assert.equal(body.max_tokens, 300);
  const plain = capture(reply({ choices: [{ message: { content: "ঠিক" } }] }));
  await callProvider(groq, { ...req, json: false }, env, plain.fetchImpl);
  assert.ok(!("response_format" in JSON.parse(String(plain.seen[0].init.body))), "no JSON mode for plain text tasks");
});

test("OpenAI style: list content, cut-off, filtered and empty answers", () => {
  assert.equal(extractText("openai", { choices: [{ message: { content: [{ text: "এক" }, { text: "দুই" }] } }] }), "একদুই");
  assert.throws(() => extractText("openai", { choices: [{ message: { content: "অর্ধেক" }, finish_reason: "length" }] }), /cut off/);
  assert.throws(() => extractText("openai", { choices: [{ message: { content: "x" }, finish_reason: "content_filter" }] }), (e: AiProviderError) => e.kind === "blocked");
  assert.throws(() => extractText("openai", { choices: [{ message: { content: null, reasoning: "thinking" }, finish_reason: "stop" }] }), /empty/);
  assert.throws(() => extractText("openai", { choices: [] }), /empty/);
});

test("Cloudflare: account in the address, token as bearer, both answer shapes, errors with HTTP 200", async () => {
  const { seen, fetchImpl } = capture(reply({ success: true, result: { response: "নমস্কার" } }));
  assert.equal(await callProvider(cf, req, env, fetchImpl), "নমস্কার");
  assert.equal(seen[0].url, "https://api.cloudflare.com/client/v4/accounts/acc123/ai/run/@cf/test/model");
  assert.equal((seen[0].init.headers as Record<string, string>).Authorization, "Bearer cf-secret");
  assert.equal(extractText("cloudflare", { result: { choices: [{ message: { content: "নতুন গড়ন" } }] } }), "নতুন গড়ন");
  assert.equal(extractText("cloudflare", { result: { response: { category: "price" } } }), '{"category":"price"}');
  assert.throws(() => extractText("cloudflare", { success: false, errors: [{ message: "model not found" }] }), /model not found/);
  assert.throws(() => extractText("cloudflare", { success: true, result: {} }), /empty/);
});

test("HTTP errors are sorted by what to do about them", async () => {
  for (const [status, kind] of [[429, "rate_limit"], [401, "auth"], [403, "auth"], [402, "quota"], [404, "config"], [408, "timeout"], [500, "server"], [503, "server"], [400, "bad_response"]] as const) {
    assert.equal(classifyStatus(status), kind);
    assert.equal((await failure(groq, reply("nope", status))).kind, kind);
  }
});

test("a rate limit carries how long to wait: header in seconds, header as date, or Gemini's retryDelay", async () => {
  assert.equal((await failure(groq, reply("slow down", 429, { "retry-after": "17" }))).retryAfterMs, 17_000);
  const later = new Date(Date.now() + 30_000).toUTCString();
  const waited = (await failure(groq, reply("slow down", 429, { "retry-after": later }))).retryAfterMs ?? 0;
  assert.ok(waited > 25_000 && waited <= 30_000, String(waited));
  const body = '{"error":{"code":429,"details":[{"retryDelay":"34s"}]}}';
  assert.equal((await failure(gemini, reply(body, 429))).retryAfterMs, 34_000);
  assert.equal((await failure(groq, reply("slow down", 429))).retryAfterMs, undefined);
  assert.equal(parseRetryAfter("soon"), undefined);
  assert.equal(parseRetryAfter(null), undefined);
});

test("network errors, timeouts, unreadable and non-JSON responses", async () => {
  assert.equal((await failure(groq, async () => { throw new TypeError("fetch failed"); })).kind, "network");
  const abort = Object.assign(new Error("The operation was aborted"), { name: "TimeoutError" });
  assert.equal((await failure(groq, async () => { throw abort; })).kind, "timeout");
  assert.equal((await failure(groq, reply("<html>gateway</html>", 200))).kind, "bad_response");
});

test("a long error body is cut short", async () => {
  const e = await failure(groq, reply("x".repeat(5000), 500));
  assert.ok(e.message.length < 200);
});

test("a real slow server: the request is abandoned at the timeout", async () => {
  const server = createServer(() => { /* never answers */ });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const { config: c } = parseAiConfig({ providers: [{ id: "slow", type: "openai", baseUrl: `http://127.0.0.1:${port}/v1`, model: "m", keyEnv: ["K"] }] });
  const started = Date.now();
  try {
    await callProvider(c.providers[0], { ...req, timeoutMs: 300 }, { K: "key-value" }, (url, init) => fetch(url, init));
    assert.fail("expected a timeout");
  } catch (e) {
    assert.ok(e instanceof AiProviderError && e.kind === "timeout", String(e));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  assert.ok(Date.now() - started < 3000);
});
