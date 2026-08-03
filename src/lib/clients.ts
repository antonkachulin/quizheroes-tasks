export const CLIENT_STATUSES = [
  "active",
  "potential",
  "vip",
  "archive",
] as const;

export type ClientStatus = (typeof CLIENT_STATUSES)[number];

export const CLIENT_STATUS_LABELS: Record<ClientStatus, string> = {
  active: "Активный",
  potential: "Потенциальный",
  vip: "VIP",
  archive: "Архив",
};

/** Soft badge classes for table / chips. */
export const CLIENT_STATUS_BADGE_CLASS: Record<ClientStatus, string> = {
  active: "border-emerald-200/80 bg-emerald-50 text-emerald-800",
  potential: "border-amber-200/80 bg-amber-50 text-amber-800",
  vip: "border-violet-200/80 bg-violet-50 text-violet-800",
  archive: "border-slate-200 bg-slate-100 text-slate-600",
};

export const DEFAULT_CLIENT_STATUS: ClientStatus = "potential";

export const FIXED_CLIENT_TAG_NAMES = [
  "Сценарии",
  "Квизы",
  "Мероприятия",
  "Фиджитал",
  "Квесты",
] as const;

export type ClientBirthFields = {
  birthDay: number | null;
  birthMonth: number | null;
  birthYear: number | null;
};

export type ClientWritableFields = {
  name: string | null;
  contact: string | null;
  messenger: string | null;
  email: string | null;
  notes: string | null;
  status: ClientStatus;
} & ClientBirthFields;

export function isClientStatus(value: unknown): value is ClientStatus {
  return (
    typeof value === "string" &&
    (CLIENT_STATUSES as readonly string[]).includes(value)
  );
}

/** Trim string fields; empty → null. Non-strings → error message. */
export function normalizeOptionalText(
  value: unknown,
  fieldLabel: string,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false, error: `${fieldLabel}: ожидается строка` };
  }
  const trimmed = value.trim();
  return { ok: true, value: trimmed === "" ? null : trimmed };
}

function parseOptionalIntField(
  value: unknown,
  fieldLabel: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === null || value === undefined || value === "") {
    return { ok: true, value: null };
  }
  if (typeof value === "number") {
    if (!Number.isInteger(value)) {
      return { ok: false, error: `${fieldLabel}: ожидается целое число` };
    }
    return { ok: true, value };
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return { ok: true, value: null };
    if (!/^-?\d+$/.test(trimmed)) {
      return { ok: false, error: `${fieldLabel}: ожидается целое число` };
    }
    return { ok: true, value: Number(trimmed) };
  }
  return { ok: false, error: `${fieldLabel}: ожидается целое число` };
}

/** Returns null if valid; otherwise an error message. */
export function validateBirthDateParts(
  birthDay: number | null,
  birthMonth: number | null,
  birthYear: number | null,
): string | null {
  if (birthDay == null && birthMonth == null && birthYear == null) {
    return null;
  }

  if (birthDay == null || birthMonth == null) {
    return "Укажите день и месяц рождения";
  }

  if (birthDay < 1 || birthDay > 31) {
    return "День рождения должен быть от 1 до 31";
  }
  if (birthMonth < 1 || birthMonth > 12) {
    return "Месяц рождения должен быть от 1 до 12";
  }

  const currentYear = new Date().getFullYear();
  if (birthYear != null) {
    if (birthYear < 1900 || birthYear > currentYear) {
      return `Год рождения должен быть от 1900 до ${currentYear}`;
    }
    const probe = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay));
    if (
      probe.getUTCFullYear() !== birthYear ||
      probe.getUTCMonth() !== birthMonth - 1 ||
      probe.getUTCDate() !== birthDay
    ) {
      return "Некорректная дата рождения";
    }
    return null;
  }

  const probe = new Date(Date.UTC(2020, birthMonth - 1, birthDay));
  if (
    probe.getUTCMonth() !== birthMonth - 1 ||
    probe.getUTCDate() !== birthDay
  ) {
    return "Некорректная дата рождения";
  }

  return null;
}

