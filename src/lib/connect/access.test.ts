// @vitest-environment node
import { exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { connectedAccess, signInChallenge, verifyAppToken } from "./access";

const BASE = "https://trips.example";
const USER = "8f7c1c5e-0f3a-4a55-9d1f-0a4b7d3c2e11";
let key: CryptoKey;
let jwk: JWK;

beforeAll(async () => {
  const pair = await generateKeyPair("EdDSA", { extractable: true });
  key = pair.privateKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1" };
});

const now = () => Math.floor(Date.now() / 1000);

function token({ claims = {}, audience = `${BASE}/api/mcp`, issuer = `${BASE}/api/auth`, issuedAt = now(), expires = now() + 900, signer = key }: { claims?: Record<string, unknown>; audience?: string; issuer?: string; issuedAt?: number; expires?: number; signer?: CryptoKey } = {}) {
  return new SignJWT({ azp: "app", scope: "trips:read trips:draft", ...claims })
    .setProtectedHeader({ alg: "EdDSA", kid: "k1" })
    .setSubject(USER).setAudience(audience).setIssuer(issuer).setIssuedAt(issuedAt).setExpirationTime(expires)
    .sign(signer);
}

describe("verifyAppToken", () => {
  it("accepts a token made for the MCP address", async () => {
    expect(await verifyAppToken(await token(), [jwk], BASE)).toMatchObject({ userId: USER, clientId: "app", scopes: ["trips:read", "trips:draft"] });
  });

  it("refuses expired tokens, other audiences, other issuers and session tokens", async () => {
    expect(await verifyAppToken(await token({ issuedAt: now() - 1000, expires: now() - 10 }), [jwk], BASE)).toBeNull();
    expect(await verifyAppToken(await token({ audience: BASE }), [jwk], BASE)).toBeNull();
    expect(await verifyAppToken(await token({ issuer: "https://other.example" }), [jwk], BASE)).toBeNull();
    expect(await verifyAppToken(await token({ claims: { azp: undefined, scope: undefined } }), [jwk], BASE)).toBeNull();
  });

  it("refuses a token signed by someone else, and anything that isn't a token", async () => {
    const other = await generateKeyPair("EdDSA");
    expect(await verifyAppToken(await token({ signer: other.privateKey }), [jwk], BASE)).toBeNull();
    expect(await verifyAppToken("opaque-token", [jwk], BASE)).toBeNull();
  });
});

describe("connectedAccess", () => {
  const connection = { scopes: ["trips:read"], connectedAt: new Date(Date.now() - 60_000), appName: "Claude", appDisabled: false, name: "Ana", email: "ana@example.com", image: null, banned: false };

  function fakeDb(row?: Partial<typeof connection>) {
    const results: unknown[][] = [[{ id: "k1", publicKey: JSON.stringify(jwk) }], row ? [{ ...connection, ...row }] : []];
    return {
      select: () => {
        const rows = results.shift()!;
        const chain = { from: () => chain, innerJoin: () => chain, where: () => chain, limit: async () => rows, then: (done: (value: unknown) => unknown) => Promise.resolve(rows).then(done) };
        return chain;
      },
    } as never;
  }
  const request = async (value?: string) => new Request(`${BASE}/api/mcp`, { method: "POST", headers: { authorization: value ?? `Bearer ${await token()}` } });

  it("speaks for the person, limited to what they still allow", async () => {
    const access = await connectedAccess(fakeDb({}), await request(), BASE);
    expect(access?.viewer.id).toBe(USER);
    expect([...access!.scopes]).toEqual(["trips:read"]);
  });

  it("stops when the app was disconnected or switched off, or the account is suspended", async () => {
    expect(await connectedAccess(fakeDb(), await request(), BASE)).toBeNull();
    expect(await connectedAccess(fakeDb({ appDisabled: true }), await request(), BASE)).toBeNull();
    expect(await connectedAccess(fakeDb({ banned: true }), await request(), BASE)).toBeNull();
  });

  it("keeps a token from before a disconnect dead after reconnecting", async () => {
    expect(await connectedAccess(fakeDb({ connectedAt: new Date(Date.now() + 5_000) }), await request(), BASE)).toBeNull();
  });

  it("needs a bearer token", async () => {
    expect(await connectedAccess(fakeDb({}), await request("Basic abc"), BASE)).toBeNull();
  });
});

it("points a signed-out app at the sign-in details", () => {
  const response = signInChallenge(BASE, true);
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toContain(`resource_metadata="${BASE}/.well-known/oauth-protected-resource/api/mcp"`);
  expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
});
