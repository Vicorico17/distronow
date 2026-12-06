import "server-only";

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { access, readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type DeviceApp = "google" | "tiktok" | "instagram";

const usbSerial = /^[A-Za-z0-9_-]{4,80}$/;

function deviceId(serial: string) {
  return createHash("sha256").update(serial).digest("hex");
}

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
      id: deviceId(serial),
      model: /\bmodel:([A-Za-z0-9_-]+)/.exec(details)?.[1]?.replaceAll("_", "-") ?? "Android",
      suffix: serial.slice(-4),
      state,
    }];
  }).sort((a, b) => a.model.localeCompare(b.model) || a.suffix.localeCompare(b.suffix));
}

async function readSavedPhones(adb: string) {
  const configPath = join(dirname(adb), "..", "data", "config.json");
  const source = await readFile(configPath, "utf8").catch(() => null);
  const saved = new Map<string, number>();
  if (!source) return saved;
  try {
    const config = JSON.parse(source.replace(/^\uFEFF/, "")) as { devices?: Record<string, { num?: number }> } | null;
    for (const [serial, entry] of Object.entries(config?.devices ?? {})) {
      const number = entry?.num;
      if (usbSerial.test(serial) && typeof number === "number" && Number.isSafeInteger(number) && number > 0) {
        saved.set(serial, number);
      }
    }
  } catch {
    // The live rack is still usable if ControlPhone's metadata is unreadable.
  }
  return saved;
}

export async function getAccmanDevices() {
  const adb = await findAdb();
  if (!adb) return { configured: false, devices: [] };
  const [connected, saved] = await Promise.all([listWithAdb(adb), readSavedPhones(adb)]);
  const detected = new Map(connected.map(device => [device.serial, device]));
  const devices = Array.from(new Set([...detected.keys(), ...saved.keys()]), serial => {
    const device = detected.get(serial);
    return {
      id: device?.id ?? deviceId(serial),
      model: device?.model ?? null,
      suffix: serial.slice(-4),
      state: device?.state ?? "offline",
      number: saved.get(serial) ?? null,
    };
  }).sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity));
  return { configured: true, devices };
}

const phoneProperties = {
  Manufacturer: "ro.product.manufacturer",
  Model: "ro.product.model",
  "Device codename": "ro.product.device",
  "Android version": "ro.build.version.release",
  "Android API level": "ro.build.version.sdk",
  "Security patch": "ro.build.version.security_patch",
  "Build number": "ro.build.display.id",
  "Supported CPU architectures": "ro.product.cpu.abilist",
  "System language": "persist.sys.locale",
  "Time zone": "persist.sys.timezone",
};

const phoneInfoCommands = {
  ...Object.fromEntries(Object.entries(phoneProperties).map(([label, property]) => [label, `getprop ${property}`])),
  Battery: "dumpsys battery",
  Display: "wm size",
  Density: "wm density",
  Memory: "head -n 1 /proc/meminfo",
  Storage: "df -k /data",
  Uptime: "cat /proc/uptime",
  Wifi: "settings get global wifi_on",
  Google: "pm list packages com.google.android.gms",
  TikTok: "pm list packages musically && pm list packages com.ss.android.ugc.trill",
  Instagram: "pm list packages com.instagram.android",
};

export async function getAccmanDeviceInfo(id: string) {
  const adb = await findAdb();
  if (!adb) return null;
  const device = (await listWithAdb(adb)).find(item => item.id === id);
  if (device?.state !== "device") {
    const saved = device ? undefined : await readSavedPhones(adb);
    const serial = device?.serial ?? Array.from(saved?.keys() ?? []).find(key => deviceId(key) === id);
    if (!serial) return null;
    return [
      { label: "Connection", value: device?.state === "unauthorized" ? "Waiting for USB authorization" : "Offline" },
      { label: "USB device ID", value: serial },
    ];
  }
  const commands = Object.entries(phoneInfoCommands).map(([label, command]) => `echo 'ACCMAN:${label}'; ${command}`);
  const { stdout } = await exec(adb, ["-H", "127.0.0.1", "-P", "5037", "-s", device.serial, "shell", commands.join("; ")], {
    timeout: 6500, maxBuffer: 65536, windowsHide: true,
  });
  const parts = stdout.split(/^ACCMAN:([^\r\n]+)\r?\n/gm);
  const values = new Map<string, string>();
  for (let index = 1; index + 1 < parts.length; index += 2) {
    values.set(parts[index], parts[index + 1].trim());
  }
  if (!values.size) throw new Error("The phone did not return diagnostics.");

  const details: { label: string; value: string }[] = [];
  function add(label: string, value?: string) {
    if (value) details.push({ label, value });
  }
  add("Connection", "Online via USB");
  add("USB device ID", device.serial);
  for (const label of Object.keys(phoneProperties)) add(label, values.get(label));

  const battery = values.get("Battery") ?? "";
  const level = Number(battery.match(/^\s*level: (\d+)\s*$/m)?.[1]);
  const scale = Number(battery.match(/^\s*scale: (\d+)\s*$/m)?.[1]);
  if (scale > 0 && level >= 0 && level <= scale) add("Battery", `${Math.round(level / scale * 100)}%`);
  const power = battery.match(/^\s*(AC|USB|Wireless) powered: true\s*$/m)?.[1];
  add("External power", power);

  const display = values.get("Display") ?? "";
  const size = display.match(/Override size: (\d+)x(\d+)/) ?? display.match(/Physical size: (\d+)x(\d+)/);
  if (size) add("Display resolution", `${size[1]} × ${size[2]}`);
  const density = values.get("Density") ?? "";
  const dpi = (density.match(/Override density: (\d+)/) ?? density.match(/Physical density: (\d+)/))?.[1];
  if (dpi) add("Display density", `${dpi} dpi`);

  const formatStorage = (kib: string) => `${(Number(kib) / 1048576).toFixed(1)} GiB`;
  const memory = values.get("Memory")?.match(/^MemTotal:\s+(\d+)/)?.[1];
  if (memory) add("Usable RAM", formatStorage(memory));
  const storage = values.get("Storage")?.match(/^\S+\s+(\d+)\s+\d+\s+(\d+)\s+\d+%\s+\/data\s*$/m);
  if (storage) add("Data storage", `${formatStorage(storage[2])} free of ${formatStorage(storage[1])}`);
  const uptime = Number(values.get("Uptime")?.split(/\s+/)[0]);
  if (Number.isFinite(uptime) && uptime >= 0) {
    const minutes = Math.floor(uptime / 60);
    const hours = Math.floor(minutes / 60);
    add("Uptime", hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : `${hours}h ${minutes % 60}m`);
  }
  const wifi = values.get("Wifi");
  if (wifi === "0" || wifi === "1") add("Wi-Fi radio", wifi === "1" ? "On" : "Off");

  for (const [label, packages] of [
    ["Google Play services", /^package:com\.google\.android\.gms$/m],
    ["TikTok", /^package:(com\.zhiliaoapp\.musically|com\.ss\.android\.ugc\.trill)$/m],
    ["Instagram", /^package:com\.instagram\.android$/m],
  ] as const) {
    const output = values.get(label === "Google Play services" ? "Google" : label);
    if (output !== undefined) add(label, packages.test(output) ? "Installed" : "Not detected");
  }

  return details;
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
