export const GOOGLE_AUTH_CHANNEL = "tripboard-google-auth";
export const GOOGLE_AUTH_MESSAGE = "tripboard:google-complete";

export type GoogleAuthMessage = { type: typeof GOOGLE_AUTH_MESSAGE };

/** Only same-site paths are allowed back, so the callback can't be used as an open redirect. */
export function safeAuthReturnTo(value: string | null | undefined) {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/trips";
}
