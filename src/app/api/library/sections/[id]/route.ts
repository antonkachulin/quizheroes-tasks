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

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if ("error" in auth && auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.librarySection.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Раздел не найден" }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const data: {
    name?: string;
    description?: string | null;
    color?: string | null;
    icon?: string | null;
  } = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return NextResponse.json({ error: "Название обязательно" }, { status: 400 });
    }
    const name = body.name.trim();
    if (name.length > 200) {
      return NextResponse.json(
        { error: "Название не длиннее 200 символов" },
        { status: 400 },
      );
    }
    data.name = name;
  }

  if (body.description !== undefined) {
    const description = normalizeOptionalText(body.description);
    if (description === undefined) {
      return NextResponse.json({ error: "Некорректное описание" }, { status: 400 });
    }
    data.description = description;
  }

  if (body.color !== undefined) {
    const color = normalizeLibraryColor(body.color);
    if (color === undefined) {
      return NextResponse.json({ error: "Некорректный цвет" }, { status: 400 });
    }
    data.color = color;
  }

  if (body.icon !== undefined) {
    const icon = normalizeLibraryIcon(body.icon);
    if (icon === undefined) {
      return NextResponse.json({ error: "Некорректная иконка" }, { status: 400 });
    }
    data.icon = icon;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Нет полей для обновления" }, { status: 400 });
  }

  const section = await prisma.librarySection.update({
    where: { id },
    data,
    include: librarySectionListInclude,
  });

  return NextResponse.json({ section });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireAdmin();
  if ("error" in auth && auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.librarySection.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Раздел не найден" }, { status: 404 });
  }

  await prisma.librarySection.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
