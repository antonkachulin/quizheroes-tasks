export const USER_COLOR_PALETTE = [
  "#FDE68A",
  "#BFDBFE",
  "#BBF7D0",
  "#FBCFE8",
  "#DDD6FE",
  "#FED7AA",
  "#CFFAFE",
  "#E5E7EB",
] as const;

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function isValidUserColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

export function normalizeUserColorInput(
  value: string | null | undefined,
): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  return isValidUserColor(trimmed) ? trimmed.toUpperCase() : null;
}

export function fallbackUserColor(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash + userId.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % USER_COLOR_PALETTE.length;
  return USER_COLOR_PALETTE[idx]!;
}

export function resolveUserColor(
  user: { id: string; color?: string | null } | null | undefined,
): string | null {
  if (!user) return null;
  const custom = normalizeUserColorInput(user.color ?? null);
  if (custom) return custom;
  return fallbackUserColor(user.id);
}
