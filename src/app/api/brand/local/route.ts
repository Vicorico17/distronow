import { z } from "zod";
import { normalizeWebsiteUrl } from "@/lib/brand";
import { getBrandProjects, saveBrandExtraction } from "@/lib/brand-store";
import { isLocalWorkspace } from "@/lib/local-studio";
import { isSameOriginRequest } from "@/lib/request-origin";
import { getCurrentUser } from "@/lib/supabase/auth-server";

const brandForm = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(3000),
  website: z.string().trim().max(1000),
});

export async function POST(request: Request) {
  if (!isLocalWorkspace()) return new Response(null, { status: 404 });
  if (!isSameOriginRequest(request)) return new Response(null, { status: 403 });
  const redirect = (path: string) => new Response(null, { status: 303, headers: { Location: path } });
  const user = await getCurrentUser();
  if (!user) return redirect("/account");

  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return redirect("/projects/new-local?error=input");
  const body = await request.text();
  if (body.length > 40000) return redirect("/projects/new-local?error=input");
  const form = new URLSearchParams(body);
  const result = brandForm.safeParse({ name: form.get("name"), description: form.get("description"), website: form.get("website") ?? "" });
  if (!result.success) return redirect("/projects/new-local?error=input");

  const { name, description, website } = result.data;
  let source: URL;
  try {
    source = new URL(website ? normalizeWebsiteUrl(website) : `https://${crypto.randomUUID()}.test/`);
    if (source.username || source.password) return redirect("/projects/new-local?error=input");
  } catch {
    return redirect("/projects/new-local?error=input");
  }

  try {
    if (website) {
      const domain = source.hostname.replace(/^www\./, "");
      const existing = (await getBrandProjects(user.id)).find((project) => project.domain === domain);
      if (existing) return redirect(`/projects/${existing.id}/workspace`);
    }
    const stored = await saveBrandExtraction({
      sourceUrl: source.href,
      title: name,
      description,
      branding: {},
      capturedAt: new Date().toISOString(),
      rawMetadata: { source: "manual" },
    }, user.id);
    if (stored) return redirect(`/projects/${stored.projectId}/workspace`);
  } catch (error) {
    console.error("Could not save local brand workspace", error);
  }
  return redirect("/projects/new-local?error=storage");
}
