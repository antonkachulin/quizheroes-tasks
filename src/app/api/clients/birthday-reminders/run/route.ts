import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { runClientBirthdayReminders } from "@/lib/client-birthday-reminders";
import { verifySessionToken } from "@/lib/session";

export async function POST() {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const result = await runClientBirthdayReminders();
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Не удалось выполнить проверку дней рождения" },
      { status: 500 },
    );
  }
}
