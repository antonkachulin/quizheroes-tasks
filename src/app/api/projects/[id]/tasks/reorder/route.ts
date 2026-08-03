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

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true },
  });
  if (!project) {
    return NextResponse.json({ error: "Проект не найден" }, { status: 404 });
  }

  let body: { taskIds?: unknown };
  try {
    body = (await request.json()) as { taskIds?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(body.taskIds) || body.taskIds.length === 0) {
    return NextResponse.json({ error: "taskIds обязателен" }, { status: 400 });
  }
  if (!body.taskIds.every((id) => typeof id === "string" && id.trim() !== "")) {
    return NextResponse.json({ error: "Некорректные taskIds" }, { status: 400 });
  }

  const taskIds = body.taskIds as string[];
  const existing = await prisma.projectTask.findMany({
    where: { projectId },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((t) => t.id));
  if (
    taskIds.length !== existingIds.size ||
    taskIds.some((id) => !existingIds.has(id))
  ) {
    return NextResponse.json(
      { error: "Список задач не совпадает с проектом" },
      { status: 400 },
    );
  }

  await prisma.$transaction([
    ...taskIds.map((id, index) =>
      prisma.projectTask.update({
        where: { id },
        data: { position: index },
      }),
    ),
    prisma.project.update({
      where: { id: projectId },
      data: { updatedAt: new Date() },
    }),
  ]);

  return NextResponse.json({ ok: true });
}
