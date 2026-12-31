import { getAuth } from "@/lib/auth";
import { AUTH_PATH, connectBaseUrl } from "@/lib/connect/config";

export const dynamic = "force-dynamic";

/** Better Auth's sign-in details for apps (RFC 8414), which live outside the /api/auth routes. */
export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const auth = getAuth();
  if (!auth || !connectBaseUrl() || `/${path.join("/")}` !== AUTH_PATH) return new Response("Not found", { status: 404 });
  return auth.handler(request);
}
