import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  clientListInclude,
  ensureFixedClientTags,
  mapClientTagsForJson,
  resolveValidTagIds,
} from "@/lib/client-tags";
import { parseClientTagIds, parseClientWritableFields } from "@/lib/clients";
import { verifySessionToken } from "@/lib/session";

async function requireAdminSession() {
  const token = (await cookies()).get("session")?.value;
  const session = verifySessionToken(token);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (session.role !== "admin") {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { session };
}

export async function GET() {
  const auth = await requireAdminSession();
  if ("error" in auth && auth.error) return auth.error;

  const tags = await ensureFixedClientTags();
  const rows = await prisma.client.findMany({
    include: clientListInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  return NextResponse.json({
    clients: rows.map(mapClientTagsForJson),
    tags,
  });
}

export async function POST(request: Request) {
  const auth = await requireAdminSession();
  if ("error" in auth && auth.error) return auth.error;
  const { session } = auth;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = parseClientWritableFields(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const tagIdsParsed = parseClientTagIds(body.tagIds);
  if (!tagIdsParsed.ok) {
    return NextResponse.json({ error: tagIdsParsed.error }, { status: 400 });
  }

  const tagIds = tagIdsParsed.tagIds ?? [];
  const validated = await resolveValidTagIds(tagIds);
  if (!validated.ok) {
    return NextResponse.json({ error: validated.error }, { status: 400 });
  }

  const created = await prisma.client.create({
    data: {
      ...parsed.data,
      createdById: session!.userId,
      tags:
        validated.tagIds.length > 0
          ? {
              create: validated.tagIds.map((tagId) => ({ tagId })),
            }
          : undefined,
    },
    include: clientListInclude,
  });

  return NextResponse.json(
    { client: mapClientTagsForJson(created) },
    { status: 201 },
  );
}
