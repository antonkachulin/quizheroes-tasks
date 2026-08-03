import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { dueDateFromOffsetDays, isAllowedProjectEffort } from "@/lib/projects";
import { verifySessionToken } from "@/lib/session";
import {
  mondayDateFromKey,
  utcMondayKeyContaining,
  weekStartBoundsUtc,
} from "@/lib/week";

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
  const { session } = auth;

  const { id: projectId } = await context.params;

  let force = false;
  try {
    const body = (await request.json().catch(() => null)) as {
      force?: unknown;
    } | null;
    force = body?.force === true;
  } catch {
    force = false;
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      tasks: {
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (!project) {
    return NextResponse.json({ error: "Проект не найден" }, { status: 404 });
  }
  if (project.archived) {
    return NextResponse.json(
      { error: "Нельзя запускать архивный проект" },
      { status: 400 },
    );
  }
  if (project.tasks.length === 0) {
    return NextResponse.json(
      { error: "В проекте нет задач для запуска" },
      { status: 400 },
    );
  }

  const weekKey = utcMondayKeyContaining(new Date());
  const weekStart = mondayDateFromKey(weekKey);
  const bounds = weekStartBoundsUtc(weekKey);

  const existingLaunch = await prisma.projectLaunch.findFirst({
    where: {
      projectId,
      weekStart: { gte: bounds.gte, lt: bounds.lt },
    },
    select: { id: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });

  if (existingLaunch && !force) {
    return NextResponse.json(
      {
        error: "Этот проект уже запускался в текущую неделю",
        alreadyLaunched: true,
        launchId: existingLaunch.id,
        weekStart: weekKey,
        taskCount: project.tasks.length,
      },
      { status: 409 },
    );
  }

  const now = new Date();
  const launchedById = session!.userId;

  const result = await prisma.$transaction(async (tx) => {
    const agg = await tx.task.aggregate({
      where: { status: "week" },
      _max: { sortOrder: true },
    });
    let sortOrder = (agg._max.sortOrder ?? -1) + 1;

    const createdTaskIds: string[] = [];
    for (const pt of project.tasks) {
      const priority =
        typeof pt.priority === "number" && pt.priority >= 1 && pt.priority <= 5
          ? pt.priority
          : 3;
      const effort =
        typeof pt.effort === "number" && isAllowedProjectEffort(pt.effort)
          ? pt.effort
          : 3;
      const dueDate =
        pt.deadlineOffsetDays != null
          ? dueDateFromOffsetDays(now, pt.deadlineOffsetDays)
          : null;

      const created = await tx.task.create({
        data: {
          title: pt.title,
          description: pt.description?.trim() ? pt.description : "",
          status: "week",
          sortOrder,
          isPrivate: false,
          priority,
          effort,
          dueDate,
          weekStart,
          userId: launchedById,
          createdById: launchedById,
          assigneeId: pt.assigneeId,
        },
        select: { id: true },
      });
      createdTaskIds.push(created.id);
      sortOrder += 1;
    }

    const launch = await tx.projectLaunch.create({
      data: {
        projectId,
        launchedById,
        weekStart,
      },
      select: { id: true, createdAt: true, weekStart: true },
    });

    await tx.project.update({
      where: { id: projectId },
      data: { updatedAt: now },
    });

    return { launch, createdTaskIds };
  });

  return NextResponse.json({
    ok: true,
    weekStart: weekKey,
    taskCount: result.createdTaskIds.length,
    taskIds: result.createdTaskIds,
    launch: result.launch,
    forced: force && Boolean(existingLaunch),
  });
}
