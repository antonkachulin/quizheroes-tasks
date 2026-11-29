import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "./prisma";

export const SCOPES = [
  "employees:read",
  "tasks:read",
  "tasks:write",
  "calendar:read",
  "calendar:write",
];
export const hashToken = (value: string) =>
  createHash("sha256").update(value).digest("base64url");
export const randomToken = () => randomBytes(32).toString("base64url");
export const codeExpiration = () => new Date(Date.now() + 300000);
export function equalSecret(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function oauthConfig() {
  if (process.env.MCP_ENABLED !== "true")
    throw new Error("Integration disabled");
  const origin = new URL(process.env.APP_URL ?? "").origin;
  if (
    !origin.startsWith("https://") &&
    !(
      process.env.NODE_ENV !== "production" &&
      origin.startsWith("http://localhost:")
    )
  )
    throw new Error("HTTPS required");
  const clientId = process.env.MCP_CLIENT_ID;
  const redirects = (process.env.MCP_REDIRECT_URIS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    !clientId ||
    !redirects.length ||
    !process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET === "quizheroes-dev-secret-change-me"
  )
    throw new Error("OAuth not configured");
  return { origin, resource: `${origin}/api/mcp`, clientId, redirects };
}

export function authorizationRequest(params: URLSearchParams) {
  const config = oauthConfig();
  const redirectUri = params.get("redirect_uri") ?? "";
  const challenge = params.get("code_challenge") ?? "";
  const scopes = [
    ...new Set((params.get("scope") ?? "").split(" ").filter(Boolean)),
  ];
  if (
    params.get("client_id") !== config.clientId ||
    !config.redirects.includes(redirectUri) ||
    params.get("response_type") !== "code" ||
    params.get("code_challenge_method") !== "S256" ||
    !/^[A-Za-z0-9_-]{43}$/.test(challenge) ||
    params.get("resource") !== config.resource ||
    !scopes.length ||
    scopes.some((scope) => !SCOPES.includes(scope))
  )
    throw new Error("Invalid authorization request");
  return {
    ...config,
    redirectUri,
    challenge,
    scope: scopes.join(" "),
    state: params.get("state") ?? "",
  };
}

export async function authenticateMcp(request: Request) {
  const config = oauthConfig();
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!token) return null;
  return prisma.oAuthGrant.findFirst({
    where: {
      accessHash: hashToken(token),
      resource: config.resource,
      clientId: config.clientId,
      revokedAt: null,
      accessExpiresAt: { gt: new Date() },
    },
    include: { user: { select: { id: true } } },
  });
}

export async function exchangeToken(form: URLSearchParams) {
  const config = oauthConfig();
  if (
    form.get("client_id") !== config.clientId ||
    form.get("resource") !== config.resource
  )
    throw new Error("invalid_client");
  if (
    process.env.MCP_CLIENT_SECRET &&
    !equalSecret(form.get("client_secret") ?? "", process.env.MCP_CLIENT_SECRET)
  )
    throw new Error("invalid_client");
  const type = form.get("grant_type");
  const now = new Date();
  const access = randomToken(),
    refresh = randomToken();
  return prisma.$transaction(async (tx) => {
    const grant =
      type === "authorization_code"
        ? await tx.oAuthGrant.findUnique({
            where: { codeHash: hashToken(form.get("code") ?? "") },
          })
        : type === "refresh_token"
          ? await tx.oAuthGrant.findUnique({
              where: {
                refreshHash: hashToken(form.get("refresh_token") ?? ""),
              },
            })
          : null;
    if (
      !grant ||
      grant.revokedAt ||
      grant.clientId !== config.clientId ||
      grant.resource !== config.resource
    )
      throw new Error("invalid_grant");
    if (type === "authorization_code") {
      const verifier = form.get("code_verifier") ?? "";
      if (
        grant.codeExpiresAt <= now ||
        form.get("redirect_uri") !== grant.redirectUri ||
        !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) ||
        !equalSecret(hashToken(verifier), grant.codeChallenge)
      )
        throw new Error("invalid_grant");
    } else if (!grant.refreshExpiresAt || grant.refreshExpiresAt <= now)
      throw new Error("invalid_grant");
    const updated = await tx.oAuthGrant.updateMany({
      where: {
        id: grant.id,
        revokedAt: null,
        ...(type === "authorization_code"
          ? { codeHash: grant.codeHash }
          : { refreshHash: grant.refreshHash }),
      },
      data: {
        codeHash: null,
        accessHash: hashToken(access),
        accessExpiresAt: new Date(now.getTime() + 3600000),
        refreshHash: hashToken(refresh),
        refreshExpiresAt: new Date(now.getTime() + 30 * 86400000),
      },
    });
    if (updated.count !== 1) throw new Error("invalid_grant");
    return {
      access_token: access,
      token_type: "Bearer",
      expires_in: 3600,
      refresh_token: refresh,
      scope: grant.scope,
    };
  });
}
