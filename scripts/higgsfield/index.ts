import { AuthenticationError, config, higgsfield, NotEnoughCreditsError } from "@higgsfield/client/v2";
import { setTimeout as wait } from "node:timers/promises";

const model = "bytedance/seedance-2.5/text-to-video";
const api = "https://api.higgsfield.ai";

async function main() {
  const credentials = process.env.HF_CREDENTIALS?.trim();
  if (!credentials || !/^[^:\s]+:[^:\s]+$/.test(credentials)) {
    console.error("Set HF_CREDENTIALS in .env.local in key-id:key-secret format.");
    process.exitCode = 1;
    return;
  }

  config({ credentials, baseURL: api, timeout: 30_000, maxRetries: 0 });
  const request = await higgsfield.subscribe(model, {
    input: {
      prompt: "A cinematic scene at sunset",
      duration: 5,
      resolution: "720p",
      aspect_ratio: "16:9",
    },
    // The SDK's built-in poller does not stop on canceled requests.
    withPolling: false,
  });
  if (typeof request.request_id !== "string" || !/^[\w-]+$/.test(request.request_id)) {
    throw new Error("Higgsfield returned an invalid request ID.");
  }
  console.error(`Higgsfield request ${request.request_id}`);

  let result: { status: string; video?: { url?: string } } = request;
  const deadline = Date.now() + 10 * 60_000;
  while (["queued", "in_progress", "running"].includes(result.status) && Date.now() < deadline) {
    await wait(3000);
    const response = await fetch(`${api}/requests/${request.request_id}/status`, {
      headers: { Authorization: `Key ${credentials}` },
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 429 || response.status >= 500) continue;
    if (!response.ok) {
      console.error(`Higgsfield status check returned HTTP ${response.status}. Check the request in your Higgsfield console.`);
      process.exitCode = 1;
      return;
    }
    result = await response.json() as typeof result;
  }

  switch (result.status) {
    case "completed": {
      const url = URL.parse(result.video?.url ?? "");
      if (url?.protocol === "https:" && !url.username && !url.password) {
        console.log(url.href);
        return;
      }
      console.error("Higgsfield completed the request without a usable video URL.");
      break;
    }
    case "failed":
      console.error("Higgsfield reported that the generation failed.");
      break;
    case "canceled":
    case "cancelled":
      console.error("The generation was canceled.");
      break;
    case "nsfw":
    case "moderated":
    case "blocked":
      console.error("Higgsfield moderation blocked the generation.");
      break;
    default:
      console.error("Higgsfield did not return a recognized terminal result. Check the request in the console before retrying.");
  }
  process.exitCode = 1;
}

main().catch((error: unknown) => {
  if (error instanceof AuthenticationError) {
    console.error("Higgsfield rejected the API credentials.");
  } else if (error instanceof NotEnoughCreditsError) {
    console.error("Higgsfield denied access. Check the API balance and model access.");
  } else {
    console.error("Could not verify the generation. Check the Higgsfield console before retrying.");
  }
  process.exitCode = 1;
});
