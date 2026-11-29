import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { createTask, taskInput, validateTask } from "./task-service";
import { createEvent, eventInput, validateEvent } from "./calendar";

export async function prepareAction(
  userId: string,
  grantId: string,
  kind: "tasks" | "events",
  items: unknown[],
) {
  if (!items.length || items.length > 20)
    throw new Error("Допустимо от 1 до 20 записей");
  const payload =
    kind === "tasks"
      ? items.map((item) => taskInput.parse(item))
      : await Promise.all(
          items.map((item) =>
            validateEvent(prisma, eventInput.parse(item), userId),
          ),
        );
  for (const item of payload) {
    if (kind === "tasks") await validateTask(prisma, item);
    else await validateEvent(prisma, item, userId);
  }
  const action = await prisma.pendingAction.create({
    data: {
      userId,
      grantId,
      kind,
      payload: payload as Prisma.InputJsonValue,
      expiresAt: new Date(Date.now() + 30 * 60000),
    },
  });
  return action;
}

export async function commitAction(userId: string, actionId: string) {
  return prisma.$transaction(
    async (tx) => {
      const action = await tx.pendingAction.findFirst({
        where: { id: actionId, userId },
      });
      if (!action) throw new Error("Операция не найдена");
      const grant = await tx.oAuthGrant.findFirst({
        where: {
          id: action.grantId,
          userId,
          revokedAt: null,
          refreshExpiresAt: { gt: new Date() },
        },
      });
      if (
        !grant ||
        !grant.scope
          .split(" ")
          .includes(action.kind === "tasks" ? "tasks:write" : "calendar:write")
      )
        throw new Error("Доступ отозван");
      if (action.state === "completed")
        return { result: action.result, tasks: [] };
      if (action.expiresAt <= new Date())
        throw new Error("Время подтверждения истекло");
      const claimed = await tx.pendingAction.updateMany({
        where: { id: action.id, state: "pending" },
        data: { state: "processing" },
      });
      if (claimed.count !== 1) throw new Error("Операция уже обработана");
      const tasks = [],
        events = [];
      for (const item of action.payload as Prisma.JsonArray) {
        if (action.kind === "tasks")
          tasks.push(await createTask(tx, userId, item));
        else events.push(await createEvent(tx, userId, item));
      }
      const result = JSON.parse(
        JSON.stringify({ tasks, events }),
      ) as Prisma.InputJsonValue;
      await tx.pendingAction.update({
        where: { id: action.id },
        data: { state: "completed", result },
      });
      return { result, tasks };
    },
    { timeout: 20000 },
  );
}
