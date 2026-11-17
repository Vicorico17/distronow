import { z } from "zod";
import { getGrowthWorkflow } from "./catalog";
import { auditHtml, changeGrowthJob, growthActionSchema, jobPayloadSchema, type GrowthJob } from "./state";

const KEY = "distronow:growth-testing:v1";
const savedSchema = z.array(z.object({
  id: z.string().uuid(), name: z.string().max(200),
  status: z.enum(["running", "review", "approved", "archived", "failed"]),
  payload: jobPayloadSchema, created_at: z.string(), updated_at: z.string(),
})).max(100);

export function readGrowthDemo(): GrowthJob[] {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  try { return savedSchema.parse(JSON.parse(raw)); }
  catch { throw new Error("Test data could not be read. Clear test records to start again."); }
}

export function clearGrowthDemo() { localStorage.removeItem(KEY); }

export function runGrowthDemo(value: unknown): GrowthJob {
  const action = growthActionSchema.parse(value);
  const jobs = readGrowthDemo();
  let job: GrowthJob;
  if (action.action === "run") {
    const previous = jobs.find((item) => item.id === action.requestId);
    if (previous) return previous;
    if (jobs.length >= 100) throw new Error("Test storage holds 100 records. Export your results and clear test records to continue.");
    const workflow = getGrowthWorkflow(action.workflow);
    if (!workflow) throw new Error("Unknown workflow.");
    const now = new Date().toISOString();
    job = { id: action.requestId, name: workflow.name, status: "review", created_at: now, updated_at: now,
      payload: jobPayloadSchema.parse({ workflow: workflow.id, brief: action.brief, language: action.language, context: "Browser-only test session",
        model: workflow.mode === "local" ? "local-html-checks" : "sample-review-template",
        content: workflow.mode === "local" ? auditHtml(action.brief) : [
          `TEST SAMPLE — ${workflow.name}`,
          "This is a fixed review template, not an AI-generated or researched result. No live provider was called. Sample text stays in English regardless of the requested output language.",
          `Requested deliverable: ${workflow.output}`,
          `Your brief: ${action.brief}`,
          "Try this review flow:\n1. Replace this sample with a draft.\n2. Save and approve it.\n3. Edit the approved version and verify it returns to review.\n4. Export or archive your test work.",
        ].join("\n\n"),
      }),
    };
  } else {
    const previous = jobs.find((item) => item.id === action.id);
    if (!previous) throw new Error("Test record not found.");
    if (previous.updated_at !== action.version) throw new Error("This work changed in another tab. Reload before editing.");
    const now = new Date(Math.max(Date.now(), Date.parse(previous.updated_at) + 1)).toISOString();
    job = changeGrowthJob(previous, action, now);
  }
  localStorage.setItem(KEY, JSON.stringify([job, ...jobs.filter((item) => item.id !== job.id)]));
  return job;
}
