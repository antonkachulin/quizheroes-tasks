import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

async function main() {
  // Never inherit application database or Telegram credentials.
  process.env.DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:1/test";
  process.env.TELEGRAM_BOT_TOKEN = "";
  process.env.TELEGRAM_POLLING_DISABLED = "true";
  process.env.MCP_ENABLED = "true";
  process.env.APP_URL = "https://tasks.example.test";
  process.env.SESSION_SECRET = "integration-test-only-secret";
  process.env.MCP_CLIENT_ID = "test-chatgpt";
  process.env.MCP_REDIRECT_URIS = "https://chatgpt.com/test/callback";
  delete process.env.MCP_CLIENT_SECRET;
  const db = await PGlite.create();
  const schemaSql = execFileSync(
    process.execPath,
    [
      "node_modules/prisma/build/index.js",
      "migrate",
      "diff",
      "--from-empty",
      "--to-schema-datamodel",
      "prisma/schema.prisma",
      "--script",
    ],
    { encoding: "utf8", env: process.env },
  );
  await db.exec(schemaSql);
  await db.exec(
    'DROP TABLE "CalendarRecipient", "CalendarEvent", "OAuthGrant", "PendingAction" CASCADE',
  );
  await db.exec(`INSERT INTO "User" (id,login,password,role) VALUES ('author','Автор','unused','user'),('other','Другой','unused','user'),('admin','Админ','unused','admin');
    INSERT INTO "Task" (id,title,description,priority,effort,"userId","assigneeId","eventAt","isPrivate","updatedAt") VALUES ('legacy','Старая приватная','',3,3,'author','other','2026-12-05 10:00:00',true,now());`);
  await db.exec(
    readFileSync(
      "prisma/migrations/20261129120000_mcp_oauth_calendar/migration.sql",
      "utf8",
    ),
  );
  assert.equal(
    (await db.query('SELECT * FROM "CalendarEvent"')).rows.length,
    1,
  );
  assert.deepEqual(
    (await db.query('SELECT "userId" FROM "CalendarRecipient"')).rows,
    [{ userId: "author" }],
  );
  console.log(
    "PASS migration preserves legacy private events and recipient restrictions",
  );
  const socket = new PGLiteSocketServer({
    db,
    port: 0,
    host: "127.0.0.1",
    maxConnections: 1,
  });
  await socket.start();
  process.env.DATABASE_URL = `postgresql://postgres:postgres@${socket.getServerConn()}/postgres?connection_limit=1&sslmode=disable`;
  const { prisma } = await import("../src/lib/prisma");
  try {
    const { createTask, syncTaskCalendar } =
      await import("../src/lib/task-service");
    const { withTaskVisibility } = await import("../src/lib/task-private");
    const { createEvent, eventVisibility } =
      await import("../src/lib/calendar");
    const { belgradeInstant } = await import("../src/lib/calendar-time");
    const { authorizationRequest, hashToken, exchangeToken, authenticateMcp } =
      await import("../src/lib/oauth");
    const { prepareAction, commitAction } =
      await import("../src/lib/mcp-actions");
    assert.equal(
      belgradeInstant("2026-12-05").toISOString(),
      "2026-12-05T08:00:00.000Z",
    );
    assert.equal(
      belgradeInstant("2026-07-05").toISOString(),
      "2026-07-05T07:00:00.000Z",
    );
    assert.throws(() => belgradeInstant("2026-03-29", "02:30"));
    assert.throws(() => belgradeInstant("2026-02-30"));
    console.log("PASS Belgrade winter/summer time and invalid dates");
    for (const id of ["other", "admin"]) {
      assert.equal(
        await prisma.task.count({
          where: withTaskVisibility(id, { id: "legacy" }),
        }),
        0,
      );
      assert.equal(
        await prisma.calendarEvent.count({ where: eventVisibility(id) }),
        0,
      );
    }
    const task = await prisma.$transaction((tx) =>
      createTask(tx, "author", {
        title: "Новая",
        status: "backlog",
        assigneeId: "other",
        eventAt: "2026-12-06T10:00:00Z",
        priority: 5,
      }),
    );
    assert.equal(
      await prisma.calendarRecipient.count({
        where: { event: { taskId: task.id } },
      }),
      2,
    );
    await prisma.$transaction(async (tx) => {
      const updated = await tx.task.update({
        where: { id: task.id },
        data: { isPrivate: true },
      });
      await syncTaskCalendar(tx, updated);
    });
    assert.equal(
      await prisma.calendarRecipient.count({
        where: { event: { taskId: task.id } },
      }),
      1,
    );
    await prisma.$transaction(async (tx) => {
      const updated = await tx.task.update({
        where: { id: task.id },
        data: { eventAt: null },
      });
      await syncTaskCalendar(tx, updated);
    });
    assert.equal(
      await prisma.calendarEvent.count({ where: { taskId: task.id } }),
      0,
    );
    assert.ok(await prisma.task.findUnique({ where: { id: task.id } }));
    const independent = await prisma.$transaction((tx) =>
      createEvent(tx, "author", {
        title: "Событие",
        startsAt: "2026-07-05T00:00:00+02:00",
        allDay: true,
        isPrivate: true,
        recipientIds: ["other"],
      }),
    );
    assert.equal(independent.taskId, null);
    assert.equal(
      independent.startsAt.toISOString(),
      "2026-07-05T07:00:00.000Z",
    );
    assert.equal(
      await prisma.calendarRecipient.count({
        where: { eventId: independent.id },
      }),
      1,
    );
    console.log(
      "PASS task/calendar separation, linking, unchecking, private access for assignee/admin",
    );
    const verifier = "x".repeat(43),
      code = "test-code";
    const query = new URLSearchParams({
      client_id: "test-chatgpt",
      redirect_uri: "https://chatgpt.com/test/callback",
      response_type: "code",
      scope: "tasks:read tasks:write calendar:write employees:read",
      code_challenge_method: "S256",
      code_challenge: hashToken(verifier),
      resource: "https://tasks.example.test/api/mcp",
    });
    const auth = authorizationRequest(query);
    const bad = new URLSearchParams(query);
    bad.set("redirect_uri", "https://evil.example/");
    assert.throws(() => authorizationRequest(bad));
    bad.set("redirect_uri", auth.redirectUri);
    bad.set("code_challenge_method", "plain");
    assert.throws(() => authorizationRequest(bad));
    const grant = await prisma.oAuthGrant.create({
      data: {
        userId: "author",
        clientId: auth.clientId,
        resource: auth.resource,
        scope: auth.scope,
        codeHash: hashToken(code),
        codeChallenge: auth.challenge,
        codeExpiresAt: new Date(Date.now() + 60000),
        redirectUri: auth.redirectUri,
      },
    });
    const form = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: auth.clientId,
      resource: auth.resource,
      code_verifier: "wrong",
      redirect_uri: auth.redirectUri,
    });
    await assert.rejects(() => exchangeToken(form));
    form.set("code_verifier", verifier);
    const tokens = await exchangeToken(form);
    await assert.rejects(() => exchangeToken(form));
    const bearer = (token: string) =>
      new Request(auth.resource, {
        headers: { Authorization: `Bearer ${token}` },
      });
    assert.equal(
      (await authenticateMcp(bearer(tokens.access_token)))?.userId,
      "author",
    );
    const refreshForm = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh_token,
      client_id: auth.clientId,
      resource: auth.resource,
    });
    const rotated = await exchangeToken(refreshForm);
    await assert.rejects(() => exchangeToken(refreshForm));
    assert.equal(await authenticateMcp(bearer(tokens.access_token)), null);
    console.log(
      "PASS OAuth redirect allowlist, PKCE, one-use code, refresh rotation",
    );
    const before = await prisma.task.count();
    const pending = await prepareAction("author", grant.id, "tasks", [
      { title: "Пакет 1", status: "backlog" },
      { title: "Пакет 2", status: "backlog" },
    ]);
    assert.equal(await prisma.task.count(), before);
    await assert.rejects(() => commitAction("other", pending.id));
    await commitAction("author", pending.id);
    await commitAction("author", pending.id);
    assert.equal(await prisma.task.count(), before + 2);
    const failed = await prepareAction("author", grant.id, "tasks", [
      { title: "Не сохранять", status: "backlog" },
      { title: "Невалидная", status: "backlog", assigneeId: "other" },
    ]);
    await prisma.user.delete({ where: { id: "other" } });
    await assert.rejects(() => commitAction("author", failed.id));
    assert.equal(await prisma.task.count(), before + 2);
    assert.equal(
      (await prisma.pendingAction.findUnique({ where: { id: failed.id } }))
        ?.state,
      "pending",
    );
    console.log(
      "PASS explicit confirmation boundary, actor binding, idempotency and atomic batch rollback",
    );
    const expired = await prepareAction("author", grant.id, "events", [
      { title: "Истекло", startsAt: "2026-12-05T10:00:00Z" },
    ]);
    await prisma.pendingAction.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(0) },
    });
    await assert.rejects(() => commitAction("author", expired.id));
    const eventPending = await prepareAction("author", grant.id, "events", [
      {
        title: "Весь день",
        startsAt: "2026-12-07T00:00:00+01:00",
        allDay: true,
      },
    ]);
    assert.equal(
      (eventPending.payload as { startsAt: string }[])[0].startsAt,
      "2026-12-07T08:00:00.000Z",
    );
    await commitAction("author", eventPending.id);
    const { runCalendarReminders } =
      await import("../src/lib/calendar-reminders");
    await prisma.user.update({
      where: { id: "author" },
      data: { telegramChatId: "test-only-author" },
    });
    const delivered: string[] = [];
    const send = async (chatId: string, text: string) => {
      delivered.push(chatId + ":" + text);
    };
    await runCalendarReminders(new Date("2026-12-07T07:59:00Z"), send);
    assert.equal(delivered.length, 0);
    await runCalendarReminders(new Date("2026-12-07T08:00:00Z"), send);
    await runCalendarReminders(new Date("2026-12-07T08:01:00Z"), send);
    assert.equal(delivered.length, 1);
    assert.ok(delivered[0].includes("test-only-author"));
    const uncertain = await prisma.$transaction((tx) =>
      createEvent(tx, "author", {
        title: "Не повторять",
        startsAt: "2026-12-07T10:00:00Z",
      }),
    );
    await runCalendarReminders(new Date("2026-12-07T10:00:00Z"), async () => {
      throw new Error("timeout");
    });
    await runCalendarReminders(new Date("2026-12-07T10:01:00Z"), send);
    assert.equal(delivered.length, 1);
    assert.equal(
      (
        await prisma.calendarRecipient.findFirst({
          where: { eventId: uncertain.id },
        })
      )?.deliveryState,
      "uncertain",
    );
    console.log(
      "PASS expired confirmation, all-day preview, reminder timing and duplicate suppression",
    );
    const { POST } = await import("../src/app/api/mcp/route");
    const call = async (method: string, params: unknown = {}) => {
      const response = await POST(
        new Request(auth.resource, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${rotated.access_token}`,
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        }),
      );
      assert.equal(response.status, 200);
      return response.json();
    };
    const initialized = await call("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    assert.ok(initialized.result.capabilities.tools);
    const tools = await call("tools/list");
    assert.ok(
      tools.result.tools.some(
        (t: { name: string }) => t.name === "prepare_tasks",
      ),
    );
    const found = await call("tools/call", {
      name: "search_tasks",
      arguments: { query: "Пакет" },
    });
    assert.equal(JSON.parse(found.result.content[0].text).length, 2);
    const denied = await call("tools/call", {
      name: "search_events",
      arguments: { from: "2026-01-01T00:00:00Z", to: "2027-01-01T00:00:00Z" },
    });
    assert.equal(denied.result.isError, true);
    const forbidden = await POST(
      new Request(auth.resource, {
        method: "POST",
        headers: { Origin: "https://evil.example" },
      }),
    );
    assert.equal(forbidden.status, 403);
    await prisma.oAuthGrant.update({
      where: { id: grant.id },
      data: { revokedAt: new Date() },
    });
    assert.equal(await authenticateMcp(bearer(rotated.access_token)), null);
    await assert.rejects(() => commitAction("author", failed.id));
    console.log(
      "PASS MCP transport, tools, search, scope enforcement, origin checks and revocation",
    );
  } finally {
    await prisma.$disconnect();
    await socket.stop();
    await db.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exit(1);
});
