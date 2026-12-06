import { randomInt } from "node:crypto";
import { getLocalStudioUrl } from "./local-studio";

const checkpoint = "v1-5-pruned-emaonly.safetensors";
const pngHeader = Buffer.from("89504e470d0a1a0a", "hex");

type StudioJob = { id: string; status: string; outputs?: { kind: string }[] };

export async function generateLocalImage(prompt: string, aspect: "square" | "portrait" | "landscape") {
  const studio = getLocalStudioUrl();
  if (!studio) throw new Error("Start Vico Studio Generation from the DistroNow Local launcher to generate images.");
  const get = async (path: string) => {
    const response = await fetch(studio + path, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) })
      .catch(() => { throw new Error("Vico Studio Generation is unavailable. Start the local studio and try again."); });
    if (!response.ok) throw new Error("Vico Studio Generation could not read the local ComfyUI connection.");
    return response;
  };
  const models = await (await get("/api/models?provider=local")).json() as { folder: string; name: string }[];
  if (!models.some(model => model.folder === "checkpoints" && model.name === checkpoint)) {
    throw new Error("Install the Stable Diffusion 1.5 checkpoint in local ComfyUI to generate project images.");
  }
  const { token } = await (await get("/api/bootstrap")).json();
  if (typeof token !== "string" || !token) throw new Error("Could not connect securely to Vico Studio Generation.");

  const [width, height] = aspect === "portrait" ? [448, 704] : aspect === "landscape" ? [704, 448] : [512, 512];
  const workflow = {
    1: { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: checkpoint } },
    2: { class_type: "CLIPTextEncode", inputs: { clip: ["1", 1], text: prompt } },
    3: { class_type: "CLIPTextEncode", inputs: { clip: ["1", 1], text: "text, watermarks, unreadable lettering" } },
    4: { class_type: "EmptyLatentImage", inputs: { width, height, batch_size: 1 } },
    5: { class_type: "KSampler", inputs: { seed: randomInt(2 ** 32), steps: 18, cfg: 7, sampler_name: "euler", scheduler: "normal", denoise: 1, model: ["1", 0], positive: ["2", 0], negative: ["3", 0], latent_image: ["4", 0] } },
    6: { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: ["1", 2] } },
    7: { class_type: "SaveImage", inputs: { images: ["6", 0], filename_prefix: "DistroNow" } },
  };
  const submitted = await fetch(studio + "/api/generate", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Studio-Token": token },
    body: JSON.stringify({ provider: "local", prompt, prompt_node: "2", workflow, workflow_name: "DistroNow project image" }),
    redirect: "error", signal: AbortSignal.timeout(65000),
  }).catch(() => { throw new Error("Check Generations in Vico Studio Generation for the submitted image."); });
  if (!submitted.ok) throw new Error("Vico Studio Generation could not queue the local image.");
  let job = await submitted.json() as StudioJob;
  if (!/^[a-f0-9]{32}$/.test(job.id)) throw new Error("Vico Studio Generation returned an invalid job reference.");

  const deadline = Date.now() + 90000;
  while (["queued", "submitting", "running", "in_progress"].includes(job.status) && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 3000));
    const jobs = await (await get("/api/jobs")).json() as StudioJob[];
    job = jobs.find(item => item.id === job.id) ?? job;
  }
  if (job.status !== "completed") throw new Error("Check Generations in Vico Studio Generation for the local job status.");
  const index = job.outputs?.findIndex(output => output.kind === "image") ?? -1;
  if (index < 0) throw new Error("Local ComfyUI finished without an image.");
  const image = await get(`/api/media?job=${job.id}&index=${index}`);
  const bytes = Buffer.from(await image.arrayBuffer());
  if (!bytes.subarray(0, 8).equals(pngHeader)) throw new Error("Local ComfyUI did not return a PNG image.");
  return { bytes, model: "Stable Diffusion 1.5", size: `${width}x${height}` };
}
