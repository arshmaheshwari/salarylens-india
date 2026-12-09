// Settings shared by the background worker, popup and settings page.
// Stored in chrome.storage.local. API keys never leave this browser except
// in the request to the provider the user picked.

export const DEFAULTS = Object.freeze({
  provider: "gemini",              // "gemini" | "claude"
  geminiKey: "",
  geminiModel: "gemini-3.5-flash-lite", // fastest Gemini model; falls back to gemini-3.8-flash if over quota
  claudeKey: "",
  claudeModel: "claude-haiku-5-5",
  autoLinkedIn: true,              // salary pills on LinkedIn profiles
  autoJobs: true                   // floating card on job posts
});

export const SETTING_KEYS = Object.keys(DEFAULTS);

export async function getSettings() {
  const stored = await chrome.storage.local.get(SETTING_KEYS);
  const s = { ...DEFAULTS, ...stored };
  if (!s.geminiModel) s.geminiModel = DEFAULTS.geminiModel;
  if (!s.claudeModel) s.claudeModel = DEFAULTS.claudeModel;
  if (s.provider !== "claude") s.provider = "gemini";
  return s;
}

export function hasKey(s) {
  return s.provider === "claude" ? !!s.claudeKey : !!s.geminiKey;
}

/** The flags content scripts are allowed to see (never the keys). */
export function publicFlags(s) {
  return {
    provider: s.provider,
    hasKey: hasKey(s),
    autoLinkedIn: s.autoLinkedIn !== false,
    autoJobs: s.autoJobs !== false
  };
}
