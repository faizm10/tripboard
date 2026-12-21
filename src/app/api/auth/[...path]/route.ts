import { getAuth } from "@/lib/auth";

async function handle(request: Request) {
  const auth = getAuth();
  if (!auth) {
    return Response.json(
      { error: "Sign-in is unavailable right now." },
      { status: 503 },
    );
  }
  return auth.handler(request);
}

export function GET(request: Request) {
  return handle(request);
}

export function POST(request: Request) {
  return handle(request);
}
