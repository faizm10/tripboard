// @vitest-environment node
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  accountInfo,
  authorize,
  chatText,
  disconnect,
  finish,
  hasPermission,
  localOrigin,
  planChat,
} from "./chatgpt";
import { jwtVerify } from "jose";

const tmp = vi.hoisted(() => ({ dir: "" }));
vi.mock("node:os", async (importOriginal) => {
  const os = await importOriginal<typeof import("node:os")>();
  const fs = await import("node:fs");
  tmp.dir = fs.mkdtempSync(os.tmpdir() + "/tripboard-oauth-");
  return { ...os, homedir: () => tmp.dir };
});
vi.mock("jose", () => ({ createRemoteJWKSet: () => null, jwtVerify: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(join(tmp.dir, ".config"), { recursive: true, force: true });
});
afterAll(() => rmSync(tmp.dir, { recursive: true, force: true }));
it("rejects remote origins, production and identity-only permission", () => {
  vi.stubEnv("VERCEL", "");
  expect(localOrigin(new Headers({ host: "localhost:3001" }))).toBe("http://localhost:3001");
  expect(localOrigin(new Headers({ host: "localhost.invalid:3001" }))).toBeNull();
  vi.stubEnv("NODE_ENV", "production");
  expect(localOrigin(new Headers({ host: "localhost:3001" }))).toBeNull();
  expect(hasPermission("openid profile email")).toBe(false);
});
it("binds sign-in to the user, state and PKCE challenge before exchanging a code", async () => {
  const { url, pending } = authorize("u", "t", "http://localhost:3001");
  const params = new URL(url).searchParams;
  expect(params.get("redirect_uri")).toBe("http://127.0.0.1:3001/api/planning/chatgpt/callback");
  expect(params.get("code_challenge")).toBe(createHash("sha256").update(pending.verifier).digest("base64url"));
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const callback = new URLSearchParams({ state: pending.state, code: "code", client_id: "registered" });
  await expect(finish("another", pending, callback)).rejects.toThrow();
  await expect(finish("u", { ...pending, state: "bad" }, callback)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  vi.mocked(jwtVerify).mockResolvedValue({
    payload: { nonce: pending.nonce, sub: "person", email: "user@example.org" },
  } as never);
  fetcher.mockResolvedValueOnce(
    Response.json({
      scope: params.get("scope"),
      access_token: "private",
      refresh_token: "refresh",
      expires_in: 3600,
      id_token: "identity",
    }),
  );
  expect(await finish("u", pending, callback)).toBe("welcome");
  expect(accountInfo("u")).toEqual({
    active: "registered",
    accounts: [{ client: "registered", email: "user@example.org", connected: true }],
  });
  expect(accountInfo("someone").accounts).toEqual([]);
  fetcher
    .mockResolvedValueOnce(Response.json({ models: [{ slug: "eligible", visibility: "list" }] }))
    .mockResolvedValueOnce(
      new Response(
        'data: {"type":"response.output_text.delta","delta":"Paris"}\n\ndata: {"type":"response.completed"}\n\n',
      ),
    );
  const answer = await planChat(
    "u",
    "registered",
    "plan",
    [{ role: "user", content: "Where?" }],
    new AbortController().signal,
  );
  expect(await new Response(answer.stream).text()).toBe("Paris");
  expect(JSON.parse(fetcher.mock.calls[2][1].body)).toMatchObject({
    model: "eligible",
    stream: true,
    store: false,
  });
  fetcher.mockResolvedValueOnce(new Response(""));
  await disconnect("u", "registered");
  expect(accountInfo("u").active).toBeUndefined();
  await expect(planChat("u", "registered", "plan", [], new AbortController().signal)).rejects.toThrow();
});
it("rejects partial streams", async () => {
  await expect(
    new Response(
      chatText(new Response('data: {"type":"response.output_text.delta","delta":"partial"}\n\n').body!),
    ).text(),
  ).rejects.toThrow();
});

it("captures web citations from a completed subscription search", async () => {
  const citations = new Map<string, string>();
  const response = {
    output: [
      {
        type: "message",
        content: [{ annotations: [{ type: "url_citation", title: "Hotel", url: "https://example.org/hotel" }] }],
      },
    ],
  };
  const event = JSON.stringify({ type: "response.completed", response });
  await new Response(chatText(new Response("data: " + event + "\n\n").body!, citations)).text();
  expect(citations.get("https://example.org/hotel")).toBe("Hotel");
});
