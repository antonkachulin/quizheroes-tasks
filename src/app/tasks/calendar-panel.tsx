"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { belgradeDay, belgradeInstant } from "@/lib/calendar-time";

type EventItem = {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  allDay: boolean;
  isPrivate: boolean;
  taskId: string | null;
  createdById: string;
  recipients: { userId: string }[];
};
type Person = { id: string; login: string };
const field = "w-full rounded border border-slate-300 bg-white px-3 py-2";

export default function CalendarPanel({
  month,
  onMonth,
  users,
  currentUserId,
  birthdays,
  onChange,
}: {
  month: { year: number; month: number };
  onMonth: (value: { year: number; month: number }) => void;
  users: Person[];
  currentUserId: string;
  birthdays: { id: string; date: string; label: string }[];
  onChange: () => void;
}) {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [editing, setEditing] = useState<EventItem | null | undefined>(
    undefined,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const [privateEvent, setPrivateEvent] = useState(false);
  const [loading, setLoading] = useState(false);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      try {
        const first = new Date(Date.UTC(month.year, month.month, 1));
        first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
        const last = new Date(first.getTime() + 42 * 86400000);
        let offset: number | null = 0;
        const result: EventItem[] = [];
        while (offset !== null) {
          const response: Response = await fetch(
            `/api/calendar?from=${encodeURIComponent(new Date(first.getTime() - 3 * 3600000).toISOString())}&to=${encodeURIComponent(last.toISOString())}&offset=${offset}`,
            { signal },
          );
          if (!response.ok) throw new Error("Не удалось загрузить календарь");
          const data: { events: EventItem[]; nextOffset: number | null } =
            await response.json();
          result.push(...data.events);
          offset = data.nextOffset;
        }
        if (!signal?.aborted) setEvents(result);
      } catch (e) {
        if (!signal?.aborted)
          setError(e instanceof Error ? e.message : "Ошибка загрузки");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [month.year, month.month],
  );
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void load(controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load]);
  const first = new Date(Date.UTC(month.year, month.month, 1));
  first.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
  const days = Array.from(
    { length: 42 },
    (_, i) => new Date(first.getTime() + i * 86400000),
  );
  function open(event: EventItem | null) {
    setEditing(event);
    setAllDay(event?.allDay ?? false);
    setPrivateEvent(event?.isPrivate ?? false);
    setError("");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const data = new FormData(e.currentTarget);
    try {
      const startsAt = belgradeInstant(
        String(data.get("day")),
        allDay ? "09:00" : String(data.get("time")),
      ).toISOString();
      const response = await fetch(
        editing ? `/api/calendar/${editing.id}` : "/api/calendar",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: editing?.taskId ? editing.title : data.get("title"),
            description: editing?.taskId
              ? editing.description
              : data.get("description"),
            startsAt,
            allDay,
            isPrivate: privateEvent,
            recipientIds: data.getAll("recipientIds"),
            timeZone: "Europe/Belgrade",
          }),
        },
      );
      if (!response.ok)
        throw new Error(
          (await response.json()).error ?? "Не удалось сохранить",
        );
      setEditing(undefined);
      await load();
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка сохранения");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (
      !editing ||
      !window.confirm(
        editing.taskId
          ? "Убрать событие из календаря? Задача сохранится."
          : "Удалить событие?",
      )
    )
      return;
    setBusy(true);
    try {
      const response = await fetch(`/api/calendar/${editing.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("Не удалось удалить событие");
      setEditing(undefined);
      await load();
      onChange();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }
  const editable =
    !editing ||
    Boolean(editing.taskId) ||
    editing.createdById === currentUserId;
  return (
    <section className="rounded-xl border bg-white p-4">
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <button
          aria-label="Предыдущий месяц"
          onClick={() => {
            const d = new Date(month.year, month.month - 1);
            onMonth({ year: d.getFullYear(), month: d.getMonth() });
          }}
        >
          ←
        </button>
        <h2 className="flex-1 text-center font-semibold">
          {new Date(month.year, month.month).toLocaleDateString("ru-RU", {
            month: "long",
            year: "numeric",
          })}
        </h2>
        <button
          aria-label="Следующий месяц"
          onClick={() => {
            const d = new Date(month.year, month.month + 1);
            onMonth({ year: d.getFullYear(), month: d.getMonth() });
          }}
        >
          →
        </button>
        <button
          onClick={() => open(null)}
          className="rounded bg-slate-900 px-3 py-2 text-white"
        >
          Новое событие
        </button>
      </header>
      <p className="mb-3 text-sm text-slate-500">
        Время — Белград. События не зависят от выбранной недели задач.
        Напоминания: в указанное время, для событий на весь день — в 09:00.
      </p>
      {error && (
        <p role="alert" className="py-2 text-red-700">
          {error}
        </p>
      )}
      {loading && <p role="status">Загрузка…</p>}
      <div className="overflow-x-auto">
        <div className="grid min-w-[640px] grid-cols-7 gap-1">
          {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day) => (
            <div key={day} className="text-center text-sm">
              {day}
            </div>
          ))}
          {days.map((day) => {
            const key = day.toISOString().slice(0, 10);
            return (
              <div
                key={key}
                className={`min-h-28 border p-1 ${day.getUTCMonth() === month.month ? "bg-slate-50" : "bg-slate-100 text-slate-500"}`}
              >
                <div className="text-right text-xs">{day.getUTCDate()}</div>
                {birthdays
                  .filter((b) => b.date === key)
                  .map((b) => (
                    <p
                      key={b.id}
                      className="my-1 rounded bg-rose-100 p-1 text-xs"
                    >
                      {b.label}
                    </p>
                  ))}
                {events
                  .filter(
                    (event) => belgradeDay(new Date(event.startsAt)) === key,
                  )
                  .map((event) => (
                    <button
                      key={event.id}
                      onClick={() => open(event)}
                      className="my-1 block w-full rounded bg-sky-100 p-1 text-left text-xs text-sky-950"
                    >
                      <span className="block">
                        {event.allDay
                          ? "Весь день"
                          : new Date(event.startsAt).toLocaleTimeString(
                              "ru-RU",
                              {
                                timeZone: "Europe/Belgrade",
                                hour: "2-digit",
                                minute: "2-digit",
                              },
                            )}{" "}
                        · {event.taskId ? "Задача" : "Событие"}
                        {event.isPrivate ? " · Личное" : ""}
                      </span>
                      <span className="font-medium">{event.title}</span>
                    </button>
                  ))}
              </div>
            );
          })}
        </div>
      </div>
      {editing !== undefined && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Событие календаря"
            className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl bg-white p-5"
          >
            <form onSubmit={save} className="space-y-3">
              <h2 className="text-xl font-semibold">
                {editing ? "Событие календаря" : "Новое событие"}
              </h2>
              {editing?.taskId && (
                <p className="text-sm">
                  Связано с задачей. Здесь можно изменить дату или убрать
                  событие из календаря. Остальные поля меняются в задаче.
                </p>
              )}
              <label className="block">
                Название
                <input
                  className={field}
                  name="title"
                  defaultValue={editing?.title ?? ""}
                  required
                  maxLength={500}
                  disabled={!editable || Boolean(editing?.taskId)}
                />
              </label>
              <label className="block">
                Описание
                <textarea
                  className={field}
                  name="description"
                  defaultValue={editing?.description ?? ""}
                  maxLength={20000}
                  disabled={!editable || Boolean(editing?.taskId)}
                />
              </label>
              <label className="block">
                Дата
                <input
                  className={field}
                  type="date"
                  name="day"
                  defaultValue={
                    editing
                      ? belgradeDay(new Date(editing.startsAt))
                      : belgradeDay(new Date())
                  }
                  required
                  disabled={!editable}
                />
              </label>
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  disabled={!editable || Boolean(editing?.taskId)}
                />
                Весь день
              </label>
              {!allDay && (
                <label className="block">
                  Время в Белграде
                  <input
                    className={field}
                    type="time"
                    name="time"
                    defaultValue={
                      editing
                        ? new Date(editing.startsAt).toLocaleTimeString(
                            "en-GB",
                            {
                              timeZone: "Europe/Belgrade",
                              hour: "2-digit",
                              minute: "2-digit",
                            },
                          )
                        : "09:00"
                    }
                    required
                    disabled={!editable}
                  />
                </label>
              )}
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={privateEvent}
                  onChange={(e) => setPrivateEvent(e.target.checked)}
                  disabled={!editable || Boolean(editing?.taskId)}
                />
                Приватное событие
              </label>
              {!privateEvent && !editing?.taskId && (
                <label className="block">
                  Кому напомнить (автор включён автоматически)
                  <select
                    className={field}
                    multiple
                    name="recipientIds"
                    defaultValue={
                      editing?.recipients.map((r) => r.userId) ?? []
                    }
                    disabled={!editable}
                  >
                    {users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.login}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {error && (
                <p role="alert" className="text-red-700">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                {editable && (
                  <button
                    disabled={busy}
                    className="rounded bg-slate-900 px-4 py-2 text-white"
                  >
                    {busy ? "Сохранение…" : "Сохранить"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(undefined)}
                >
                  Закрыть
                </button>
                {editing && editable && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={remove}
                    className="text-red-700"
                  >
                    {editing.taskId ? "Убрать из календаря" : "Удалить"}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
