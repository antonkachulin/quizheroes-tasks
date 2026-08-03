import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  normalizeOptionalText,
  normalizeProjectColor,
  projectDetailInclude,
} from "@/lib/projects";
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

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id } = await context.params;
  const project = await prisma.project.findUnique({
    where: { id },
    include: projectDetailInclude,
  });
  if (!project) {
    return NextResponse.json({ error: "Проект не найден" }, { status: 404 });
  }
  return NextResponse.json({ project });
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;
  const { session } = auth;

  const { id } = await context.params;
  const existing = await prisma.project.findUnique({
    where: { id },
    select: { id: true, archived: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Проект не найден" }, { status: 404 });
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
    archived?: boolean;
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
    const color = normalizeProjectColor(body.color);
    if (color === undefined) {
      return NextResponse.json({ error: "Некорректный цвет проекта" }, { status: 400 });
    }
    data.color = color;
  }

  if (body.archived !== undefined) {
    if (session!.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (typeof body.archived !== "boolean") {
      return NextResponse.json({ error: "archived: ожидается boolean" }, { status: 400 });
    }
    data.archived = body.archived;
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Нет полей для обновления" }, { status: 400 });
  }

  const project = await prisma.project.update({
    where: { id },
    data,
    include: projectDetailInclude,
  });

  return NextResponse.json({ project });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;
  const { session } = auth;

  if (session!.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.project.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Проект не найден" }, { status: 404 });
  }

  await prisma.project.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
