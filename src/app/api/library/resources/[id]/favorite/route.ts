import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { verifySessionToken } from "@/lib/session";

type RouteContext = { params: Promise<{ id: string }> };

async function requireSession() {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session };
}

export async function POST(_request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id: resourceId } = await context.params;
  const resource = await prisma.libraryResource.findUnique({
    where: { id: resourceId },
    select: { id: true },
  });
  if (!resource) {
    return NextResponse.json({ error: "Материал не найден" }, { status: 404 });
  }

  await prisma.libraryFavorite.upsert({
    where: {
      userId_resourceId: {
        userId: auth.session!.userId,
        resourceId,
      },
    },
    update: {},
    create: {
      userId: auth.session!.userId,
      resourceId,
    },
  });

  return NextResponse.json({ ok: true, isFavorite: true });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id: resourceId } = await context.params;
  await prisma.libraryFavorite.deleteMany({
    where: {
      userId: auth.session!.userId,
      resourceId,
    },
  });

  return NextResponse.json({ ok: true, isFavorite: false });
}
