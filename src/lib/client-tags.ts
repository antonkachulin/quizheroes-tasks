import { prisma } from "@/lib/prisma";
import { FIXED_CLIENT_TAG_NAMES } from "@/lib/clients";

export const clientListInclude = {
  createdBy: { select: { id: true, login: true } },
  tags: {
    include: {
      tag: { select: { id: true, name: true, sortOrder: true } },
    },
  },
} as const;

/** Ensure the five fixed tags exist; no duplicates by unique name. */
export async function ensureFixedClientTags() {
  for (let i = 0; i < FIXED_CLIENT_TAG_NAMES.length; i++) {
    const name = FIXED_CLIENT_TAG_NAMES[i];
    const sortOrder = i + 1;
    await prisma.tag.upsert({
      where: { name },
      update: { sortOrder },
      create: { name, sortOrder },
    });
  }

  return prisma.tag.findMany({
    where: { name: { in: [...FIXED_CLIENT_TAG_NAMES] } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, sortOrder: true },
  });
}

/** Validate that all tagIds exist among fixed tags. */
export async function resolveValidTagIds(
  tagIds: string[],
): Promise<{ ok: true; tagIds: string[] } | { ok: false; error: string }> {
  const tags = await ensureFixedClientTags();
  const allowed = new Set(tags.map((t) => t.id));
  for (const id of tagIds) {
    if (!allowed.has(id)) {
      return { ok: false, error: "Указан неизвестный тег" };
    }
  }
  return { ok: true, tagIds };
}

export function mapClientTagsForJson<
  T extends {
    tags: Array<{ tag: { id: string; name: string; sortOrder: number } }>;
  },
>(client: T) {
  const tags = client.tags
    .map((row) => row.tag)
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "ru"),
    );
  const { tags: _join, ...rest } = client;
  return { ...rest, tags };
}
