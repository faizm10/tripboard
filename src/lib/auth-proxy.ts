import type { authSettings } from "@/lib/env";

/** Where a preview receives a sign-in the live site passed back. */
export const PROXY_CALLBACK_PATH = "/oauth-proxy-callback";

/**
 * How this deployment takes part in Google sign-in for previews. A preview names the live site and
 * works out its own address from the request, which must be one of its Vercel URLs. The live site
 * names itself as both, so its own sign-ins never go through the proxy.
 */
export function proxyOptions({ baseUrl, proxy }: Pick<NonNullable<ReturnType<typeof authSettings>>, "baseUrl" | "proxy">) {
  if (!proxy) return null;
  if (proxy.liveUrl) return { secret: proxy.secret, productionURL: proxy.liveUrl };
  return baseUrl ? { secret: proxy.secret, productionURL: baseUrl, currentURL: baseUrl } : null;
}
