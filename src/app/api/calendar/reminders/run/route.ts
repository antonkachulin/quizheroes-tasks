import { runCalendarReminders } from "@/lib/calendar-reminders";
import { equalSecret } from "@/lib/oauth";
import { sessionUser, sameOrigin } from "@/lib/request-auth";

export async function POST(request: Request) {
  const secret = process.env.CALENDAR_CRON_SECRET;
  const cron = Boolean(
    secret &&
    equalSecret(request.headers.get("authorization") ?? "", `Bearer ${secret}`),
  );
  if (!cron) {
    const user = await sessionUser();
    if (!user || user.role !== "admin" || !sameOrigin(request))
      return new Response(null, { status: 403 });
  }
  return Response.json(await runCalendarReminders());
}
