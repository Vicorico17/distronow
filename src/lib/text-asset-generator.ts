import { generateLocalText } from "./local-text";
import { generateMarketingText } from "./marketing-text";
import { BrandExtraction, detectBrandLanguage } from "@/lib/brand";
import { ContentAssetType } from "@/lib/asset-types";
import type { SavedBrandAudience } from "@/lib/brand-store";

const PROMPT_VERSION = "text-assets-v1";

export type GeneratedTextAsset = {
  title: string;
  body: string;
  cta: string;
  visualDirection: string;
  caption: string;
  provider: "openai" | "local" | "template";
  model: string | null;
  promptVersion: string;
};

function brandName(extraction: BrandExtraction) {
  const title = extraction.title?.split("|")[0].split(":")[0].trim();
  return title || new URL(extraction.sourceUrl).hostname.replace(/^www\./, "");
}

function brandSummary(extraction: BrandExtraction) {
  return extraction.description?.replace(/\s+/g, " ").trim() || "A brand with a clear offer and visual identity.";
}

function parseTextAssetJson(text: string): Omit<GeneratedTextAsset, "provider" | "model" | "promptVersion"> {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)?.[1];
  const json = JSON.parse(fenced ?? trimmed) as unknown;

  if (!json || typeof json !== "object") {
    throw new Error("AI generation returned an invalid text asset.");
  }

  const item = json as Record<string, unknown>;

  return {
    title: typeof item.title === "string" ? item.title : "Generated content",
    body: typeof item.body === "string" ? item.body : "",
    cta: typeof item.cta === "string" ? item.cta : "",
    visualDirection: typeof item.visualDirection === "string" ? item.visualDirection : "",
    caption: typeof item.caption === "string" ? item.caption : ""
  };
}

function templateTextAsset({
  extraction,
  audience,
  assetType,
  notes
}: {
  extraction: BrandExtraction;
  audience: SavedBrandAudience | null;
  assetType: ContentAssetType;
  notes?: string;
}): GeneratedTextAsset {
  const name = brandName(extraction);
  const summary = brandSummary(extraction);
  const audienceName = audience?.name ?? "best-fit customers";
  const audienceGoal = audience?.goals[0] ?? "make a better decision faster";

  const typeLines: Record<ContentAssetType, string> = {
    "Social content": `Write one direct social post for ${audienceName} about why ${name} matters now.`,
    "Short-form video script": `Write a hook-first TikTok/Reels script for ${audienceName}, with scene beats and simple voiceover.`,
    "Instagram/TikTok slideshow": `Plan a vertical 5-frame Instagram/TikTok slideshow for ${audienceName}, with hook, frame text, and visual direction per frame.`,
    "Carousel post": `Plan a concise 5-slide carousel for ${audienceName}, with each slide moving from problem to proof to action.`,
    "LinkedIn infographic": `Plan a LinkedIn infographic carousel for ${audienceName}, with a clear thesis and useful supporting points.`,
    "Ad creative copy": `Write performance ad copy for ${audienceName}, with hook, proof, offer, and CTA.`,
    "Image asset brief": `Create short copy and visual direction for a branded image asset that makes ${name} immediately clear.`,
    "Campaign calendar": `Plan a compact content calendar for ${audienceName}, with daily topics, channel fit, and CTAs.`,
    "Email campaign": `Write a concise email campaign draft for ${audienceName}, with subject line, body, and CTA.`,
    "Landing page section": `Write a landing page section for ${audienceName}, with headline, proof, benefit bullets, and CTA.`,
    "UGC workflows": `Draft a creator brief for ${audienceName} with hook, scene, and proof points.`,
    "Product video with audio": `Write an 8-second vertical product-video script for ${audienceName}, including a concise voiceover, on-screen headline, product benefit, and CTA.`,
    "Seedance video": `Draft a short video concept for ${audienceName} that can become a text-to-video prompt.`,
    "Competitive inspiration": `Analyze competitor positioning patterns for ${audienceName} and turn them into original content directions.`
  };

  return {
    title: `${assetType} for ${audienceName}`,
    body: [typeLines[assetType], summary, `Customer goal: ${audienceGoal}.`, notes ? `Direction: ${notes}` : null]
      .filter(Boolean)
      .join("\n"),
    cta: "Take the next step.",
    visualDirection:
      assetType === "Instagram/TikTok slideshow"
        ? `Create vertical 9:16 slideshow frames using ${name}'s brand colors, large readable text, and one idea per frame.`
        : assetType === "LinkedIn infographic"
          ? `Create clean LinkedIn carousel/infographic slides using ${name}'s brand colors, structured hierarchy, and useful visual callouts.`
          : assetType === "Carousel post"
            ? `Create carousel slides using ${name}'s brand colors, a clear focal point, and minimal text per slide.`
            : `Use ${name}'s brand colors, a clear focal point, and minimal text. Make it native to Instagram, TikTok, and LinkedIn.`,
    caption: `${name} turns the brand profile into content built for ${audienceName}.`,
    provider: "template",
    model: null,
    promptVersion: PROMPT_VERSION
  };
}

async function generateAi({
  extraction,
  audience,
  assetType,
  notes
}: {
  extraction: BrandExtraction;
  audience: SavedBrandAudience | null;
  assetType: ContentAssetType;
  notes?: string;
}) {

  const name = brandName(extraction);
  const language = extraction.language ?? detectBrandLanguage(extraction) ?? "English";
  const audienceLine = audience
    ? `${audience.name}: ${audience.summary}. Goals: ${audience.goals.join(", ")}. Pain points: ${audience.painPoints.join(", ")}.`
    : "Infer the best-fit customer persona from the brand.";

  const generated = await generateMarketingText([
    {
      role: "system",
      content:
        "Generate one practical marketing text asset. Return only valid JSON with title, body, cta, visualDirection, and caption strings."
    },
    {
      role: "user",
      content: [
        `Brand: ${name}`,
        `Website: ${extraction.sourceUrl}`,
        `Description: ${brandSummary(extraction)}`,
        `Audience: ${audienceLine}`,
        `Content type: ${assetType}`,
        `Language: ${language}`,
        notes ? `Extra direction: ${notes}` : null,
        "Keep it concise. If the content type is slideshow/carousel, include slide-by-slide text in body.",
        "For Image assets, write copy and visual direction that can drive image generation. For Product video with audio, make body a natural 20-word-or-fewer voiceover suitable for an 8-second vertical product video.",
        "Avoid filler and long explanations."
      ]
        .filter(Boolean)
        .join("\n")
    }
  ], 0.7, generateLocalText);
  if (!generated) return null;
  const outputText = generated.text;

  return {
    ...parseTextAssetJson(outputText),
    provider: generated.provider,
    model: generated.model,
    promptVersion: PROMPT_VERSION
  };
}

export async function generateTextAsset({
  extraction,
  audience,
  assetType,
  notes
}: {
  extraction: BrandExtraction;
  audience: SavedBrandAudience | null;
  assetType: ContentAssetType;
  notes?: string;
}) {
  try {
    const generated = await generateAi({ extraction, audience, assetType, notes });

    if (generated) {
      return generated;
    }
  } catch (error) {
    console.error(error);
  }

  return templateTextAsset({ extraction, audience, assetType, notes });
}
