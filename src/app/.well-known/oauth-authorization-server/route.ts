import { oauthConfig, SCOPES } from "@/lib/oauth";
export async function GET() {
  try {
    const { origin } = oauthConfig();
    return Response.json({
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      revocation_endpoint: `${origin}/oauth/revoke`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: [
        process.env.MCP_CLIENT_SECRET ? "client_secret_post" : "none",
      ],
      scopes_supported: SCOPES,
      authorization_response_iss_parameter_supported: true,
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
