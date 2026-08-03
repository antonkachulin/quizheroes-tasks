import {
  addCalendarDays,
  belgradeYmd,
  computeBirthdayAge,
  formatBirthdayCalendarLabel,
  formatBirthdayDayTelegramMessage,
  formatBirthdayWeekTelegramMessage,
  isValidCalendarDay,
  wasSentOnBelgradeDay,
} from "@/lib/client-birthdays";
import { notifyAdminsTelegram } from "@/lib/client-telegram-notify";
import { prisma } from "@/lib/prisma";

function sortedTagNames(
  tags: Array<{ tag: { name: string; sortOrder: number } }>,
): string[] {
  return [...tags]
    .map((row) => row.tag)
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "ru"),
    )
    .map((t) => t.name);
}

export async function listClientBirthdayEvents(params: {
  year: number;
  month: number;
}) {
  const { year, month } = params;
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    throw new Error("Invalid year/month");
  }

  const clients = await prisma.client.findMany({
    where: {
      status: { not: "archive" },
      birthMonth: month,
      birthDay: { not: null },
    },
    select: {
      id: true,
      name: true,
      birthDay: true,
      birthMonth: true,
      birthYear: true,
    },
    orderBy: [{ birthDay: "asc" }, { name: "asc" }],
  });

  const events = [];
  for (const client of clients) {
    if (client.birthDay == null || client.birthMonth == null) continue;
    if (!isValidCalendarDay(year, client.birthMonth, client.birthDay)) {
      continue;
    }
    const age = computeBirthdayAge(client.birthYear, year);
    events.push({
      id: client.id,
      clientId: client.id,
      name: client.name,
      birthDay: client.birthDay,
      birthMonth: client.birthMonth,
      birthYear: client.birthYear,
      age,
      label: formatBirthdayCalendarLabel(client.name, age),
      date: `${year}-${String(month).padStart(2, "0")}-${String(client.birthDay).padStart(2, "0")}`,
    });
  }

  return events;
}

export async function runClientBirthdayReminders(now: Date = new Date()) {
  const today = belgradeYmd(now);
  const inWeek = addCalendarDays(today, 7);

  const clients = await prisma.client.findMany({
    where: {
      status: { not: "archive" },
      birthDay: { not: null },
      birthMonth: { not: null },
      OR: [
        { birthMonth: today.month, birthDay: today.day },
        { birthMonth: inWeek.month, birthDay: inWeek.day },
      ],
    },
    select: {
      id: true,
      name: true,
      birthDay: true,
      birthMonth: true,
      birthYear: true,
      birthdayWeekReminderSentAt: true,
      birthdayDayReminderSentAt: true,
      tags: {
        include: {
          tag: { select: { name: true, sortOrder: true } },
        },
      },
    },
  });

  let checkedCount = 0;
  let weekNotifiedCount = 0;
  let dayNotifiedCount = 0;
  let telegramRecipients = 0;

  for (const client of clients) {
    if (client.birthDay == null || client.birthMonth == null) continue;
    checkedCount += 1;

    const tagNames = sortedTagNames(client.tags);
    const isBirthdayToday =
      client.birthMonth === today.month && client.birthDay === today.day;
    const isBirthdayInWeek =
      client.birthMonth === inWeek.month && client.birthDay === inWeek.day;

    if (
      isBirthdayInWeek &&
      !wasSentOnBelgradeDay(client.birthdayWeekReminderSentAt, now)
    ) {
      try {
        const text = formatBirthdayWeekTelegramMessage({
          name: client.name,
          birthDay: client.birthDay,
          birthMonth: client.birthMonth,
          tagNames,
        });
        const result = await notifyAdminsTelegram(text);
        if (result.telegramRecipients > 0) {
          telegramRecipients += result.telegramRecipients;
          weekNotifiedCount += 1;
          await prisma.client.update({
            where: { id: client.id },
            data: { birthdayWeekReminderSentAt: now },
          });
        }
      } catch {
        /* retry next run */
      }
    }

    if (
      isBirthdayToday &&
      !wasSentOnBelgradeDay(client.birthdayDayReminderSentAt, now)
    ) {
      try {
        const text = formatBirthdayDayTelegramMessage({
          name: client.name,
          birthDay: client.birthDay,
          birthMonth: client.birthMonth,
          birthYear: client.birthYear,
          displayYear: today.year,
          tagNames,
        });
        const result = await notifyAdminsTelegram(text);
        if (result.telegramRecipients > 0) {
          telegramRecipients += result.telegramRecipients;
          dayNotifiedCount += 1;
          await prisma.client.update({
            where: { id: client.id },
            data: { birthdayDayReminderSentAt: now },
          });
        }
      } catch {
        /* retry next run */
      }
    }
  }

  return {
    ok: true as const,
    checkedCount,
    weekNotifiedCount,
    dayNotifiedCount,
    telegramRecipients,
    belgradeDate: `${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}`,
  };
}
