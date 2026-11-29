import { NextResponse } from "next/server";
import { z } from "zod";
import { getAccmanDevices, openAccmanDeviceApp } from "@/lib/accman-devices";
import { isLocalWorkspace } from "@/lib/local-studio";
import { isSameOriginRequest } from "@/lib/request-origin";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/supabase/auth-server";

const noStore = { "Cache-Control": "private, no-store" };
const openSchema = z.object({
  deviceId: z.string().regex(/^[a-f0-9]{64}$/),
  app: z.enum(["google", "tiktok", "instagram"]),
});

async function localUser(request: Request) {
  if (!isLocalWorkspace() || !/^127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(request.headers.get("host") ?? "")) return null;
  return getCurrentUser();
}

export async function GET(request: Request) {
  if (!await localUser(request)) {
    return NextResponse.json({ error: "Sign in to DistroNow Local to see connected phones." }, { status: 403, headers: noStore });
  }
  try {
    return NextResponse.json(await getAccmanDevices(), { headers: noStore });
  } catch {
    return NextResponse.json({ error: "Could not read ControlPhone’s device list." }, { status: 503, headers: noStore });
  }
}

export async function POST(request: Request) {
  const user = await localUser(request);
  if (!user || !isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Open ACCMAN from DistroNow Local to control a connected phone." }, { status: 403, headers: noStore });
  }
  const parsed = openSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a connected phone and app." }, { status: 400, headers: noStore });
  const rate = checkRateLimit({ scope: "accman-device-open", key: user.id, limit: 12, windowMs: 60000 });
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
