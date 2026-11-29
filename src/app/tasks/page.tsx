import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { verifySessionToken } from "@/lib/session";
import { taskListInclude } from "@/lib/task-list";
import { withTaskVisibility } from "@/lib/task-private";
import {
  normalizeToUtcMondayKey,
  utcMondayKeyContaining,
  weekStartBoundsUtc,
} from "@/lib/week";
import LogoutButton from "./logout-button";
import TasksClient from "./tasks-client";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string }>;
}) {
  const sessionCookie = (await cookies()).get("session")?.value;
  const session = verifySessionToken(sessionCookie);

  if (!session) {
    redirect("/login");
  }

  const params = await searchParams;
  const weekMondayKey =
    normalizeToUtcMondayKey(params.week ?? "") ??
    utcMondayKeyContaining(new Date());

  const bounds = weekStartBoundsUtc(weekMondayKey);

  const tasks = await prisma.task.findMany({
    where: withTaskVisibility(session.userId, {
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

  const dbUser = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { telegramChatId: true },
  });
  const telegramConnected =
    dbUser?.telegramChatId != null && dbUser.telegramChatId !== "";

  return (
    <div className="flex min-h-screen flex-col bg-[#eef2f7]">
      <header className="flex shrink-0 border-b border-slate-200/70 bg-white">
        <div className="mx-auto flex w-full max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <h1 className="text-lg font-semibold text-slate-900">Tasks</h1>
          <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-500">
            <span className="shrink-0">Вы вошли как:</span>
            <span className="min-w-0 truncate font-semibold text-slate-900">
              {session.login}
            </span>
            </span>
            <a href="/integrations" className="text-sm text-slate-600">ChatGPT</a>
          <LogoutButton />
          </div>
        </div>
      </header>
      <TasksClient
        initialTasks={tasks}
        weekMondayKey={weekMondayKey}
        currentUserId={session.userId}
        telegramConnected={telegramConnected}
        isAdmin={session.role === "admin"}
      />
    </div>
  );
}

