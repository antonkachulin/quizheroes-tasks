/** Convert a Belgrade wall clock time to an instant, including DST. Reject DST gaps. */
export function belgradeInstant(day: string, time = "09:00"): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{2}:\d{2}$/.test(time))
    throw new Error("Invalid date");
  const target = `${day}T${time}:00`;
  let ms = Date.parse(target + "Z");
  if (!Number.isFinite(ms)) throw new Error("Invalid date");
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Belgrade",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let i = 0; i < 3; i++) {
    const wall = format.format(new Date(ms)).replace(" ", "T");
    if (wall === target) return new Date(ms);
    ms += Date.parse(target + "Z") - Date.parse(wall + "Z");
  }
  throw new Error("Это время не существует из-за перевода часов");
}

export function belgradeDay(date: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Belgrade",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
