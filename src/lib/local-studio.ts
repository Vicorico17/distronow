import "server-only";

export function isLocalWorkspace() {
  return process.env.DISTRONOW_LOCAL_MODE === "1";
}

export function getLocalStudioUrl() {
  if (!isLocalWorkspace()) return null;
  const url = process.env.DISTRONOW_LOCAL_STUDIO_URL;
  if (!url || !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(url)) return null;
  return url;
}

export function canEmbedLocalStudio() {
  return process.env.DISTRONOW_LOCAL_STUDIO_EMBED === "1";
}
