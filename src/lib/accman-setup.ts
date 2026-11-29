export const setupStatuses = ["pending", "signed_in", "needs_attention"] as const;
export type SetupStatus = (typeof setupStatuses)[number];
export type SocialSlot = { username: string; status: SetupStatus };

export const setupLabels: Record<SetupStatus, string> = {
  pending: "To set up",
  signed_in: "Signed in",
  needs_attention: "Needs attention",
};

export const accmanSearchFields = {
  device_label: "Phone label",
  email: "Google email",
  label: "Account name",
  instagram_username: "Instagram username",
  tiktok_username: "TikTok username",
} as const;

export const accmanPlatforms = [
  { label: "Google", status: "google_status", field: "googleStatus" },
  { label: "TikTok", status: "tiktok_status", field: "tiktokStatus" },
  { label: "Instagram", status: "instagram_status", field: "instagramStatus" },
] as const;
