import { getAuth } from "@/lib/auth";
import { connectBaseUrl, isConnectAuthPath } from "@/lib/connect/config";

async function handle(request: Request) {
  const auth = getAuth();
  if (!auth) {
    return Response.json(
      { error: "Sign-in is unavailable right now." },
      { status: 503 },
    );
  }
  if (isConnectAuthPath(new URL(request.url).pathname) && !connectBaseUrl()) return new Response("Not found", { status: 404 });
  return auth.handler(request);
}

export function GET(request: Request) {
  return handle(request);
}

export function POST(request: Request) {
  return handle(request);
}
