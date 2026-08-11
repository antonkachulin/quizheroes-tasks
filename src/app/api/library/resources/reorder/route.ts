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

  let body: { sectionId?: unknown; resourceIds?: unknown };
  try {
    body = (await request.json()) as {
      sectionId?: unknown;
      resourceIds?: unknown;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.sectionId !== "string" || !body.sectionId.trim()) {
    return NextResponse.json({ error: "sectionId обязателен" }, { status: 400 });
  }
  const sectionId = body.sectionId.trim();

  if (!Array.isArray(body.resourceIds) || body.resourceIds.length === 0) {
    return NextResponse.json({ error: "resourceIds обязателен" }, { status: 400 });
  }
  if (!body.resourceIds.every((id) => typeof id === "string" && id.trim())) {
    return NextResponse.json({ error: "Некорректные resourceIds" }, { status: 400 });
  }

  const resourceIds = body.resourceIds as string[];
  const existing = await prisma.libraryResource.findMany({
    where: { sectionId },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((r) => r.id));
  if (
    resourceIds.length !== existingIds.size ||
    resourceIds.some((id) => !existingIds.has(id))
  ) {
    return NextResponse.json(
      { error: "Список материалов не совпадает с разделом" },
      { status: 400 },
    );
  }

  await prisma.$transaction([
    ...resourceIds.map((id, index) =>
      prisma.libraryResource.update({
        where: { id },
        data: { position: index },
      }),
    ),
    prisma.librarySection.update({
      where: { id: sectionId },
      data: { updatedAt: new Date() },
    }),
  ]);

  return NextResponse.json({ ok: true });
}
