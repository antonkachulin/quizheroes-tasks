export const BELGRADE_TIME_ZONE = "Europe/Belgrade";

export type Ymd = { year: number; month: number; day: number };

const MONTH_NAMES_RU = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
] as const;

export function getZonedYmd(date: Date, timeZone: string): Ymd {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);

  const num = (type: Intl.DateTimeFormatPartTypes): number => {
    const raw = parts.find((p) => p.type === type)?.value;
    return Number(raw);
  };

  return {
    year: num("year"),
    month: num("month"),
    day: num("day"),
  };
}

export function belgradeYmd(date: Date = new Date()): Ymd {
  return getZonedYmd(date, BELGRADE_TIME_ZONE);
}

export function ymdKey(ymd: Ymd): string {
  return `${ymd.year}-${String(ymd.month).padStart(2, "0")}-${String(ymd.day).padStart(2, "0")}`;
}

export function belgradeYmdKey(date: Date = new Date()): string {
  return ymdKey(belgradeYmd(date));
}

/** Add calendar days via UTC noon to avoid DST edge cases. */
export function addCalendarDays(ymd: Ymd, days: number): Ymd {
  const utc = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day, 12, 0, 0));
  utc.setUTCDate(utc.getUTCDate() + days);
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

export function wasSentOnBelgradeDay(
  sentAt: Date | null | undefined,
  now: Date = new Date(),
): boolean {
  if (sentAt == null) return false;
  return belgradeYmdKey(sentAt) === belgradeYmdKey(now);
}

export function clientDisplayName(name: string | null | undefined): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed : "Без имени";
}

export function computeBirthdayAge(
  birthYear: number | null | undefined,
  displayYear: number,
): number | null {
  if (birthYear == null) return null;
  const age = displayYear - birthYear;
  if (!Number.isFinite(age) || age < 0 || age > 150) return null;
  return age;
}

export function formatBirthdayCalendarLabel(
  name: string | null | undefined,
  age: number | null,
): string {
  const display = clientDisplayName(name);
  if (age != null) return `🎂 ${display} (${age})`;
  return `🎂 ${display}`;
}

export function formatBirthdayDayMonthRu(
  birthDay: number,
  birthMonth: number,
): string {
  const monthName = MONTH_NAMES_RU[birthMonth - 1];
  if (!monthName) return `${birthDay}.${birthMonth}`;
  return `${birthDay} ${monthName}`;
}

export function isValidCalendarDay(
  year: number,
  month: number,
  day: number,
): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const probe = new Date(year, month - 1, day);
  return (
    probe.getFullYear() === year &&
    probe.getMonth() === month - 1 &&
    probe.getDate() === day
  );
}

export function formatBirthdayWeekTelegramMessage(params: {
  name: string | null;
  birthDay: number;
  birthMonth: number;
  tagNames: string[];
}): string {
  const lines = [
    "🎂 Через неделю день рождения клиента",
    "",
    clientDisplayName(params.name),
    "",
    formatBirthdayDayMonthRu(params.birthDay, params.birthMonth),
  ];

  if (params.tagNames.length > 0) {
    lines.push("", "Теги:", params.tagNames.join(", "));
  }

  return lines.join("\n");
}

export function formatBirthdayDayTelegramMessage(params: {
  name: string | null;
  birthDay: number;
  birthMonth: number;
  birthYear: number | null;
  displayYear: number;
  tagNames: string[];
}): string {
  const age = computeBirthdayAge(params.birthYear, params.displayYear);
  const titleName =
    age != null
      ? `${clientDisplayName(params.name)} (${age})`
      : clientDisplayName(params.name);

  const lines = ["🎉 Сегодня день рождения клиента", "", titleName];

  if (params.tagNames.length > 0) {
    lines.push("", "Теги:", params.tagNames.join(", "));
  }

  return lines.join("\n");
}
