import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { withTaskVisibility } from "@/lib/task-private";
import { taskListInclude } from "@/lib/task-list";
import { verifySessionToken } from "@/lib/session";

export async function GET() {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const tasks = await prisma.task.findMany({
    where: withTaskVisibility(session.userId, {
      recurrenceActive: true,
      recurrenceIntervalDays: { gt: 0 },
    }),
    orderBy: { recurrenceNextDate: "asc" },
    include: taskListInclude,
  });

  return NextResponse.json({ tasks });
}
