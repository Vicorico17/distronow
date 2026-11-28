import { execFile } from "node:child_process";
import { basename, isAbsolute } from "node:path";
import { promisify, stripVTControlCharacters } from "node:util";

const runFile = promisify(execFile);

export async function generateLocalText(system: string, user: string) {
  if (process.env.DISTRONOW_LOCAL_MODE !== "1") return null;
  const origin = process.env.DISTRONOW_LOCAL_TEXT_URL?.trim();
  const executable = process.env.DISTRONOW_LOCAL_TEXT_CLI?.trim();
  if (!origin && !executable) return null;
  const model = process.env.DISTRONOW_LOCAL_TEXT_MODEL?.trim();
  if (!model || model.length > 120) throw new Error("Set the local text model to a loaded model identifier.");

  let text: unknown;
  if (origin) {
    if (!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(origin)) {
      throw new Error("The local text model must use a loopback URL with a port.");
    }
    const token = process.env.DISTRONOW_LOCAL_TEXT_TOKEN;
    const response = await fetch(`${origin}/v1/chat/completions`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(120000),
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ model, max_tokens: 3500, stream: false, messages: [
        { role: "system", content: system }, { role: "user", content: user },
      ] }),
    });
    if (!response.ok) throw new Error(`Local text model returned HTTP ${response.status}.`);
    const result = await response.json();
    const choice = result.choices?.[0];
    if (choice?.finish_reason === "length") throw new Error("The local model reached its output limit.");
    text = choice?.message?.content;
  } else if (executable) {
    if (!isAbsolute(executable) || !/^lms(?:\.exe)?$/i.test(basename(executable)) || !/^[\w./-]+$/.test(model) || model.startsWith("-")) {
      throw new Error("Set the local text CLI to the absolute LM Studio executable and a loaded model identifier.");
    }
    const generation = runFile(executable, ["chat", model, "--offline", "--quiet", "--yes", "--system-prompt", system,
      "--prompt", user.slice(0, Math.max(0, 14000 - system.length))], {
      timeout: 120000, maxBuffer: 256000, windowsHide: true,
    });
    generation.child.stdin?.end();
    try {
      text = stripVTControlCharacters((await generation).stdout);
    } catch {
      throw new Error("The local draft failed. Check that LM Studio is open and its model is loaded.");
    }
  }
  if (typeof text !== "string" || !text.trim() || text.length > 80000) {
    throw new Error("Local model returned an empty or oversized result.");
  }
  return { text: text.trim(), model, provider: "local" as const };
}
