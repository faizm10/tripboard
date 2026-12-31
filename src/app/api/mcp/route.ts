import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { connectedAccess, signInChallenge } from "@/lib/connect/access";
import { connectBaseUrl } from "@/lib/connect/config";
import { LIMITS, withinLimit } from "@/lib/connect/limits";
import { connectedAppServer } from "@/lib/connect/mcp";
import { getDatabase } from "@/lib/db";

export const dynamic = "force-dynamic";

const ALLOWED_ORIGINS = new Set(["https://claude.ai", "https://claude.com", "https://chatgpt.com"]);

/** The MCP endpoint for connected apps. Each request stands alone and carries its own access token; cookies are ignored. */
export async function POST(request: Request) {
  const baseUrl = connectBaseUrl();
  const db = getDatabase();
  if (!baseUrl || !db) return new Response("Not found", { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(baseUrl).origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Forbidden", { status: 403 });

  const access = await connectedAccess(db, request, baseUrl);
  if (!access) return signInChallenge(baseUrl, request.headers.has("authorization"));
  if (!(await withinLimit(db, access.viewer.id, "calls"))) {
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Too many requests. Wait a minute and try again." } },
      { status: 429, headers: { "Retry-After": String(LIMITS.calls.seconds) } },
    );
  }

  const server = connectedAppServer(db, access, baseUrl);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const response = await transport.handleRequest(request);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
