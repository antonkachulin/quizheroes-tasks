import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { taskVisibilityFilter } from "./task-private";
import { belgradeDay, belgradeInstant } from "./calendar-time";

export const eventInput = z
  .object({
    title: z.string().trim().min(1).max(500),
    description: z.string().max(20000).default(""),
    startsAt: z.string().datetime({ offset: true }),
    allDay: z.boolean().default(false),
    timeZone: z.literal("Europe/Belgrade").default("Europe/Belgrade"),
    isPrivate: z.boolean().default(false),
    recipientIds: z.array(z.string().min(1)).max(100).default([]),
  })
  .strict();

export function eventVisibility(
  userId: string,
): Prisma.CalendarEventWhereInput {
  return {
    AND: [
      { OR: [{ isPrivate: false }, { createdById: userId }] },
      {
        OR: [{ taskId: null }, { task: { is: taskVisibilityFilter(userId) } }],
      },
    ],
  };
}

export async function validateEvent(
  db: Prisma.TransactionClient,
  raw: unknown,
  userId: string,
) {
  const input = eventInput.parse(raw);
  if (input.allDay)
    input.startsAt = belgradeInstant(
      belgradeDay(new Date(input.startsAt)),
    ).toISOString();
  const recipientIds = input.isPrivate
    ? [userId]
    : [...new Set([userId, ...input.recipientIds])];
  const count = await db.user.count({ where: { id: { in: recipientIds } } });
  if (count !== recipientIds.length) throw new Error("Получатель не найден");
  return { ...input, recipientIds };
}

export async function createEvent(
  db: Prisma.TransactionClient,
  userId: string,
  raw: unknown,
) {
  const { recipientIds, ...input } = await validateEvent(db, raw, userId);
  return db.calendarEvent.create({
    data: {
      ...input,
      startsAt: new Date(input.startsAt),
      createdById: userId,
      recipients: { create: recipientIds.map((userId) => ({ userId })) },
    },
  });
}

export const eventInclude = {
  recipients: { select: { userId: true, user: { select: { login: true } } } },
} as const;
