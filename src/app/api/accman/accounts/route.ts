import { NextResponse } from "next/server";
import { z } from "zod";
import { encryptEmailPassword, decryptEmailPassword } from "@/lib/accman-crypto";
import { getAccmanOwner } from "@/lib/accman-access";
import { accmanSearchFields, setupStatuses, type SocialSlot } from "@/lib/accman-setup";
import { isLocalWorkspace } from "@/lib/local-studio";
import { isSameOriginRequest } from "@/lib/request-origin";
import { createSupabaseAdminClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";

const username = z.string().trim().transform((value) => value.replace(/^@/, "")).pipe(z.string().max(100));
const deviceId = z.string().regex(/^[a-f0-9]{64}$/);
const additionalSlots = z.array(z.object({ username, status: z.enum(setupStatuses) })).max(2);
const email = z.string().trim().toLowerCase().pipe(z.union([z.string().email().max(254), z.literal("")]));
const fields = z.object({
  email,
  label: z.string().trim().max(120).default(""),
  instagramUsername: username,
  tiktokUsername: username,
  emailPassword: z.string().min(1).max(4096).optional(),
});
const setupFields = fields.extend({
  deviceLabel: z.string().trim().max(80).optional(),
  deviceId: deviceId.nullable().optional(),
  additionalInstagramAccounts: additionalSlots.optional(),
  additionalTikTokAccounts: additionalSlots.optional(),
  googleStatus: z.enum(setupStatuses).optional(),
  instagramStatus: z.enum(setupStatuses).optional(),
  tiktokStatus: z.enum(setupStatuses).optional(),
});
const actionSchema = z.discriminatedUnion("action", [
  setupFields.extend({ action: z.literal("create") }),
  z.object({ action: z.literal("import"), rows: fields.extend({
    email: z.string().trim().email().max(254).toLowerCase(),
    deviceLabel: z.string().trim().max(80).optional(),
  }).array().min(1).max(100) }),
  setupFields.extend({ action: z.literal("update"), id: z.string().uuid() }),
  z.object({ action: z.literal("delete"), id: z.string().uuid() }),
  z.object({ action: z.literal("reveal"), id: z.string().uuid() }),
]);

const noStore = { "Cache-Control": "private, no-store" };
const accountColumns = "id,email,label,device_label,device_id,instagram_username,tiktok_username,google_status,instagram_status,tiktok_status,additional_instagram_accounts,additional_tiktok_accounts,email_password_encrypted,created_at,updated_at";
const accessDenied = () => isLocalWorkspace()
  ? NextResponse.json({ error: "Open ACCMAN on this PC through DistroNow Local." }, { status: 403, headers: noStore })
  : NextResponse.json({ error: "Log in to access your accounts." }, { status: 401, headers: noStore });

function accountForClient<T extends { email_password_encrypted: string | null }>(row: T) {
  const { email_password_encrypted, ...details } = row;
  return { ...details, passwordSaved: Boolean(email_password_encrypted) };
}

function socialError(platform: string, accounts: SocialSlot[]) {
  if (accounts.some(account => account.status === "signed_in" && !account.username)) return `Enter the ${platform} username before marking it signed in.`;
  const handles = accounts.filter(account => account.username).map(account => account.username.toLowerCase());
  if (new Set(handles).size !== handles.length) return `Use each ${platform} username only once on this phone.`;
  return null;
}

export async function GET(request: Request) {
  const owner = await getAccmanOwner(request);
  if (!owner) return accessDenied();
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Account storage is not configured." }, { status: 503, headers: noStore });

  const url = new URL(request.url);
  const page = Math.max(0, Math.min(100000, Number.parseInt(url.searchParams.get("page") ?? "0", 10) || 0));
  const search = (url.searchParams.get("search") ?? "").trim().slice(0, 100);
  const field = url.searchParams.get("field") ?? "email";
  const requestedDevice = deviceId.safeParse(url.searchParams.get("deviceId"));
  const searchField = Object.hasOwn(accmanSearchFields, field) ? field as keyof typeof accmanSearchFields : "email";
  let query = db.from("accman_accounts")
    .select(accountColumns, { count: "exact" })
    .filter("user_id", owner.id === null ? "is" : "eq", owner.id)
    .order("updated_at", { ascending: false })
    .range(page * 50, page * 50 + 49);
  if (search) query = query.ilike(searchField, `%${search.replace(/[\\%_]/g, "\\$&")}%`);
  if (requestedDevice.success) query = query.eq("device_id", requestedDevice.data);
  const { data, count, error } = await query;
  if (error) return NextResponse.json({ error: "Could not load accounts." }, { status: 500, headers: noStore });
  return NextResponse.json({ accounts: (data ?? []).map(accountForClient), total: count ?? 0, page }, { headers: noStore });
}

export async function POST(request: Request) {
  const owner = await getAccmanOwner(request);
  if (!owner) return accessDenied();
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Open ACCMAN directly to make changes." }, { status: 403, headers: noStore });
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the email, usernames, and password." }, { status: 400, headers: noStore });
  const db = createSupabaseAdminClient();
  if (!db) return NextResponse.json({ error: "Account storage is not configured." }, { status: 503, headers: noStore });
  const value = parsed.data;
  const ownerFilter = owner.id === null ? "is" : "eq";

  if (value.action === "import") {
    const emails = value.rows.map((row) => row.email);
    if (new Set(emails).size !== emails.length) return NextResponse.json({ error: "The import contains duplicate emails." }, { status: 400, headers: noStore });
    let rows;
    try {
      rows = value.rows.map((row) => ({
        user_id: owner.id,
        email: row.email,
        label: row.label,
        device_label: row.deviceLabel ?? "",
        instagram_username: row.instagramUsername,
        tiktok_username: row.tiktokUsername,
        email_password_encrypted: row.emailPassword ? encryptEmailPassword(row.emailPassword) : null,
      }));
    } catch {
      return NextResponse.json({ error: "Account encryption is not configured." }, { status: 503, headers: noStore });
    }
    const { error } = await db.from("accman_accounts").insert(rows);
    if (error?.code === "23505") return NextResponse.json({ error: "An imported email already exists. Remove it and try again." }, { status: 409, headers: noStore });
    if (error) return NextResponse.json({ error: "Could not import accounts. Check that the database migration has been applied." }, { status: 500, headers: noStore });
    return NextResponse.json({ imported: rows.length }, { headers: noStore });
  }

  if (value.action === "reveal") {
    const rate = checkRateLimit({ scope: "accman-reveal", key: owner.id ?? "local", limit: 20, windowMs: 60_000 });
    if (rate.limited) return NextResponse.json({ error: "Too many password requests. Try again shortly." }, { status: 429, headers: noStore });
    const { data, error } = await db.from("accman_accounts").select("email_password_encrypted").eq("id", value.id).filter("user_id", ownerFilter, owner.id).maybeSingle();
    if (error || !data) return NextResponse.json({ error: "Account not found." }, { status: 404, headers: noStore });
    if (!data.email_password_encrypted) return NextResponse.json({ error: "This account set has no saved password." }, { status: 404, headers: noStore });
    try {
      return NextResponse.json({ password: decryptEmailPassword(data.email_password_encrypted) }, { headers: noStore });
    } catch {
      return NextResponse.json({ error: "Could not decrypt this password. Check the server credential key." }, { status: 500, headers: noStore });
    }
  }

  if (value.action === "delete") {
    const { data, error } = await db.from("accman_accounts").delete().eq("id", value.id).filter("user_id", ownerFilter, owner.id).select("id").maybeSingle();
    if (error) return NextResponse.json({ error: "Could not delete account." }, { status: 500, headers: noStore });
    if (!data) return NextResponse.json({ error: "Account not found." }, { status: 404, headers: noStore });
    return NextResponse.json({ deleted: true }, { headers: noStore });
  }

  const validationError = (!value.email && !value.deviceLabel) ? "Enter a phone label or Google email."
    : !value.email && (value.emailPassword || value.googleStatus === "signed_in") ? "Enter the Google email first."
    : !value.tiktokUsername && value.tiktokStatus === "signed_in" ? "Enter the TikTok username before marking it signed in."
    : !value.instagramUsername && value.instagramStatus === "signed_in" ? "Enter the Instagram username before marking it signed in."
    : null;
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400, headers: noStore });

  let encrypted: string | undefined;
  if (value.emailPassword) {
    try { encrypted = encryptEmailPassword(value.emailPassword); }
    catch { return NextResponse.json({ error: "Account encryption is not configured." }, { status: 503, headers: noStore }); }
  }
  const row = {
    email: value.email || null,
    label: value.label,
    instagram_username: value.instagramUsername,
    tiktok_username: value.tiktokUsername,
    ...(value.deviceLabel !== undefined ? { device_label: value.deviceLabel } : {}),
    ...(owner.id === null && value.deviceId !== undefined ? { device_id: value.deviceId } : {}),
    ...(value.additionalInstagramAccounts !== undefined ? { additional_instagram_accounts: value.additionalInstagramAccounts } : {}),
    ...(value.additionalTikTokAccounts !== undefined ? { additional_tiktok_accounts: value.additionalTikTokAccounts } : {}),
    ...(value.googleStatus ? { google_status: value.googleStatus } : {}),
    ...(value.instagramStatus ? { instagram_status: value.instagramStatus } : {}),
    ...(value.tiktokStatus ? { tiktok_status: value.tiktokStatus } : {}),
    updated_at: new Date().toISOString(),
    ...(encrypted ? { email_password_encrypted: encrypted } : {}),
  };
  if (value.action === "update" && (!value.additionalInstagramAccounts || !value.additionalTikTokAccounts ||
      !value.instagramStatus || !value.tiktokStatus)) {
    const { data, error } = await db.from("accman_accounts")
      .select("instagram_status,tiktok_status,additional_instagram_accounts,additional_tiktok_accounts")
      .eq("id", value.id).filter("user_id", ownerFilter, owner.id).maybeSingle();
    if (error || !data) return NextResponse.json({ error: "Account not found." }, { status: 404, headers: noStore });
    row.instagram_status ??= data.instagram_status;
    row.tiktok_status ??= data.tiktok_status;
    row.additional_instagram_accounts ??= data.additional_instagram_accounts;
    row.additional_tiktok_accounts ??= data.additional_tiktok_accounts;
  }
  const slotError = socialError("Instagram", [{ username: value.instagramUsername, status: row.instagram_status ?? "pending" },
    ...(row.additional_instagram_accounts ?? [])]) ??
    socialError("TikTok", [{ username: value.tiktokUsername, status: row.tiktok_status ?? "pending" },
      ...(row.additional_tiktok_accounts ?? [])]);
  if (slotError) return NextResponse.json({ error: slotError }, { status: 400, headers: noStore });
  const query = value.action === "create"
    ? db.from("accman_accounts").insert({ ...row, user_id: owner.id })
    : db.from("accman_accounts").update(row).eq("id", value.id).filter("user_id", ownerFilter, owner.id);
  const { data, error } = await query.select(accountColumns).maybeSingle();
  if (error?.code === "23505") {
    const errorMessage = error.message.includes("accman_accounts_local_device_idx")
      ? "This phone already has an account set. Edit the existing set to add accounts."
      : "This email is already in your accounts.";
    return NextResponse.json({ error: errorMessage }, { status: 409, headers: noStore });
  }
  if (error?.code === "23514") return NextResponse.json({ error: "Enter an identity for each platform marked signed in." }, { status: 400, headers: noStore });
  if (error) return NextResponse.json({ error: "Could not save account. Check that the database migration has been applied." }, { status: 500, headers: noStore });
  if (!data) return NextResponse.json({ error: "Account not found." }, { status: 404, headers: noStore });
  return NextResponse.json({ account: accountForClient(data) }, { headers: noStore });
}
