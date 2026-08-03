import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { listClientBirthdayEvents } from "@/lib/client-birthday-reminders";
import { verifySessionToken } from "@/lib/session";

export async function GET(request: Request) {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const yearRaw = searchParams.get("year");
  const monthRaw = searchParams.get("month");
  const year = yearRaw != null ? Number(yearRaw) : NaN;
  const month = monthRaw != null ? Number(monthRaw) : NaN;

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return NextResponse.json(
      { error: "Укажите year и month (1–12)" },
      { status: 400 },
    );
  }

  try {
    const events = await listClientBirthdayEvents({ year, month });
    return NextResponse.json({ events });
  } catch {
    return NextResponse.json(
      { error: "Не удалось загрузить дни рождения" },
      { status: 500 },
    );
  }
}
