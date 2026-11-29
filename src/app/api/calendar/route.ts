import { prisma } from "@/lib/prisma";
import { sessionUser, sameOrigin } from "@/lib/request-auth";
import { createEvent, eventInclude, eventVisibility } from "@/lib/calendar";

export async function GET(request: Request) {
  const user = await sessionUser();
  if (!user) return new Response(null, { status: 401 });
  const query = new URL(request.url).searchParams;
  const from = new Date(query.get("from") ?? ""),
    to = new Date(query.get("to") ?? "");
  if (
    !Number.isFinite(from.getTime()) ||
    !Number.isFinite(to.getTime()) ||
    to <= from ||
    to.getTime() - from.getTime() > 63 * 86400000
  )
    return Response.json({ error: "Invalid range" }, { status: 400 });
  const offset = Number(query.get("offset") ?? 0);
  if (!Number.isInteger(offset) || offset < 0)
    return new Response(null, { status: 400 });
  const events = await prisma.calendarEvent.findMany({
    where: {
      AND: [eventVisibility(user.id), { startsAt: { gte: from, lt: to } }],
    },
    include: eventInclude,
    orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    take: 200,
    skip: offset,
  });
  return Response.json({
    events,
    nextOffset: events.length === 200 ? offset + 200 : null,
  });
}

export async function POST(request: Request) {
  const user = await sessionUser();
  if (!user) return new Response(null, { status: 401 });
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  try {
    const raw = await request.json();
    const event = await prisma.$transaction((tx) =>
      createEvent(tx, user.id, raw),
    );
    return Response.json({ event }, { status: 201 });
  } catch {
    return Response.json(
      { error: "Проверьте название, дату и получателей" },
      { status: 400 },
    );
  }
}
