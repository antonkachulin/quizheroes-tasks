import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  isLibraryResourceType,
  libraryResourceInclude,
  normalizeOptionalText,
  parseSafeHttpUrl,
} from "@/lib/library";
import { verifySessionToken } from "@/lib/session";

type RouteContext = { params: Promise<{ id: string }> };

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

function mapResourceWithFavorite<
  T extends { favorites?: Array<{ userId: string }> },
>(resource: T, userId: string) {
  const { favorites: _fav, ...rest } = resource as T & {
    favorites?: Array<{ userId: string }>;
  };
  return {
    ...rest,
    isFavorite: Array.isArray(resource.favorites)
      ? resource.favorites.some((f) => f.userId === userId)
      : false,
  };
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if ("error" in auth && auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.libraryResource.findUnique({
    where: { id },
    select: { id: true, sectionId: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Материал не найден" }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const data: {
    title?: string;
    description?: string | null;
    url?: string;
    type?: string;
    sectionId?: string;
    isImportant?: boolean;
    position?: number;
  } = {};

  if (body.title !== undefined) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return NextResponse.json({ error: "Название обязательно" }, { status: 400 });
    }
    data.title = body.title.trim();
  }

  if (body.description !== undefined) {
    const description = normalizeOptionalText(body.description);
    if (description === undefined) {
      return NextResponse.json({ error: "Некорректное описание" }, { status: 400 });
    }
    data.description = description;
  }

  if (body.url !== undefined) {
    const urlParsed = parseSafeHttpUrl(body.url);
    if (!urlParsed.ok) {
      return NextResponse.json({ error: urlParsed.error }, { status: 400 });
    }
    data.url = urlParsed.value;
  }

  if (body.type !== undefined) {
    if (!isLibraryResourceType(body.type)) {
      return NextResponse.json({ error: "Некорректный тип" }, { status: 400 });
    }
    data.type = body.type;
  }

  if (body.isImportant !== undefined) {
    if (typeof body.isImportant !== "boolean") {
      return NextResponse.json(
        { error: "isImportant: ожидается boolean" },
        { status: 400 },
      );
    }
    data.isImportant = body.isImportant;
  }

  if (body.sectionId !== undefined) {
    if (typeof body.sectionId !== "string" || !body.sectionId.trim()) {
      return NextResponse.json({ error: "Раздел обязателен" }, { status: 400 });
    }
    const sectionId = body.sectionId.trim();
    const section = await prisma.librarySection.findUnique({
      where: { id: sectionId },
      select: { id: true },
    });
    if (!section) {
      return NextResponse.json({ error: "Раздел не найден" }, { status: 400 });
    }
    data.sectionId = sectionId;
    if (sectionId !== existing.sectionId) {
      const agg = await prisma.libraryResource.aggregate({
        where: { sectionId },
        _max: { position: true },
      });
      data.position = (agg._max.position ?? -1) + 1;
    }
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Нет полей для обновления" }, { status: 400 });
  }

  const updated = await prisma.libraryResource.update({
    where: { id },
    data,
    include: {
      ...libraryResourceInclude,
      favorites: {
        where: { userId: auth.session!.userId },
        select: { userId: true },
      },
    },
  });

  const touchIds = new Set([existing.sectionId, updated.sectionId]);
  await prisma.$transaction(
    [...touchIds].map((sectionId) =>
      prisma.librarySection.update({
        where: { id: sectionId },
        data: { updatedAt: new Date() },
      }),
    ),
  );

  return NextResponse.json({
    resource: mapResourceWithFavorite(updated, auth.session!.userId),
  });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if ("error" in auth && auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.libraryResource.findUnique({
    where: { id },
    select: { id: true, sectionId: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Материал не найден" }, { status: 404 });
  }

  await prisma.libraryResource.delete({ where: { id } });
  await prisma.librarySection.update({
    where: { id: existing.sectionId },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