type ClientBody = {
  name?: unknown;
  contact?: unknown;
  messenger?: unknown;
  email?: unknown;
  notes?: unknown;
  status?: unknown;
  birthDay?: unknown;
  birthMonth?: unknown;
  birthYear?: unknown;
  tagIds?: unknown;
};

/**
 * Parse create/update body.
 * For PATCH, pass `existing` so omitted fields keep current values.
 * `tagIds` is separate: undefined means leave unchanged on PATCH.
 */
export function parseClientWritableFields(
  body: ClientBody,
  existing?: ClientWritableFields,
): { ok: true; data: ClientWritableFields } | { ok: false; error: string } {
  const isPatch = existing != null;

  function takeText(
    key: keyof Pick<
      ClientWritableFields,
      "name" | "contact" | "messenger" | "email" | "notes"
    >,
    label: string,
  ): { ok: true; value: string | null } | { ok: false; error: string } {
    if (isPatch && body[key] === undefined) {
      return { ok: true, value: existing[key] };
    }
    return normalizeOptionalText(body[key], label);
  }

  function takeInt(
    key: keyof ClientBirthFields,
    label: string,
  ): { ok: true; value: number | null } | { ok: false; error: string } {
    if (isPatch && body[key] === undefined) {
      return { ok: true, value: existing[key] };
    }
    return parseOptionalIntField(body[key], label);
  }

  const name = takeText("name", "Имя");
  if (!name.ok) return name;
  const contact = takeText("contact", "Контакт");
  if (!contact.ok) return contact;
  const messenger = takeText("messenger", "Мессенджер");
  if (!messenger.ok) return messenger;
  const email = takeText("email", "Email");
  if (!email.ok) return email;
  const notes = takeText("notes", "Комментарий");
  if (!notes.ok) return notes;

  let status: ClientStatus;
  if (isPatch && body.status === undefined) {
    status = existing.status;
  } else if (body.status === undefined || body.status === null || body.status === "") {
    status = DEFAULT_CLIENT_STATUS;
  } else if (isClientStatus(body.status)) {
    status = body.status;
  } else {
    return { ok: false, error: "Некорректный статус клиента" };
  }

  const birthDay = takeInt("birthDay", "День рождения");
  if (!birthDay.ok) return birthDay;
  const birthMonth = takeInt("birthMonth", "Месяц рождения");
  if (!birthMonth.ok) return birthMonth;
  const birthYear = takeInt("birthYear", "Год рождения");
  if (!birthYear.ok) return birthYear;

  const birthError = validateBirthDateParts(
    birthDay.value,
    birthMonth.value,
    birthYear.value,
  );
  if (birthError) {
    return { ok: false, error: birthError };
  }

  return {
    ok: true,
    data: {
      name: name.value,
      contact: contact.value,
      messenger: messenger.value,
      email: email.value,
      notes: notes.value,
      status,
      birthDay: birthDay.value,
      birthMonth: birthMonth.value,
      birthYear: birthYear.value,
    },
  };
}

/**
 * Parse tagIds from body.
 * - undefined → leave unchanged (PATCH) / empty (POST) — caller decides
 * - null / [] → clear
 * - string[] → set
 */
export function parseClientTagIds(
  value: unknown,
):
  | { ok: true; tagIds: string[] | undefined }
  | { ok: false; error: string } {
  if (value === undefined) {
    return { ok: true, tagIds: undefined };
  }
  if (value === null) {
    return { ok: true, tagIds: [] };
  }
  if (!Array.isArray(value)) {
    return { ok: false, error: "tagIds: ожидается массив" };
  }

  const tagIds: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || item.trim() === "") {
      return { ok: false, error: "tagIds: каждый id должен быть непустой строкой" };
    }
    const id = item.trim();
    if (seen.has(id)) continue;
    seen.add(id);
    tagIds.push(id);
  }
  return { ok: true, tagIds };
}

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

export function formatClientBirthday(
  birthDay: number | null | undefined,
  birthMonth: number | null | undefined,
  birthYear: number | null | undefined,
): string {
  if (birthDay == null || birthMonth == null) return "—";
  const monthName = MONTH_NAMES_RU[birthMonth - 1];
  if (!monthName) return "—";
  if (birthYear != null) {
    return `${birthDay} ${monthName} ${birthYear}`;
  }
  return `${birthDay} ${monthName}`;
}
