import { prisma } from "./prisma";
import { telegramBot } from "./telegram";
import { belgradeDay, belgradeInstant } from "./calendar-time";
import { eventVisibility } from "./calendar";

export async function runCalendarReminders(
  now = new Date(),
  send:
    ((chatId: string, text: string) => Promise<unknown>) | null = telegramBot
    ? (chatId, text) => telegramBot!.sendMessage(chatId, text)
    : null,
) {
  if (!send) return { sent: 0, skipped: "Telegram disabled" };
  const today = belgradeDay(now);
  const pending = await prisma.calendarRecipient.findMany({
    where: {
      deliveryState: "pending",
      user: { telegramChatId: { not: null }, NOT: { telegramChatId: "" } },
      event: {
        startsAt: { lte: now, gte: belgradeInstant(today, "00:00") },
      },
    },
    include: {
      user: { select: { telegramChatId: true } },
      event: {
        include: {
          task: {
            select: { isPrivate: true, createdById: true, userId: true },
          },
        },
      },
    },
    take: 500,
  });
  let sent = 0;
  for (const row of pending) {
    const event = row.event;
    if (belgradeDay(event.startsAt) !== today || !row.user.telegramChatId)
      continue;
    if (
      (event.isPrivate && event.createdById !== row.userId) ||
      (event.task?.isPrivate &&
        (event.task.createdById ?? event.task.userId) !== row.userId)
    )
      continue;
    const claimed = await prisma.calendarRecipient.updateMany({
      where: {
        eventId: row.eventId,
        userId: row.userId,
        deliveryState: "pending",
        event: {
          AND: [eventVisibility(row.userId), { updatedAt: event.updatedAt }],
        },
      },
      data: { deliveryState: "sending" },
    });
    if (!claimed.count) continue;
    try {
      const when = event.allDay
        ? "Сегодня"
        : event.startsAt.toLocaleString("ru-RU", {
            timeZone: "Europe/Belgrade",
            dateStyle: "short",
            timeStyle: "short",
          });
      await send(
        row.user.telegramChatId,
        `📅 Напоминание: ${event.title}\n${when} (Белград)${event.description ? `\n\n${event.description}` : ""}`.slice(
          0,
          4096,
        ),
      );
      await prisma.calendarRecipient.update({
        where: { eventId_userId: { eventId: row.eventId, userId: row.userId } },
        data: { deliveryState: "sent", sentAt: now },
      });
      sent++;
    } catch {
      // Telegram has no idempotency keys. An ambiguous timeout must not trigger duplicates.
      await prisma.calendarRecipient.updateMany({
        where: {
          eventId: row.eventId,
          userId: row.userId,
          deliveryState: "sending",
        },
        data: { deliveryState: "uncertain" },
      });
    }
  }
  return { sent };
}
