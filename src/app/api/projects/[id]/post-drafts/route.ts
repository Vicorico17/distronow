import { generateLocalText } from "@/lib/local-text";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAnonymousOwnerId } from "@/lib/anonymous-owner";
import { getBrandAudiences, getBrandProjectWorkspace, savePostDrafts } from "@/lib/brand-store";
import { CHANNELS, generatePostDrafts, INTENTS, LANGUAGES, LENGTHS, TONES } from "@/lib/post-generator";
import { checkRateLimit, getClientKey } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/supabase/auth-server";

const requestSchema = z.object({
  channel: z.enum(CHANNELS),
  intent: z.enum(INTENTS),
  language: z.enum(LANGUAGES).default("Auto"),
  tone: z.enum(TONES).default("Auto"),
  length: z.enum(LENGTHS).default("Medium"),
  audienceId: z.string().uuid().nullable().optional(),
  goal: z.string().max(1000).optional(),
  hook: z.string().max(500).optional()
});

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  const rateLimit = checkRateLimit({
    scope: "post-draft-generation",
    key: getClientKey(request),
    limit: 30,
    windowMs: 60 * 60 * 1000
  });

  if (rateLimit.limited) {
    return NextResponse.json({ error: "Too many generation requests. Try again later." }, { status: 429 });
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Choose a channel and intent." }, { status: 400 });
  }

  try {
    const user = await getCurrentUser();
    const anonymousOwnerId = await getAnonymousOwnerId();
    const workspace = await getBrandProjectWorkspace(id, user?.id, anonymousOwnerId);

    if (!workspace) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const audiences = parsed.data.audienceId ? await getBrandAudiences(workspace.project.id) : [];
    const audience = audiences.find((item) => item.id === parsed.data.audienceId) ?? null;
    const { goal, hook } = parsed.data;
    const settings = {
      channel: parsed.data.channel,
      intent: parsed.data.intent,
      language: parsed.data.language,
      tone: parsed.data.tone,
      length: parsed.data.length,
      audienceId: parsed.data.audienceId ?? null,
      goal: goal?.trim() || null,
      hook: hook?.trim() || null
    };
    const generated = await generatePostDrafts({
      extraction: workspace.latestExtraction,
      settings,
      audience,
      goal,
      hook
    }, generateLocalText);
    const drafts = await savePostDrafts({
      projectId: workspace.project.id,
      brandExtractionId: workspace.latestExtraction.id,
      drafts: generated,
      userId: workspace.project.userId
    });

    return NextResponse.json({ drafts });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not generate post drafts.";
    console.error(error);

    return NextResponse.json({ error: message }, { status: 400 });
  }
}
