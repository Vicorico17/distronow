import { generateLocalText } from "@/lib/local-text";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAnonymousOwnerId } from "@/lib/anonymous-owner";
import { getBrandAudiences, getBrandProjectWorkspace } from "@/lib/brand-store";
import { CHANNELS, generatePostHooks, INTENTS, LANGUAGES, LENGTHS, TONES } from "@/lib/post-generator";
import { checkRateLimit, getClientKey } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/supabase/auth-server";

const requestSchema = z.object({
  channel: z.enum(CHANNELS),
  intent: z.enum(INTENTS),
  language: z.enum(LANGUAGES).default("Auto"),
  tone: z.enum(TONES).default("Auto"),
  length: z.enum(LENGTHS).default("Medium"),
  audienceId: z.string().uuid().nullable().optional(),
  goal: z.string().max(1000).optional()
});

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, context: RouteContext) {
  const rateLimit = checkRateLimit({
    scope: "post-hook-generation",
    key: getClientKey(request),
    limit: 40,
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
    const hooks = await generatePostHooks({
      extraction: workspace.latestExtraction,
      settings: {
        channel: parsed.data.channel,
        intent: parsed.data.intent,
        language: parsed.data.language,
        tone: parsed.data.tone,
        length: parsed.data.length
      },
      audience,
      goal: parsed.data.goal
    }, generateLocalText);

    return NextResponse.json({ hooks, hook: hooks[0] ?? "" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not generate hook.";
    console.error(error);

    return NextResponse.json({ error: message }, { status: 400 });
  }
}
