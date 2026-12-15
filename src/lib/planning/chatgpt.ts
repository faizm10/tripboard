import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { EventSourceParserStream } from "eventsource-parser/stream";

const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json"));
const scopes = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const directory = join(homedir(), ".config", "tripboard", "chatgpt");
const digest = (v: string) => createHash("sha256").update(v).digest("base64url");
const random = () => randomBytes(32).toString("base64url");

// Dynamic sign-in is only for local installations. Never share a hosted server's identity.
export function localOrigin(headers: Headers) {
  const host = headers.get("host");
  if (
    process.env.VERCEL ||
    process.env.NODE_ENV === "production" ||
    !host ||
    !/^(localhost|127\.0\.0\.1):\d{1,5}$/.test(host)
  )
    return null;
  return "http://" + host;
}
type Tokens = { access: string; refresh: string; expires: number; idToken: string };
type Registration = { client: string; subject: string; email: string; tokens?: Tokens };
type Profile = { accounts: Registration[]; active?: string; welcomed?: boolean };
function read(user: string): Profile {
  try {
    return JSON.parse(readFileSync(join(directory, digest(user) + ".json"), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return { accounts: [] };
  }
}
function save(user: string, profile: Profile) {
  const file = join(directory, digest(user) + ".json"),
    temp = file + "." + random();
  writeFileSync(temp, JSON.stringify(profile), { mode: 0o600, flag: "wx" });
  renameSync(temp, file);
}
function hostId() {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, "host");
  try {
    writeFileSync(file, "urn:uuid:" + randomUUID(), { mode: 0o600, flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return readFileSync(file, "utf8");
}
export function accountInfo(user: string) {
  const profile = read(user);
  return {
    accounts: profile.accounts.map(({ client, email, tokens }) => ({ client, email, connected: Boolean(tokens) })),
    active: profile.active,
  };
}
export function authorize(user: string, trip: string, origin: string, client?: string) {
  const account = read(user).accounts.find((a) => a.client === client);
  if (client && !account) throw Error("Unknown account");
  const redirect = origin.replace("localhost", "127.0.0.1") + "/api/planning/chatgpt/callback";
  const state = (origin.includes("localhost") ? "l" : "i") + random(),
    nonce = random(),
    verifier = random();
  const params = new URLSearchParams({
    client_id: account?.client ?? "dynamic_agent_client",
    ext_agent_host_id: hostId(),
    response_type: "code",
    redirect_uri: redirect,
    scope: scopes,
    resource,
    state,
    nonce,
    code_challenge_method: "S256",
    code_challenge: digest(verifier),
  });
  if (!account) params.set("agent_name_hint", "Tripboard");
  else params.set("login_hint", account.email);
  return {
    url: issuer + "/api/accounts/authorize?" + params,
    pending: { state, nonce, verifier, redirect, user, client, trip, until: Date.now() + 600000 },
  };
}
type Pending = ReturnType<typeof authorize>["pending"];
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  expires_in: z.number().positive(),
  id_token: z.string().optional(),
  scope: z.string().optional(),
});
async function exchange(fields: Record<string, string>) {
  const response = await fetch(issuer + "/api/accounts/oauth/token", {
    method: "POST",
    body: new URLSearchParams({ ...fields, resource }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error("Authorization failed");
  const data = tokenSchema.parse(await response.json());
  return data;
}
export function hasPermission(scope: string) {
  return ["resource.invoke", "chatgpt.tokens.use.direct", "offline_access"].every((s) =>
    scope.split(" ").includes(s),
  );
}
export async function finish(user: string, p: Pending, params: URLSearchParams) {
  if (user !== p.user || p.until < Date.now() || p.state !== params.get("state") || params.has("error"))
    throw Error("Invalid sign-in");
  const client = params.get("client_id") ?? p.client,
    code = params.get("code");
  if (!code || !client || client === "dynamic_agent_client" || (p.client && client !== p.client))
    throw Error("Invalid registration");
  const data = await exchange({
    grant_type: "authorization_code",
    client_id: client,
    code,
    code_verifier: p.verifier,
    redirect_uri: p.redirect,
  });
  if (!data.id_token || !data.refresh_token || !hasPermission(data.scope ?? ""))
    throw Error("Missing plan permission");
  const { payload } = await jwtVerify(data.id_token, keys, {
    issuer,
    audience: client,
    requiredClaims: ["exp", "sub", "nonce"],
  });
  if (!payload.sub || payload.nonce !== p.nonce) throw Error("Invalid identity");
  const profile = read(user),
    previous = profile.accounts.find((a) => a.client === client);
  if (previous && previous.subject !== payload.sub) throw Error("Account changed");
  const account = {
    client,
    subject: payload.sub,
    email: typeof payload.email === "string" ? payload.email : "ChatGPT",
    tokens: {
      access: data.access_token,
      refresh: data.refresh_token,
      idToken: data.id_token,
      expires: Date.now() + data.expires_in * 1000,
    },
  };
  profile.accounts = [...profile.accounts.filter((a) => a.client !== client), account];
  profile.active = client;
  const first = !profile.welcomed;
  profile.welcomed = true;
  save(user, profile);
  return first ? "welcome" : "connected";
}
export async function disconnect(user: string, client: string) {
  const profile = read(user),
    account = profile.accounts.find((a) => a.client === client);
  if (!account?.tokens) return true;
  const token = account.tokens.refresh;
  delete account.tokens;
  if (profile.active === client) delete profile.active;
  save(user, profile);
  return fetch(issuer + "/api/accounts/oauth/revoke", {
    method: "POST",
    body: new URLSearchParams({ token, token_type_hint: "refresh_token", client_id: client }),
    signal: AbortSignal.timeout(10000),
  })
    .then((r) => r.ok)
    .catch(() => false);
}
const refreshing = new Map<string, Promise<string>>();
async function access(user: string, client: string) {
  const profile = read(user),
    account = profile.accounts.find((a) => a.client === client);
  if (!account?.tokens || client !== profile.active) throw Error("Reconnect ChatGPT");
  const current = account.tokens;
  if (current.expires > Date.now() + 90000) return current.access;
  const key = digest(user + ":" + client);
  const running = refreshing.get(key);
  if (running) return running;
  const task = exchange({ grant_type: "refresh_token", client_id: client, refresh_token: current.refresh })
    .then((data) => {
      const latest = read(user),
        entry = latest.accounts.find((a) => a.client === client);
      if (
        entry?.tokens?.refresh !== current.refresh ||
        latest.active !== client ||
        (data.scope && !hasPermission(data.scope))
      )
        throw Error("Reconnect ChatGPT");
      entry.tokens = {
        ...current,
        access: data.access_token,
        refresh: data.refresh_token ?? current.refresh,
        expires: Date.now() + data.expires_in * 1000,
      };
      save(user, latest);
      return data.access_token;
    })
    .finally(() => refreshing.delete(key));
  refreshing.set(key, task);
  return task;
}
export async function planChat(
  user: string,
  client: string,
  instructions: string,
  input: { role: "user" | "assistant"; content: string }[],
  signal: AbortSignal,
  citations?: Map<string, string>,
) {
  const authorization = "Bearer " + (await access(user, client));
  const catalog = await fetch(resource + "/models", { headers: { authorization }, cache: "no-store", signal });
  if (!catalog.ok) return { status: catalog.status };
  const models = z
    .array(z.object({ slug: z.string(), visibility: z.string().optional() }))
    .parse((await catalog.json()).models);
  const model = models.find((m) => m.visibility === "list")?.slug;
  if (!model) return { status: 403 };
  const response = await fetch(resource + "/responses", {
    method: "POST",
    headers: { authorization, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      instructions,
      input,
      store: false,
      stream: true,
      ...(citations ? { tools: [{ type: "web_search" }] } : {}),
    }),
    signal,
  });
  if (!response.ok || !response.body) return { status: response.status };
  return { status: 200, stream: chatText(response.body, citations) };
}
export function chatText(body: NonNullable<Response["body"]>, citations?: Map<string, string>) {
  let complete = false;
  return body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
    .pipeThrough(
      new TransformStream({
        transform(event, controller) {
          if (event.data === "[DONE]") return;
          const data = JSON.parse(event.data);
          if (data.type === "response.output_text.delta") controller.enqueue(data.delta);
          if (data.type === "response.completed") {
            complete = true;
            if (citations)
              for (const item of data.response?.output ?? []) {
                if (item.type !== "message") continue;
                for (const part of item.content ?? [])
                  for (const annotation of part.annotations ?? []) {
                    if (
                      annotation.type === "url_citation" &&
                      typeof annotation.url === "string" &&
                      typeof annotation.title === "string"
                    )
                      citations.set(annotation.url, annotation.title);
                  }
              }
          }
          if (["error", "response.failed", "response.incomplete"].includes(data.type))
            controller.error(new Error("Chat interrupted"));
        },
        flush(controller) {
          if (!complete) controller.error(new Error("Chat interrupted"));
        },
      }),
    )
    .pipeThrough(new TextEncoderStream());
}
