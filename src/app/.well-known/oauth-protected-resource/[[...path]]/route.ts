import { connectBaseUrl, CONNECT_SCOPES, issuerUrl, MCP_PATH, mcpUrl } from "@/lib/connect/config";

export const dynamic = "force-dynamic";

/** Tells an app which sign-in server protects /api/mcp (RFC 9728). */
export async function GET(_request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path } = await params;
  const baseUrl = connectBaseUrl();
  if (!baseUrl || (path && `/${path.join("/")}` !== MCP_PATH)) return new Response("Not found", { status: 404 });
  return Response.json({
    resource: mcpUrl(baseUrl),
    resource_name: "Tripboard",
    authorization_servers: [issuerUrl(baseUrl)],
    scopes_supported: CONNECT_SCOPES,
    bearer_methods_supported: ["header"],
  });
}
