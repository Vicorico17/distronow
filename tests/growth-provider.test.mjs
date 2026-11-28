import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { jobPayloadSchema } from "../src/lib/growth/state.ts";

const file = new URL("../src/lib/growth/generate.ts", import.meta.url);
const source = fs.readFileSync(file, "utf8").replace('"../local-text"', JSON.stringify(new URL("../src/lib/local-text.ts", import.meta.url).href)).replace('"./catalog"', JSON.stringify(new URL("../src/lib/growth/catalog.ts", import.meta.url).href)).replace('"./state"', JSON.stringify(new URL("../src/lib/growth/state.ts", import.meta.url).href));
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { generateGrowth } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const payload = (workflow) => jobPayloadSchema.parse({ workflow, brief: "Test company", language: "English", context: "Project" });

test("provider research requires web search, retains safe sources, and records usage", async () => {
  const originalFetch = global.fetch; const key = process.env.OPENAI_API_KEY; process.env.OPENAI_API_KEY = "test";
  try {
    global.fetch = async (_url, options) => {
      const request = JSON.parse(options.body); assert.equal(request.tools[0].type, "web_search"); assert.equal(request.tool_choice, "required");
      return Response.json({ status: "completed", usage: { input_tokens: 10, output_tokens: 20 }, output: [{ content: [{ type: "output_text", text: "A sourced result", annotations: [{ type: "url_citation", url: "https://example.com", title: "Example" }, { type: "url_citation", url: "javascript:alert(1)", title: "Bad" }] }] }] });
    };
    const result = await generateGrowth(payload("companies"));
    assert.equal(result.sources.length, 1); assert.equal(result.outputTokens, 20);
  } finally { global.fetch = originalFetch; if (key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = key; }
});
test("incomplete and unsourced research fail instead of becoming reviewable results", async () => {
  const originalFetch = global.fetch; const key = process.env.OPENAI_API_KEY; process.env.OPENAI_API_KEY = "test";
  try {
    global.fetch = async () => Response.json({ status: "incomplete", output: [] });
    await assert.rejects(generateGrowth(payload("strategy")), /did not complete/);
    global.fetch = async () => Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: "Unverified" }] }] });
    await assert.rejects(generateGrowth(payload("companies")), /no verifiable source/);
  } finally { global.fetch = originalFetch; if (key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = key; }
});
test("HTML audit never contacts an AI provider", async () => {
  const originalFetch = global.fetch;
  try {
    global.fetch = async () => { throw new Error("Unexpected network request"); };
    const result = await generateGrowth({ ...payload("html-audit"), brief: "<title>Local</title>" });
    assert.equal(result.model, "local-html-checks"); assert.match(result.content, /Title: Local/);
  } finally { global.fetch = originalFetch; }
});

test("local Growth drafts use loopback and never fall back to a cloud model", async (t) => {
  const env = {
    DISTRONOW_LOCAL_MODE: "1",
    DISTRONOW_LOCAL_TEXT_URL: "http://127.0.0.1:1234",
    DISTRONOW_LOCAL_TEXT_MODEL: "test-local",
    OPENAI_API_KEY: "configured-cloud-key",
  };
  const keys = [...Object.keys(env), "DISTRONOW_LOCAL_TEXT_CLI"];
  const previous = keys.map(key => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, env);
  delete process.env.DISTRONOW_LOCAL_TEXT_CLI;
  const fetchModel = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "http://127.0.0.1:1234/v1/chat/completions");
    assert.equal(JSON.parse(options.body).model, "test-local");
    return Response.json({ choices: [{ message: { content: "Local draft" } }] });
  });
  const result = await generateGrowth(payload("strategy"));
  assert.equal(result.model, "test-local");
  assert.equal(result.content, "Local draft");
  delete process.env.DISTRONOW_LOCAL_TEXT_URL;
  await assert.rejects(generateGrowth(payload("strategy")), /Configure a local LM Studio model/);
  assert.equal(fetchModel.mock.callCount(), 1);
});
