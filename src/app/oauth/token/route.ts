import { exchangeToken } from "@/lib/oauth";
export async function POST(request: Request) {
  if (
    !request.headers
      .get("content-type")
      ?.startsWith("application/x-www-form-urlencoded")
  )
    return Response.json({ error: "invalid_request" }, { status: 400 });
  const body = await request.text();
  if (body.length > 10000) return new Response(null, { status: 413 });
  try {
    return Response.json(await exchangeToken(new URLSearchParams(body)), {
      headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
    });
  } catch {
    return Response.json(
      { error: "invalid_grant" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
}
