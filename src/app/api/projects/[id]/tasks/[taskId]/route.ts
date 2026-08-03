import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  normalizeOptionalText,
  parseOptionalDeadlineOffset,
  parseOptionalEffort,
  parseOptionalPriority,
} from "@/lib/projects";
import { verifySessionToken } from "@/lib/session";

type RouteContext = { params: Promise<{ id: string; taskId: string }> };

async function requireSession() {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  return { session };
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id: projectId, taskId } = await context.params;
  const existing = await prisma.projectTask.findFirst({
    where: { id: taskId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Задача проекта не найдена" }, { status: 404 });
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
    assigneeId?: string | null;
    priority?: number | null;
    effort?: number | null;
    deadlineOffsetDays?: number | null;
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

  if (body.priority !== undefined) {
    const priority = parseOptionalPriority(body.priority);
    if (!priority.ok) {
      return NextResponse.json({ error: priority.error }, { status: 400 });
    }
    data.priority = priority.value;
  }

  if (body.effort !== undefined) {
    const effort = parseOptionalEffort(body.effort);
    if (!effort.ok) {
      return NextResponse.json({ error: effort.error }, { status: 400 });
    }
    data.effort = effort.value;
  }

  if (body.deadlineOffsetDays !== undefined) {
    const offset = parseOptionalDeadlineOffset(body.deadlineOffsetDays);
    if (!offset.ok) {
      return NextResponse.json({ error: offset.error }, { status: 400 });
    }
    data.deadlineOffsetDays = offset.value;
  }

  if (body.assigneeId !== undefined) {
    if (body.assigneeId === null || body.assigneeId === "" || body.assigneeId === "none") {
      data.assigneeId = null;
    } else if (typeof body.assigneeId === "string") {
      const user = await prisma.user.findUnique({
        where: { id: body.assigneeId.trim() },
        select: { id: true },
      });
      if (!user) {
        return NextResponse.json({ error: "Исполнитель не найден" }, { status: 400 });
      }
      data.assigneeId = user.id;
    } else {
      return NextResponse.json({ error: "Некорректный исполнитель" }, { status: 400 });
    }
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Нет полей для обновления" }, { status: 400 });
  }

  const task = await prisma.projectTask.update({
    where: { id: taskId },
    data,
    include: {
      assignee: { select: { id: true, login: true, color: true } },
    },
  });

  await prisma.project.update({
    where: { id: projectId },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json({ task });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id: projectId, taskId } = await context.params;
  const existing = await prisma.projectTask.findFirst({
    where: { id: taskId, projectId },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Задача проекта не найдена" }, { status: 404 });
  }

  await prisma.projectTask.delete({ where: { id: taskId } });
  await prisma.project.update({
    where: { id: projectId },
    data: { updatedAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
