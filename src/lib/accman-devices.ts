import "server-only";

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type DeviceApp = "google" | "tiktok" | "instagram";

async function findAdb() {
  if (process.platform !== "win32" || !process.env.LOCALAPPDATA) return null;
  const root = join(process.env.LOCALAPPDATA, "PhoneRackViewer");
  const directories = await readdir(root, { withFileTypes: true }).catch(() => []);
  const versions = directories
    .filter(entry => entry.isDirectory())
    .map(entry => /^ControlPhone-(\d+(?:\.\d+){2})$/.exec(entry.name)?.[1])
    .filter((version): version is string => Boolean(version))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  for (const version of versions) {
    const adb = join(root, `ControlPhone-${version}`, `ControlPhone-v${version}-win64`, "adb", "adb.exe");
    if (await access(adb).then(() => true, () => false)) return adb;
  }
  return null;
}

async function listWithAdb(adb: string) {
  const { stdout } = await exec(adb, ["-H", "127.0.0.1", "-P", "5037", "devices", "-l"], {
    timeout: 4500, maxBuffer: 131072, windowsHide: true,
  });
  return stdout.split(/\r?\n/).flatMap(line => {
    const match = /^([A-Za-z0-9_-]{4,80})\s+(device|unauthorized|offline)\b(.*)$/.exec(line);
    if (!match) return [];
    const [, serial, state, details] = match;
    return [{
      serial,
      id: createHash("sha256").update(serial).digest("hex"),
      model: /\bmodel:([A-Za-z0-9_-]+)/.exec(details)?.[1]?.replaceAll("_", "-") ?? "Android",
      suffix: serial.slice(-4),
      state,
    }];
  }).sort((a, b) => a.model.localeCompare(b.model) || a.suffix.localeCompare(b.suffix));
}

export async function getAccmanDevices() {
  const adb = await findAdb();
  if (!adb) return { configured: false, devices: [] };
  const devices = (await listWithAdb(adb)).map(({ id, model, suffix, state }) => ({ id, model, suffix, state }));
  return { configured: true, devices };
}

export async function openAccmanDeviceApp(id: string, app: DeviceApp) {
  const adb = await findAdb();
  if (!adb) return "unavailable";
  const device = (await listWithAdb(adb)).find(item => item.id === id && item.state === "device");
  if (!device) return "disconnected";
  const start = async (command: string[]) => {
    const result = await exec(adb, ["-H", "127.0.0.1", "-P", "5037", "-s", device.serial, "shell", "am", "start", ...command], {
      timeout: 6000, maxBuffer: 32768, windowsHide: true,
    }).catch(() => null);
    return result && !/error|exception|unable to resolve/i.test(result.stdout + result.stderr);
  };
  if (app === "google") {
    return await start(["-a", "android.settings.ADD_ACCOUNT_SETTINGS", "--esa", "account_types", "com.google"]) ? "opened" : "not_opened";
  }
  const packages = app === "tiktok" ? ["com.zhiliaoapp.musically", "com.ss.android.ugc.trill"] : ["com.instagram.android"];
  for (const pkg of packages) {
    if (await start(["-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-p", pkg])) return "opened";
  }
  if (await start(["-a", "android.intent.action.VIEW", "-d", `https://play.google.com/store/apps/details?id=${packages[0]}`, "-p", "com.android.vending"])) return "store";
  return "not_opened";
}
