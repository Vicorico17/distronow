import { z } from "zod";

export const sourceSchema = z.object({ url: z.string().url().refine((url) => /^https?:\/\//i.test(url)), title: z.string().max(1000) });
export const jobPayloadSchema = z.object({
  workflow: z.string().max(80), brief: z.string().max(12000), language: z.string().max(80),
  context: z.string().max(32000), content: z.string().max(80000).default(""),
  sources: z.array(sourceSchema).max(100).default([]), error: z.string().max(1000).default(""),
  model: z.string().max(120).default(""), inputTokens: z.number().nonnegative().default(0), outputTokens: z.number().nonnegative().default(0),
  history: z.array(z.object({ at: z.string(), action: z.string(), content: z.string().max(80000).optional() })).max(30).default([]),
});
export type GrowthPayload = z.infer<typeof jobPayloadSchema>;
export type GrowthStatus = "running" | "review" | "approved" | "archived" | "failed";
export type GrowthJob = { id: string; name: string; status: GrowthStatus; payload: GrowthPayload; updated_at: string; created_at: string };
export const growthActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("run"), workflow: z.string().max(80), brief: z.string().trim().min(3).max(12000), language: z.string().trim().min(2).max(80), requestId: z.string().uuid() }),
  z.object({ action: z.literal("edit"), id: z.string().uuid(), version: z.string().min(1).max(100), content: z.string().trim().min(1).max(80000) }),
  z.object({ action: z.literal("status"), id: z.string().uuid(), version: z.string().min(1).max(100), status: z.enum(["review", "approved", "archived"]) }),
]);
export function changeGrowthJob(job: GrowthJob, action: { action: "edit"; content: string } | { action: "status"; status: "review" | "approved" | "archived" }, now: string): GrowthJob {
  if (job.status === "running" || job.status === "failed") throw new Error("Only completed work can be edited or reviewed.");
  if (action.action === "status" && action.status === "approved" && job.status !== "review") throw new Error("Return this item to review before approving it.");
  return { ...job, status: action.action === "edit" ? "review" : action.status,
    payload: { ...job.payload, content: action.action === "edit" ? action.content : job.payload.content,
      history: [...job.payload.history, { at: now, action: action.action === "edit" ? "edited; approval reset" : action.status, ...(action.action === "edit" ? { content: job.payload.content } : {}) }].slice(-30) }, updated_at: now };
}
export function auditHtml(html: string): string {
  const title = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? "";
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const description = tags.find((tag) => /name\s*=\s*["']description["']/i.test(tag));
  const h1 = (html.match(/<h1\b[^>]*>/gi) ?? []).length;
  const images = html.match(/<img\b[^>]*>/gi) ?? [];
  const missingAlt = images.filter((tag) => !/\balt\s*=/i.test(tag)).length;
  const links = html.match(/<link\b[^>]*>/gi) ?? [];
  const canonical = links.some((tag) => /rel\s*=\s*["'][^"']*\bcanonical\b/i.test(tag));
  const noindex = tags.some((tag) => /name\s*=\s*["'](?:robots|googlebot)["']/i.test(tag) && /\bnoindex\b/i.test(tag));
  return ["HTML audit — supplied document only", "This checks markup, not network availability, rendered layout, Core Web Vitals, rankings, or index status.",
    `Title: ${title || "MISSING — add a descriptive title"}`,
    `Meta description: ${description ? "present (review its content)" : "MISSING — add a page-specific summary"}`,
    `H1 headings: ${h1}${h1 === 1 ? "" : " — review the heading hierarchy"}`,
    `Images: ${images.length}; missing alt attribute: ${missingAlt}. Empty alt can be appropriate for decorative images.`,
    `Canonical tag: ${canonical ? "present; verify target" : "not found; review canonicalization needs"}`,
    `Robots noindex: ${noindex ? "present; verify this is intentional" : "not found in supplied markup"}`,
    `HTML language: ${/<html\b[^>]*\blang\s*=/i.test(html) ? "present" : "missing; declare the document language"}`,
    `JSON-LD blocks: ${(html.match(/type\s*=\s*["']application\/ld\+json["']/gi) ?? []).length}; syntax and claims need separate validation.`,
  ].join("\n\n");
}
