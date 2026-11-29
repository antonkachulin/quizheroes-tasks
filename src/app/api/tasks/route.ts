import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { withTaskVisibility } from "@/lib/task-private";
import { taskListInclude } from "@/lib/task-list";
import { verifySessionToken } from "@/lib/session";
import { createTask } from "@/lib/task-service";
import { notifyTaskCreatedTelegram } from "@/lib/task-telegram-notify";
import {
  normalizeToUtcMondayKey,
  utcMondayKeyContaining,
  weekStartBoundsUtc,
} from "@/lib/week";

async function getSessionUserId(): Promise<string | null> {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  return session?.userId ?? null;
}

export async function GET(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const rawWeek = url.searchParams.get("week");
  const weekKey =
    normalizeToUtcMondayKey(rawWeek ?? "") ??
    utcMondayKeyContaining(new Date());
  const bounds = weekStartBoundsUtc(weekKey);

  const tasks = await prisma.task.findMany({
    where: withTaskVisibility(userId, {
      OR: [
        { status: "backlog" },
        {
          status: { in: ["week", "todo", "in_progress", "done"] },
          weekStart: { gte: bounds.gte, lt: bounds.lt },
        },
      ],
    }),
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    include: taskListInclude,
  });

  return NextResponse.json({ tasks });
}

export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json();
    const task = await prisma.$transaction((tx) =>
      createTask(tx, userId, body),
    );
    await notifyTaskCreatedTelegram({ ...task, creatorId: userId }).catch(
      () => {},
    );
    return NextResponse.json({ task }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Проверьте поля задачи и исполнителя" },
      { status: 400 },
    );
  }
}
