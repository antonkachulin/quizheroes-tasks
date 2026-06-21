import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { verifySessionToken } from "@/lib/session";
import { isValidUserColor, normalizeUserColorInput } from "@/lib/user-color";

type PatchColorBody = {
  color?: string | null;
};

export async function PATCH(request: Request) {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as PatchColorBody | null;
  if (!body || typeof body.color === "undefined") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  let color: string | null;
  if (body.color === null || body.color === "") {
    color = null;
  } else if (typeof body.color === "string") {
    const normalized = normalizeUserColorInput(body.color);
    if (!normalized || !isValidUserColor(normalized)) {
      return NextResponse.json({ error: "Invalid color" }, { status: 400 });
    }
    color = normalized;
  } else {
    return NextResponse.json({ error: "Invalid color" }, { status: 400 });
  }

  const user = await prisma.user.update({
    where: { id: session.userId },
    data: { color },
    select: { id: true, login: true, role: true, color: true },
  });

  return NextResponse.json({ user });
}
