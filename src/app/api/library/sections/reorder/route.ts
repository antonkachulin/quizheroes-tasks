import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { verifySessionToken } from "@/lib/session";

async function requireAdmin() {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (session.role !== "admin") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { session };
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("error" in auth && auth.error) return auth.error;

  let body: { sectionIds?: unknown };
  try {
    body = (await request.json()) as { sectionIds?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(body.sectionIds) || body.sectionIds.length === 0) {
    return NextResponse.json({ error: "sectionIds обязателен" }, { status: 400 });
  }
  if (!body.sectionIds.every((id) => typeof id === "string" && id.trim())) {
    return NextResponse.json({ error: "Некорректные sectionIds" }, { status: 400 });
  }

  const sectionIds = body.sectionIds as string[];
  const existing = await prisma.librarySection.findMany({ select: { id: true } });
  const existingIds = new Set(existing.map((s) => s.id));
  if (
    sectionIds.length !== existingIds.size ||
    sectionIds.some((id) => !existingIds.has(id))
  ) {
    return NextResponse.json(
      { error: "Список разделов не совпадает" },
      { status: 400 },
    );
  }

  await prisma.$transaction(
    sectionIds.map((id, index) =>
      prisma.librarySection.update({
        where: { id },
        data: { position: index },
      }),
    ),
  );

  return NextResponse.json({ ok: true });
}
