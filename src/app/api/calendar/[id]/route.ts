import { prisma } from "@/lib/prisma";
import { sessionUser, sameOrigin } from "@/lib/request-auth";
import { eventVisibility, validateEvent } from "@/lib/calendar";
import { syncTaskCalendar } from "@/lib/task-service";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await sessionUser();
  if (!user) return new Response(null, { status: 401 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const { id } = await params;
  try {
    const raw = await request.json();
    const event = await prisma.$transaction(async (tx) => {
      const existing = await tx.calendarEvent.findFirst({
        where: { id, AND: [eventVisibility(user.id)] },
      });
      if (
        !existing ||
        (existing.taskId === null && existing.createdById !== user.id)
      )
        throw new Error("Not found");
      const { recipientIds, ...input } = await validateEvent(tx, raw, user.id);
      if (existing.taskId) {
        // Linked event privacy/content/recipients are controlled by its task.
        const task = await tx.task.update({
          where: { id: existing.taskId },
          data: { eventAt: new Date(input.startsAt) },
        });
        await syncTaskCalendar(tx, task);
        return tx.calendarEvent.findUnique({ where: { id } });
      }
      const changed =
        existing.startsAt.getTime() !== new Date(input.startsAt).getTime();
      await tx.calendarRecipient.deleteMany({
        where: {
          eventId: id,
          ...(changed ? {} : { userId: { notIn: recipientIds } }),
        },
      });
      await tx.calendarRecipient.createMany({
        data: recipientIds.map((userId) => ({ eventId: id, userId })),
        skipDuplicates: true,
      });
      return tx.calendarEvent.update({
        where: { id },
        data: { ...input, startsAt: new Date(input.startsAt) },
      });
    });
    return Response.json({ event });
  } catch {
    return Response.json(
      { error: "Не удалось изменить событие" },
      { status: 400 },
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await sessionUser();
  if (!user) return new Response(null, { status: 401 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const { id } = await params;
  const removed = await prisma.$transaction(async (tx) => {
    const event = await tx.calendarEvent.findFirst({
      where: { id, AND: [eventVisibility(user.id)] },
    });
    if (!event || (event.taskId === null && event.createdById !== user.id))
      return false;
    if (event.taskId)
      await tx.task.update({
        where: { id: event.taskId },
        data: { eventAt: null },
      });
    await tx.calendarEvent.delete({ where: { id } });
    return true;
  });
  return new Response(null, { status: removed ? 204 : 404 });
}
