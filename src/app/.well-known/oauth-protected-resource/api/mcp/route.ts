import { oauthConfig, SCOPES } from "@/lib/oauth";
export async function GET() {
  try {
    const { origin, resource } = oauthConfig();
    return Response.json({
      resource,
      authorization_servers: [origin],
      scopes_supported: SCOPES,
      bearer_methods_supported: ["header"],
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
