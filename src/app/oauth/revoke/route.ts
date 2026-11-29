import { equalSecret, hashToken, oauthConfig } from "@/lib/oauth";
import { prisma } from "@/lib/prisma";
export async function POST(request: Request) {
  try {
    const config = oauthConfig();
    const form = new URLSearchParams(await request.text());
    if (
      form.get("client_id") !== config.clientId ||
      (process.env.MCP_CLIENT_SECRET &&
        !equalSecret(
          form.get("client_secret") ?? "",
          process.env.MCP_CLIENT_SECRET,
        ))
    )
      return new Response(null, { status: 401 });
    const hash = hashToken(form.get("token") ?? "");
    await prisma.oAuthGrant.updateMany({
      where: {
        clientId: config.clientId,
        OR: [{ accessHash: hash }, { refreshHash: hash }],
      },
      data: { revokedAt: new Date() },
    });
    return new Response(null, { status: 200 });
  } catch {
    return new Response(null, { status: 400 });
  }
}
