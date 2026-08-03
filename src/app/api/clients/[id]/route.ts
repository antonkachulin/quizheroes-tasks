import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  clientListInclude,
  mapClientTagsForJson,
  resolveValidTagIds,
} from "@/lib/client-tags";
import {
  DEFAULT_CLIENT_STATUS,
  isClientStatus,
  parseClientTagIds,
  parseClientWritableFields,
} from "@/lib/clients";
import { verifySessionToken } from "@/lib/session";

type RouteContext = {
  params: Promise<{ id: string }>;
};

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

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAdminSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Не указан id" }, { status: 400 });
  }

  const existing = await prisma.client.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      contact: true,
      messenger: true,
      email: true,
      notes: true,
      status: true,
      birthDay: true,
      birthMonth: true,
      birthYear: true,
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Клиент не найден" }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = parseClientWritableFields(body, {
    name: existing.name,
    contact: existing.contact,
    messenger: existing.messenger,
    email: existing.email,
    notes: existing.notes,
    status: isClientStatus(existing.status)
      ? existing.status
      : DEFAULT_CLIENT_STATUS,
    birthDay: existing.birthDay,
    birthMonth: existing.birthMonth,
    birthYear: existing.birthYear,
  });
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const tagIdsParsed = parseClientTagIds(body.tagIds);
  if (!tagIdsParsed.ok) {
    return NextResponse.json({ error: tagIdsParsed.error }, { status: 400 });
  }

  let tagUpdate:
    | { deleteMany: Record<string, never>; create: Array<{ tagId: string }> }
    | undefined;

  if (tagIdsParsed.tagIds !== undefined) {
    const validated = await resolveValidTagIds(tagIdsParsed.tagIds);
    if (!validated.ok) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }
    tagUpdate = {
      deleteMany: {},
      create: validated.tagIds.map((tagId) => ({ tagId })),
    };
  }

  const updated = await prisma.client.update({
    where: { id },
    data: {
      ...parsed.data,
      ...(tagUpdate ? { tags: tagUpdate } : {}),
    },
    include: clientListInclude,
  });

  return NextResponse.json({ client: mapClientTagsForJson(updated) });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireAdminSession();
  if ("error" in auth && auth.error) return auth.error;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Не указан id" }, { status: 400 });
  }

  const existing = await prisma.client.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Клиент не найден" }, { status: 404 });
  }

  await prisma.client.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
