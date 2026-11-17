/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/supabase/auth-server";
import { getAnonymousOwnerId } from "@/lib/anonymous-owner";
import { getBrandProjectWorkspace } from "@/lib/brand-store";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { getGrowthWorkflow } from "@/lib/growth/catalog";
import { changeGrowthJob, growthActionSchema, jobPayloadSchema, type GrowthJob } from "@/lib/growth/state";
import { generateGrowth } from "@/lib/growth/generate";
import { checkRateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-origin";

export const maxDuration = 180;
type Context = { params: Promise<{ id: string }> };
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function access(id: string) {
  const user = await getCurrentUser();
  const workspace = await getBrandProjectWorkspace(id, user?.id, await getAnonymousOwnerId());
  return { user, workspace, db: createSupabaseAdminClient() as any };
}
export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const { workspace, db } = await access(id);
  if (!workspace) return reply({ error: "Project not found." }, 404);
  if (!db) return reply({ error: "Storage unavailable." }, 503);
  const { data, error } = await db.from("growth_jobs").select("*").eq("project_id", id).eq("module", "growth").eq("record_type", "job").order("created_at", { ascending: false }).limit(100);
  return error ? reply({ error: "Could not load work." }, 503) : reply({ jobs: data });
}
export async function POST(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return reply({ error: "Invalid request origin." }, 403);
  const raw = await request.text();
  if (raw.length > 100000) return reply({ error: "Request too large." }, 413);
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return reply({ error: "Invalid JSON." }, 400); }
  const parsed = growthActionSchema.safeParse(value);
  if (!parsed.success) return reply({ error: "Invalid workflow action." }, 400);
  const { id } = await context.params;
  const { user, workspace, db } = await access(id);
  if (!workspace) return reply({ error: "Project not found." }, 404);
  if (!user) return reply({ error: "Sign in to run and manage native workflows." }, 401);
  if (!db) return reply({ error: "Storage unavailable." }, 503);
  const action = parsed.data;
  if (action.action !== "run") {
    const { data } = await db.from("growth_jobs").select("*").eq("project_id", id).eq("module", "growth").eq("record_type", "job").eq("id", action.id).single();
    if (!data) return reply({ error: "Work not found." }, 404);
    let changed: GrowthJob;
    try { changed = changeGrowthJob(data, action, new Date().toISOString()); } catch (error) { return reply({ error: (error as Error).message }, 409); }
    const saved = await db.from("growth_jobs").update({ payload: changed.payload, status: changed.status, updated_at: changed.updated_at }).eq("id", action.id).eq("project_id", id).eq("updated_at", action.version).select("*").maybeSingle();
    return saved.error ? reply({ error: "Could not save work." }, 503) : !saved.data ? reply({ error: "This work changed. Reload before editing." }, 409) : reply({ job: saved.data });
  }
  const workflow = getGrowthWorkflow(action.workflow);
  if (!workflow) return reply({ error: "Unknown workflow." }, 400);
  const prior = await db.from("growth_jobs").select("*").eq("project_id", id).eq("module", "growth").eq("record_type", "job").eq("external_id", action.requestId).maybeSingle();
  if (prior.error) return reply({ error: "Could not check previous work." }, 503);
  if (prior.data) return reply({ job: prior.data });
  if (checkRateLimit({ scope: "growth", key: user.id, limit: 10, windowMs: 3600000 }).limited) return reply({ error: "Hourly generation limit reached. Try again later." }, 429);
  const strategy = await db.from("growth_jobs").select("payload").eq("project_id", id).eq("payload->>workflow", "strategy").eq("status", "approved").order("updated_at", { ascending: false }).limit(1);
  if (strategy.error) return reply({ error: "Could not load approved strategy." }, 503);
  const project = workspace.project;
  const payload = jobPayloadSchema.parse({ workflow: workflow.id, brief: action.brief, language: action.language, context: JSON.stringify({ project: { name: project.brandName || project.name, website: project.websiteUrl, audience: project.audience, tone: project.tone, description: project.brandDescription || workspace.latestExtraction.description }, approvedStrategy: strategy.data?.[0]?.payload?.content }).slice(0, 32000) });
  const inserted = await db.from("growth_jobs").insert({ project_id: id, module: "growth", record_type: "job", external_id: action.requestId, name: workflow.name, status: "running", source_repo: "distronow-native", payload }).select("*").single();
  if (inserted.error) return reply({ error: "Could not start this run. Reload to check whether it already exists." }, 409);
  let completed;
  try { completed = { status: "review", payload: await generateGrowth(payload) }; }
  catch (error) { completed = { status: "failed", payload: { ...payload, error: error instanceof Error ? error.message.slice(0, 1000) : "Generation failed." } }; }
  const saved = await db.from("growth_jobs").update({ ...completed, updated_at: new Date().toISOString() }).eq("id", inserted.data.id).eq("status", "running").select("*").single();
  return saved.error ? reply({ error: "Could not persist the result. Reload before retrying." }, 503) : reply({ job: saved.data });
}
