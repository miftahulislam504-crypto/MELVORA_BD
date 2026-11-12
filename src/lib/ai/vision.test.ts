import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAiConfig } from "./config";
import { callProvider } from "./providers";
import { runAi, type AiTask } from "./router";
import type { FetchLike, ProviderRequest } from "./types";

const { config } = parseAiConfig({
  providers: [
    { id: "gemini", type: "gemini", model: "g1", keyEnv: ["GEMINI_API_KEY"], vision: true },
    { id: "groq", type: "openai", baseUrl: "https://groq.test/v1", model: "q1", keyEnv: ["GROQ_API_KEY"], retries: 0 },
    { id: "seeing-openai", type: "openai", baseUrl: "https://vision.test/v1", model: "v1", keyEnv: ["VISION_KEY"], vision: true },
  ],
});
const [gemini, groq, seeing] = config.providers;
const env = { GEMINI_API_KEY: "gem-secret", GROQ_API_KEY: "groq-secret", VISION_KEY: "vision-secret" };
const image = { mimeType: "image/jpeg", data: "QUJD" };
const req: ProviderRequest = { system: "SYS", user: "USER", json: false, maxTokens: 300, temperature: 0.2, timeoutMs: 5000, images: [image] };

function capture(reply: () => Response) {
  const bodies: Record<string, any>[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fetchImpl: FetchLike = async (url, init) => {
    bodies.push({ url, ...JSON.parse(String(init?.body)) });
    return reply();
  };
  return { bodies, fetchImpl };
}
const geminiReply = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] }, finishReason: "STOP" }] }));
const openaiReply = () => new Response(JSON.stringify({ choices: [{ message: { content: "ok" }, finish_reason: "stop" }] }));

test("vision flag is read from the config and absent otherwise", () => {
  assert.equal(gemini.vision, true);
  assert.equal(groq.vision, undefined);
});

test("Gemini gets the picture as inline data after the text", async () => {
  const { bodies, fetchImpl } = capture(geminiReply);
  await callProvider(gemini, req, env, fetchImpl);
  assert.deepEqual(bodies[0].contents[0].parts, [{ text: "USER" }, { inlineData: { mimeType: "image/jpeg", data: "QUJD" } }]);
});

test("an OpenAI-style provider with vision gets an image_url data address, one without gets plain text", async () => {
  const a = capture(openaiReply);
  await callProvider(seeing, req, env, a.fetchImpl);
  assert.deepEqual(a.bodies[0].messages[1].content, [
    { type: "text", text: "USER" },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } },
  ]);
  const b = capture(openaiReply);
  await callProvider(groq, req, env, b.fetchImpl);
  assert.equal(b.bodies[0].messages[1].content, "USER");
});

test("without images nothing changes in the request", async () => {
  const { bodies, fetchImpl } = capture(geminiReply);
  await callProvider(gemini, { ...req, images: undefined }, env, fetchImpl);
  assert.deepEqual(bodies[0].contents[0].parts, [{ text: "USER" }]);
});

test("the router sends a task's pictures only to providers that can see, and falls back to text only", async () => {
  const task: AiTask<string> = {
    name: "t",
    system: () => "S",
    user: (i) => i,
    images: () => [image],
    spec: () => ({ minChars: 2 }),
    template: () => "",
  };
  const seen: { url: string; body: Record<string, any> }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const fetchImpl: FetchLike = async (url, init) => {
    seen.push({ url, body: JSON.parse(String(init?.body)) });
    return url.includes("generativelanguage") ? new Response("down", { status: 500 }) : openaiReply();
  };
  const result = await runAi(task, "hello", { config: { ...config, providers: config.providers.map((p) => ({ ...p, retries: 0 })) }, env, fetchImpl, sleep: async () => {} });
  assert.ok(result.ok && result.provider === "groq", JSON.stringify(result.attempts));
  assert.ok(seen[0].url.includes("generativelanguage") && seen[0].body.contents[0].parts.length === 2, "the picture went to Gemini");
  assert.equal(seen[1].body.messages[1].content, "hello", "Groq cannot see: text only");
});
