import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  librarySectionListInclude,
  normalizeLibraryColor,
  normalizeLibraryIcon,
  normalizeOptionalText,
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

export async function GET() {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const sections = await prisma.librarySection.findMany({
    include: librarySectionListInclude,
    orderBy: [{ position: "asc" }, { name: "asc" }],
  });

  return NextResponse.json({ sections });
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

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "Название обязательно" }, { status: 400 });
  }
  if (name.length > 200) {
    return NextResponse.json(
      { error: "Название не длиннее 200 символов" },
      { status: 400 },
    );
  }

  const description = normalizeOptionalText(body.description);
  if (description === undefined && body.description !== undefined) {
    return NextResponse.json({ error: "Некорректное описание" }, { status: 400 });
  }

  const color = normalizeLibraryColor(body.color);
  if (color === undefined && body.color !== undefined) {
    return NextResponse.json({ error: "Некорректный цвет" }, { status: 400 });
  }

  const icon = normalizeLibraryIcon(body.icon);
  if (icon === undefined && body.icon !== undefined) {
    return NextResponse.json({ error: "Некорректная иконка" }, { status: 400 });
  }

  const agg = await prisma.librarySection.aggregate({
    _max: { position: true },
  });
  const position = (agg._max.position ?? -1) + 1;

  const section = await prisma.librarySection.create({
    data: {
      name,
      description: description ?? null,
      color: color ?? null,
      icon: icon ?? "book",
      position,
      createdById: auth.session!.userId,
    },
    include: librarySectionListInclude,
  });

  return NextResponse.json({ section }, { status: 201 });
}
