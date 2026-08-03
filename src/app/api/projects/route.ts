import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  mapProjectListItem,
  normalizeOptionalText,
  normalizeProjectColor,
  projectListInclude,
} from "@/lib/projects";
import { verifySessionToken } from "@/lib/session";

async function requireSession() {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session };
}

export async function GET(request: Request) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const url = new URL(request.url);
  const includeArchived = url.searchParams.get("archived") === "1";

  const rows = await prisma.project.findMany({
    where: includeArchived ? undefined : { archived: false },
    include: projectListInclude,
    orderBy: [{ updatedAt: "desc" }, { name: "asc" }],
  });

  return NextResponse.json({
    projects: rows.map(mapProjectListItem),
  });
}

export async function POST(request: Request) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;
  const { session } = auth;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const name =
    typeof body.name === "string" ? body.name.trim() : "";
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

  const color = normalizeProjectColor(body.color);
  if (color === undefined && body.color !== undefined) {
    return NextResponse.json({ error: "Некорректный цвет проекта" }, { status: 400 });
  }

  const created = await prisma.project.create({
    data: {
      name,
      description: description ?? null,
      color: color ?? null,
      createdById: session!.userId,
    },
    include: projectListInclude,
  });

  return NextResponse.json(
    { project: mapProjectListItem(created) },
    { status: 201 },
  );
}
