import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  detectLibraryResourceType,
  isLibraryResourceType,
  libraryResourceInclude,
  normalizeOptionalText,
  parseSafeHttpUrl,
} from "@/lib/library";
import { verifySessionToken } from "@/lib/session";

async function requireSession() {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session };
}

function mapResourceWithFavorite<
  T extends { id: string; favorites?: Array<{ userId: string }> },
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

export async function GET(request: Request) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;
  const userId = auth.session!.userId;

  const url = new URL(request.url);
  const sectionId = url.searchParams.get("sectionId")?.trim() || null;
  const importantOnly = url.searchParams.get("important") === "1";
  const favoritesOnly = url.searchParams.get("favorites") === "1";
  const type = url.searchParams.get("type")?.trim() || null;

  if (type && !isLibraryResourceType(type)) {
    return NextResponse.json({ error: "Некорректный тип" }, { status: 400 });
  }

  const resources = await prisma.libraryResource.findMany({
    where: {
      ...(sectionId ? { sectionId } : {}),
      ...(importantOnly ? { isImportant: true } : {}),
      ...(favoritesOnly
        ? { favorites: { some: { userId } } }
        : {}),
      ...(type ? { type } : {}),
    },
    include: {
      ...libraryResourceInclude,
      favorites: {
        where: { userId },
        select: { userId: true },
      },
    },
    orderBy: [{ position: "asc" }, { title: "asc" }],
  });

  return NextResponse.json({
    resources: resources.map((r) => mapResourceWithFavorite(r, userId)),
  });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;
  if (auth.session!.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) {
    return NextResponse.json({ error: "Название обязательно" }, { status: 400 });
  }

  const sectionId =
    typeof body.sectionId === "string" ? body.sectionId.trim() : "";
  if (!sectionId) {
    return NextResponse.json({ error: "Раздел обязателен" }, { status: 400 });
  }

  const section = await prisma.librarySection.findUnique({
    where: { id: sectionId },
    select: { id: true },
  });
  if (!section) {
    return NextResponse.json({ error: "Раздел не найден" }, { status: 400 });
  }

  const urlParsed = parseSafeHttpUrl(body.url);
  if (!urlParsed.ok) {
    return NextResponse.json({ error: urlParsed.error }, { status: 400 });
  }

  let type = body.type;
  if (type === undefined || type === null || type === "") {
    type = detectLibraryResourceType(urlParsed.value);
  }
  if (!isLibraryResourceType(type)) {
    return NextResponse.json({ error: "Некорректный тип" }, { status: 400 });
  }

  const description = normalizeOptionalText(body.description);
  if (description === undefined && body.description !== undefined) {
    return NextResponse.json({ error: "Некорректное описание" }, { status: 400 });
  }

  const isImportant = body.isImportant === true;

  const agg = await prisma.libraryResource.aggregate({
    where: { sectionId },
    _max: { position: true },
  });
  const position = (agg._max.position ?? -1) + 1;

  const created = await prisma.libraryResource.create({
    data: {
      title,
      description: description ?? null,
      url: urlParsed.value,
      type,
      sectionId,
      isImportant,
      position,
      createdById: auth.session!.userId,
    },
    include: {
      ...libraryResourceInclude,
      favorites: {
        where: { userId: auth.session!.userId },
        select: { userId: true },
      },
    },
  });

  await prisma.librarySection.update({
    where: { id: sectionId },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json(
    { resource: mapResourceWithFavorite(created, auth.session!.userId) },
    { status: 201 },
  );
}
