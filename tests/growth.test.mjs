import { test } from "node:test";
import assert from "node:assert/strict";
import { auditHtml, changeGrowthJob, growthActionSchema, jobPayloadSchema, sourceSchema } from "../src/lib/growth/state.ts";
import { GROWTH_WORKFLOWS } from "../src/lib/growth/catalog.ts";

const payload = jobPayloadSchema.parse({ workflow: "strategy", brief: "Test brief", language: "English", context: "Test", content: "Original" });
const job = { id: "id", name: "Strategy", status: "review", payload, created_at: "before", updated_at: "before" };
test("editing an approval preserves the original and requires fresh review", () => {
  const approved = changeGrowthJob(job, { action: "status", status: "approved" }, "now");
  const edited = changeGrowthJob(approved, { action: "edit", content: "New" }, "later");
  assert.equal(edited.status, "review");
  assert.equal(edited.payload.history.at(-1).content, "Original");
  assert.equal(approved.payload.content, "Original");
});
test("running, failed and archived work cannot bypass review", () => {
  for (const status of ["running", "failed", "archived"]) assert.throws(() => changeGrowthJob({ ...job, status }, { action: "status", status: "approved" }, "now"));
});
test("sources reject executable URLs and actions reject blank content", () => {
  assert.equal(sourceSchema.safeParse({ url: "javascript:alert(1)", title: "bad" }).success, false);
  assert.equal(growthActionSchema.safeParse({ action: "edit", id: "bad", version: "v", content: " " }).success, false);
});
test("HTML checks report measured markup without claiming rankings", () => {
  const report = auditHtml('<html lang="en"><title>Example</title><h1>Hello</h1><img src="x"><img alt="" src="y"><meta name="robots" content="noindex"></html>');
  assert.match(report, /Title: Example/); assert.match(report, /missing alt attribute: 1/); assert.match(report, /Robots noindex: present/); assert.match(report, /not network availability/);
});
test("workflow identifiers are unique and cover each native category", () => {
  assert.equal(new Set(GROWTH_WORKFLOWS.map(item => item.id)).size, GROWTH_WORKFLOWS.length);
  assert.equal(new Set(GROWTH_WORKFLOWS.map(item => item.category)).size, 6);
});
