// Next's internal request URL can use localhost while the browser uses 127.0.0.1.
// Compare against the HTTP Host, which browser scripts cannot override.
export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const target = new URL(request.url);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin) return false;
    return parsed.origin === target.origin ||
      (parsed.host === request.headers.get("host") && parsed.protocol === target.protocol);
  } catch { return false; }
}
