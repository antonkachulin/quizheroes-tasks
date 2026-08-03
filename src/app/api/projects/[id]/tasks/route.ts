import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  normalizeOptionalText,
  parseOptionalDeadlineOffset,
  parseOptionalEffort,
  parseOptionalPriority,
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

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id: projectId } = await context.params;
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, archived: true },
  });
  if (!project) {
    return NextResponse.json({ error: "Проект не найден" }, { status: 404 });
  }
  if (project.archived) {
    return NextResponse.json(
      { error: "Нельзя добавлять задачи в архивный проект" },
      { status: 400 },
    );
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

  const description = normalizeOptionalText(body.description);
  if (description === undefined && body.description !== undefined) {
    return NextResponse.json({ error: "Некорректное описание" }, { status: 400 });
  }

  const priority = parseOptionalPriority(body.priority);
  if (!priority.ok) {
    return NextResponse.json({ error: priority.error }, { status: 400 });
  }
  const effort = parseOptionalEffort(body.effort);
  if (!effort.ok) {
    return NextResponse.json({ error: effort.error }, { status: 400 });
  }
  const deadlineOffsetDays = parseOptionalDeadlineOffset(body.deadlineOffsetDays);
  if (!deadlineOffsetDays.ok) {
    return NextResponse.json({ error: deadlineOffsetDays.error }, { status: 400 });
  }

  let assigneeId: string | null = null;
  if (body.assigneeId !== undefined && body.assigneeId !== null && body.assigneeId !== "") {
    if (typeof body.assigneeId !== "string") {
      return NextResponse.json({ error: "Некорректный исполнитель" }, { status: 400 });
    }
    const trimmed = body.assigneeId.trim();
    if (trimmed && trimmed.toLowerCase() !== "none") {
      const user = await prisma.user.findUnique({
        where: { id: trimmed },
        select: { id: true },
      });
      if (!user) {
        return NextResponse.json({ error: "Исполнитель не найден" }, { status: 400 });
      }
      assigneeId = user.id;
    }
  }

  const agg = await prisma.projectTask.aggregate({
    where: { projectId },
    _max: { position: true },
  });
  const position = (agg._max.position ?? -1) + 1;

  const task = await prisma.projectTask.create({
    data: {
      projectId,
      title,
      description: description ?? null,
      assigneeId,
      priority: priority.value,
      effort: effort.value,
      deadlineOffsetDays: deadlineOffsetDays.value,
      position,
    },
    include: {
      assignee: { select: { id: true, login: true, color: true } },
    },
  });

  await prisma.project.update({
    where: { id: projectId },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json({ task }, { status: 201 });
}
