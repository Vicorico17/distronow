import type { generateLocalText } from "./local-text";

type MarketingMessage = { role: "system" | "user"; content: string };

export type LocalMarketingText = typeof generateLocalText;

export async function generateMarketingText(
  input: [MarketingMessage, MarketingMessage],
  temperature: number,
  local?: LocalMarketingText,
) {
  if (process.env.DISTRONOW_LOCAL_MODE === "1") {
    return local?.(input[0].content, input[1].content) ?? null;
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const model = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, input, temperature }),
  });
  if (!response.ok) throw new Error(`OpenAI returned HTTP ${response.status}.`);
  const payload = await response.json() as {
    output_text?: unknown;
    output?: Array<{ content?: Array<{ text?: unknown }> }>;
  };
  const text = typeof payload.output_text === "string" ? payload.output_text
    : payload.output?.flatMap(item => item.content ?? []).map(part => part.text)
      .find((item): item is string => typeof item === "string" && Boolean(item.trim()));
  if (!text) throw new Error("OpenAI returned no marketing text.");
  return { text, model, provider: "openai" as const };
}
