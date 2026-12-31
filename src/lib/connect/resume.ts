const AUTHORIZE_PARAMS = ["response_type", "client_id", "redirect_uri", "scope", "state", "code_challenge", "code_challenge_method", "nonce", "resource"];

/**
 * The app's original request, rebuilt so it can start again after sign-in. `prompt` is dropped because
 * "login" would send people round in a circle, and the new request is checked from scratch anyway.
 */
export function resumeAuthorizeQuery(params: Record<string, string | string[] | undefined>) {
  const query = new URLSearchParams();
  for (const name of AUTHORIZE_PARAMS) {
    const value = params[name];
    if (typeof value === "string") query.set(name, value);
  }
  return query.has("client_id") ? query.toString() : null;
}
