// Opt-in live smoke test. Results are local artifacts, not project records.
import fs from "node:fs/promises";
import ts from "typescript";
import { jobPayloadSchema } from "../src/lib/growth/state.ts";

if (!process.argv.includes("--live")) throw new Error("Pass --live to run two billable AI-provider smoke tests.");
const file = new URL("../src/lib/growth/generate.ts", import.meta.url);
const source = (await fs.readFile(file, "utf8"))
  .replace('"./catalog"', JSON.stringify(new URL("../src/lib/growth/catalog.ts", import.meta.url).href))
  .replace('"./state"', JSON.stringify(new URL("../src/lib/growth/state.ts", import.meta.url).href));
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { generateGrowth } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
await fs.mkdir(new URL("../test-results/", import.meta.url), { recursive: true });
for (const [workflow, brief] of [
  ["strategy", "Development smoke test for a hypothetical hotel marketing agency. Keep each of the five requested sections to one short sentence. Mark hypotheses clearly."],
  ["companies", "Development smoke test. Find just one company offering transactional email APIs for developers. Cite its official website as evidence. Keep your answer under 120 words. Do not include personal contacts."],
]) {
  try {
    const payload = await generateGrowth(jobPayloadSchema.parse({ workflow, brief, context: "DistroNow test run; no real customer data.", language: "English" }));
    await fs.writeFile(new URL(`../test-results/live-growth-${workflow}.json`, import.meta.url), JSON.stringify(payload, null, 2));
    console.log(JSON.stringify({ workflow, status: "passed", sources: payload.sources.length, inputTokens: payload.inputTokens, outputTokens: payload.outputTokens }));
  } catch (error) {
    console.error(JSON.stringify({ workflow, status: "failed", error: error instanceof Error ? error.message : "Unknown error" }));
    process.exitCode = 1;
  }
}
