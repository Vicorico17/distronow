import "server-only";

import { getSupabaseUrl } from "@/lib/env";
import { isLocalWorkspace } from "@/lib/local-studio";
import { isSameOriginRequest } from "@/lib/request-origin";
import { getCurrentUser } from "@/lib/supabase/auth-server";

const loopbackHost = /^(?:127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/i;
const loopbackDatabase = /^http:\/\/(?:127\.0\.0\.1|localhost):[1-9][0-9]{0,4}\/?$/i;

export function isLocalAccmanEnabled() {
  return isLocalWorkspace() && loopbackDatabase.test(getSupabaseUrl());
}

export function isLocalAccmanRequest(request: Request) {
  if (!isLocalAccmanEnabled() || !loopbackHost.test(request.headers.get("host") ?? "")) return false;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  return !request.headers.has("origin") || isSameOriginRequest(request);
}

export async function getAccmanOwner(request: Request) {
  if (isLocalWorkspace()) return isLocalAccmanRequest(request) ? { id: null } : null;
  const user = await getCurrentUser();
  return user ? { id: user.id } : null;
}
