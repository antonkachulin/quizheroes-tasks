import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { taskListInclude } from "./task-list";
import { mondayDateFromKey, normalizeToUtcMondayKey } from "./week";
import { computeInitialRecurrenceNextDateDays } from "./recurrence";

export const taskInput = z
  .object({
    title: z.string().trim().min(1).max(500),
    description: z.string().max(20000).default(""),
    status: z
      .enum(["todo", "in_progress", "done", "backlog", "week"])
      .default("todo"),
    priority: z.number().int().min(1).max(5).default(3),
    effort: z
      .union([
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(5),
        z.literal(8),
        z.literal(13),
      ])
      .default(3),
    dueDate: z.string().nullable().optional(),
    eventAt: z.string().nullable().optional(),
    assigneeId: z.string().nullable().optional(),
    weekStart: z.string().optional(),
    recurrenceIntervalDays: z.number().int().positive().nullable().optional(),
    isPrivate: z.boolean().default(false),
  })
  .strict();

export function parseDate(
  value: string | null | undefined,
  field: string,
): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error(`Invalid ${field}`);
  return date;
}

export async function validateTask(db: Prisma.TransactionClient, raw: unknown) {
  const input = taskInput.parse(raw);
  const weekKey = normalizeToUtcMondayKey(input.weekStart ?? "");
  if (input.status !== "backlog" && !weekKey)
    throw new Error("weekStart is required outside backlog");
  if (input.status === "backlog" && input.recurrenceIntervalDays)
    throw new Error("Повторение недоступно для бэклога");
  const assigneeId = input.assigneeId?.trim();
  if (
    assigneeId &&
    !(await db.user.findUnique({
      where: { id: assigneeId },
      select: { id: true },
    }))
  ) {
    throw new Error("Исполнитель не найден");
  }
  return {
    title: input.title,
    description: input.description.trim(),
    status: input.status,
    priority: input.priority,
    effort: input.effort,
    isPrivate: input.isPrivate,
    assigneeId: assigneeId || null,
    dueDate: parseDate(input.dueDate, "dueDate"),
    eventAt: parseDate(input.eventAt, "eventAt"),
    weekStart: input.status === "backlog" ? null : mondayDateFromKey(weekKey!),
    recurrenceActive: Boolean(input.recurrenceIntervalDays),
    recurrenceIntervalDays: input.recurrenceIntervalDays ?? null,
    recurrenceNextDate: input.recurrenceIntervalDays
      ? computeInitialRecurrenceNextDateDays(input.recurrenceIntervalDays)
      : null,
  };
}

export async function createTask(
  db: Prisma.TransactionClient,
  userId: string,
  raw: unknown,
) {
  const data = await validateTask(db, raw);
  // Serialize status ordering across all users without disclosing other tasks.
  await db.$executeRaw`SELECT pg_advisory_xact_lock(724811)`;
  const order = await db.task.aggregate({
    where: { status: data.status },
    _max: { sortOrder: true },
  });
  const task = await db.task.create({
    data: {
      ...data,
      userId,
      createdById: userId,
      sortOrder: (order._max.sortOrder ?? -1) + 1,
    },
    include: taskListInclude,
  });
  await syncTaskCalendar(db, task);
  return task;
}

// eventAt is retained as a compatibility mirror for existing task clients.
// Calendar queries and reminders use CalendarEvent, never the week's task list.
export async function syncTaskCalendar(
  db: Prisma.TransactionClient,
  task: {
    id: string;
    title: string;
    description: string;
    eventAt: Date | null;
    isPrivate: boolean;
    createdById: string | null;
    userId: string;
    assigneeId: string | null;
  },
) {
  if (!task.eventAt) {
    await db.calendarEvent.deleteMany({ where: { taskId: task.id } });
    return;
  }
  const creatorId = task.createdById ?? task.userId;
  const recipients = [
    ...new Set([
      creatorId,
      ...(!task.isPrivate && task.assigneeId ? [task.assigneeId] : []),
    ]),
  ];
  const previous = await db.calendarEvent.findUnique({
    where: { taskId: task.id },
  });
  const changed = previous?.startsAt.getTime() !== task.eventAt.getTime();
  const event = await db.calendarEvent.upsert({
    where: { taskId: task.id },
    create: {
      taskId: task.id,
      createdById: creatorId,
      title: task.title,
      description: task.description,
      startsAt: task.eventAt,
      isPrivate: task.isPrivate,
    },
    update: {
      title: task.title,
      description: task.description,
      startsAt: task.eventAt,
      isPrivate: task.isPrivate,
    },
  });
  await db.calendarRecipient.deleteMany({
    where: {
      eventId: event.id,
      ...(changed ? {} : { userId: { notIn: recipients } }),
    },
  });
  await db.calendarRecipient.createMany({
    data: recipients.map((userId) => ({ eventId: event.id, userId })),
    skipDuplicates: true,
  });
}
