export const LIBRARY_COLOR_PALETTE = [
  "#DBEAFE",
  "#D1FAE5",
  "#FEF3C7",
  "#FCE7F3",
  "#EDE9FE",
  "#FFEDD5",
  "#E0F2FE",
  "#F3F4F6",
] as const;

export const LIBRARY_SECTION_ICONS = [
  "book",
  "folder",
  "file",
  "link",
  "clipboard",
  "lightbulb",
] as const;

export const LIBRARY_RESOURCE_TYPES = [
  "instruction",
  "document",
  "folder",
  "spreadsheet",
  "presentation",
  "link",
] as const;

export type LibrarySectionIcon = (typeof LIBRARY_SECTION_ICONS)[number];
export type LibraryResourceType = (typeof LIBRARY_RESOURCE_TYPES)[number];

export const LIBRARY_RESOURCE_TYPE_LABELS: Record<LibraryResourceType, string> = {
  instruction: "Инструкция",
  document: "Документ",
  folder: "Папка",
  spreadsheet: "Таблица",
  presentation: "Презентация",
  link: "Ссылка",
};

export function isLibraryResourceType(
  value: unknown,
): value is LibraryResourceType {
  return (
    typeof value === "string" &&
    (LIBRARY_RESOURCE_TYPES as readonly string[]).includes(value)
  );
}

export function isLibrarySectionIcon(
  value: unknown,
): value is LibrarySectionIcon {
  return (
    typeof value === "string" &&
    (LIBRARY_SECTION_ICONS as readonly string[]).includes(value)
  );
}

export function normalizeOptionalText(
  value: unknown,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function normalizeLibraryColor(
  value: unknown,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toUpperCase();
  const match = LIBRARY_COLOR_PALETTE.find(
    (color) => color.toUpperCase() === normalized,
  );
  return match ?? undefined;
}

export function normalizeLibraryIcon(
  value: unknown,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (!isLibrarySectionIcon(value)) return undefined;
  return value;
}

/** Validate http(s) URL; reject dangerous protocols. */
export function parseSafeHttpUrl(
  value: unknown,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string" || !value.trim()) {
    return { ok: false, error: "URL обязателен" };
  }
  const raw = value.trim();
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: "Некорректный URL" };
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== "http:" && protocol !== "https:") {
    return { ok: false, error: "Разрешены только ссылки http и https" };
  }
  return { ok: true, value: parsed.toString() };
}

export function detectLibraryResourceType(url: string): LibraryResourceType {
  let host = "";
  let path = "";
  try {
    const parsed = new URL(url);
    host = parsed.hostname.toLowerCase();
    path = parsed.pathname.toLowerCase();
  } catch {
    return "link";
  }

  if (host.includes("docs.google.com")) {
    if (path.includes("/spreadsheets")) return "spreadsheet";
    if (path.includes("/presentation")) return "presentation";
    if (path.includes("/document")) return "instruction";
    return "document";
  }
  if (host.includes("drive.google.com") && path.includes("/folders")) {
    return "folder";
  }
  return "link";
}

export const librarySectionListInclude = {
  createdBy: { select: { id: true, login: true } },
  _count: { select: { resources: true } },
};

export const libraryResourceInclude = {
  section: { select: { id: true, name: true, color: true, icon: true } },
  createdBy: { select: { id: true, login: true } },
};
