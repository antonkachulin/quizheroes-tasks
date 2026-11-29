import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/request-auth";
import { commitAction } from "@/lib/mcp-actions";
import { notifyTaskCreatedTelegram } from "@/lib/task-telegram-notify";

export default async function Confirm({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await sessionUser();
  if (!user)
    redirect(
      `/login?returnTo=${encodeURIComponent(`/integrations/confirm/${id}`)}`,
    );
  const action = await prisma.pendingAction.findFirst({
    where: { id, userId: user.id },
  });
  if (!action) return <main className="p-8">Операция не найдена.</main>;
  if (action.state !== "pending")
    return (
      <main className="p-8">
        <h1>
          {action.state === "completed"
            ? "Готово — записи созданы"
            : "Операция отменена"}
        </h1>
        <a href="/tasks">Вернуться к задачам</a>
      </main>
    );
  if (action.expiresAt < new Date())
    return (
      <main className="p-8">
        Время подтверждения истекло. Подготовьте операцию заново в ChatGPT.
      </main>
    );
  const users = await prisma.user.findMany({
    select: { id: true, login: true },
  });
  const names = new Map(users.map((u) => [u.id, u.login]));
  const items = action.payload as Array<Record<string, unknown>>;
  async function decide(form: FormData) {
    "use server";
    const current = await sessionUser();
    if (!current) redirect("/login");
    if (form.get("decision") === "confirm") {
      const { tasks } = await commitAction(current.id, id);
      for (const task of tasks)
        await notifyTaskCreatedTelegram({
          ...task,
          creatorId: current.id,
        }).catch(() => {});
    } else
      await prisma.pendingAction.updateMany({
        where: { id, userId: current.id, state: "pending" },
        data: { state: "cancelled" },
      });
    redirect(`/integrations/confirm/${id}`);
  }
  const date = (value: unknown) =>
    value
      ? new Date(String(value)).toLocaleString("ru-RU", {
          timeZone: "Europe/Belgrade",
        })
      : "Не указан";
  return (
    <main className="mx-auto max-w-2xl space-y-5 p-8">
      <h1 className="text-2xl font-bold">
        Подтвердить создание: {items.length}
      </h1>
      <p>Аккаунт: {user.login}. Время — Белград. Проверьте каждую запись.</p>
      {items.map((item, index) => (
        <article className="space-y-2 rounded border p-4" key={index}>
          <h2 className="font-semibold">{String(item.title)}</h2>
          <p className="whitespace-pre-wrap">
            {String(item.description ?? "")}
          </p>
          {action.kind === "tasks" ? (
            <>
              <p>
                Исполнитель:{" "}
                {names.get(String(item.assigneeId)) ?? "Не назначен"}
              </p>
              <p>
                Приоритет: {String(item.priority)} / 5 · Статус:{" "}
                {String(item.status)} · Оценка: {String(item.effort)}
              </p>
              <p>
                Неделя: {String(item.weekStart ?? "Бэклог")} · Повторение:{" "}
                {item.recurrenceIntervalDays
                  ? `каждые ${item.recurrenceIntervalDays} дней`
                  : "Нет"}
              </p>
              <p>Срок: {date(item.dueDate)}</p>
              <p>Календарь: {date(item.eventAt)}</p>
            </>
          ) : (
            <>
              <p>
                Событие: {date(item.startsAt)}{" "}
                {item.allDay ? "(весь день, напоминание в 09:00)" : ""}
              </p>
              <p>
                Получатели:{" "}
                {item.isPrivate
                  ? user.login
                  : [
                      ...new Set([
                        user.login,
                        ...((item.recipientIds ?? []) as string[]).map(
                          (id) => names.get(id) ?? "Не найден",
                        ),
                      ]),
                    ].join(", ")}
              </p>
            </>
          )}
          <p>
            {item.isPrivate
              ? "Приватная запись — видна только автору"
              : "Общая запись"}
          </p>
          {action.kind === "tasks" && (
            <p>
              Telegram при создании:{" "}
              {item.isPrivate
                ? user.login
                : [
                    ...new Set(
                      [user.login, names.get(String(item.assigneeId))].filter(
                        Boolean,
                      ),
                    ),
                  ].join(", ")}
              . Напоминание календаря — в дату события.
            </p>
          )}
        </article>
      ))}
      <form action={decide} className="flex gap-4">
        <button
          name="decision"
          value="confirm"
          className="rounded bg-slate-900 px-4 py-2 text-white"
        >
          Подтвердить и создать
        </button>
        <button name="decision" value="cancel">
          Отмена
        </button>
      </form>
    </main>
  );
}
