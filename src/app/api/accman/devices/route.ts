import { NextResponse } from "next/server";
import { z } from "zod";
import { isLocalAccmanRequest } from "@/lib/accman-access";
import { getAccmanDeviceInfo, getAccmanDevices, openAccmanDeviceApp } from "@/lib/accman-devices";
import { isSameOriginRequest } from "@/lib/request-origin";
import { checkRateLimit } from "@/lib/rate-limit";

const noStore = { "Cache-Control": "private, no-store" };
const deviceIdSchema = z.string().regex(/^[a-f0-9]{64}$/);
const openSchema = z.object({
  deviceId: deviceIdSchema,
  app: z.enum(["google", "tiktok", "instagram"]),
});

export async function GET(request: Request) {
  if (!isLocalAccmanRequest(request)) {
    return NextResponse.json({ error: "Open ACCMAN from DistroNow Local to see connected phones." }, { status: 403, headers: noStore });
  }
  const id = new URL(request.url).searchParams.get("deviceId");
  if (id !== null) {
    if (!deviceIdSchema.safeParse(id).success) return NextResponse.json({ error: "Choose a connected phone." }, { status: 400, headers: noStore });
    try {
      const details = await getAccmanDeviceInfo(id);
      if (!details) return NextResponse.json({ error: "This phone is offline or waiting for USB authorization." }, { status: 404, headers: noStore });
      return NextResponse.json({ details }, { headers: noStore });
    } catch {
      return NextResponse.json({ error: "Could not read this phone's device information." }, { status: 503, headers: noStore });
    }
  }
  try {
    return NextResponse.json(await getAccmanDevices(), { headers: noStore });
  } catch {
    return NextResponse.json({ error: "Could not read ControlPhone’s device list." }, { status: 503, headers: noStore });
  }
}

export async function POST(request: Request) {
  if (!isLocalAccmanRequest(request) || !isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Open ACCMAN from DistroNow Local to control a connected phone." }, { status: 403, headers: noStore });
  }
  const parsed = openSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a connected phone and app." }, { status: 400, headers: noStore });
  const rate = checkRateLimit({ scope: "accman-device-open", key: "local", limit: 12, windowMs: 60000 });
  if (rate.limited) return NextResponse.json({ error: "Wait a moment before opening another app." }, { status: 429, headers: noStore });
  try {
    const result = await openAccmanDeviceApp(parsed.data.deviceId, parsed.data.app);
    if (result === "opened") return NextResponse.json({ opened: true }, { headers: noStore });
    if (result === "store") return NextResponse.json({ opened: true, destination: "play-store" }, { headers: noStore });
    const error = result === "disconnected" ? "That phone is disconnected or waiting for USB debugging authorization."
      : result === "unavailable" ? "ControlPhone is unavailable on this PC."
      : "Could not open that screen. Check that the phone is unlocked and the app is installed.";
    return NextResponse.json({ error }, { status: result === "disconnected" ? 404 : 503, headers: noStore });
  } catch {
    return NextResponse.json({ error: "Could not reach the selected phone." }, { status: 503, headers: noStore });
  }
}
