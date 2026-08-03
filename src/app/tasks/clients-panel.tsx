"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  CLIENT_STATUSES,
  CLIENT_STATUS_BADGE_CLASS,
  CLIENT_STATUS_LABELS,
  DEFAULT_CLIENT_STATUS,
  formatClientBirthday,
  isClientStatus,
  type ClientStatus,
} from "@/lib/clients";

export type ClientTagOption = {
  id: string;
  name: string;
  sortOrder: number;
};

export type ClientListItem = {
  id: string;
  name: string | null;
  contact: string | null;
  messenger: string | null;
  email: string | null;
  birthDay: number | null;
  birthMonth: number | null;
  birthYear: number | null;
  notes: string | null;
  status: string;
  createdAt: string;
  createdBy: { id: string; login: string } | null;
  tags: ClientTagOption[];
};

type ClientFormState = {
  name: string;
  contact: string;
  messenger: string;
  email: string;
  birthDay: string;
  birthMonth: string;
  birthYear: string;
  notes: string;
  status: ClientStatus;
  tagIds: string[];
};

const emptyForm = (): ClientFormState => ({
  name: "",
  contact: "",
  messenger: "",
  email: "",
  birthDay: "",
  birthMonth: "",
  birthYear: "",
  notes: "",
  status: DEFAULT_CLIENT_STATUS,
  tagIds: [],
});

function formFromClient(client: ClientListItem): ClientFormState {
  return {
    name: client.name ?? "",
    contact: client.contact ?? "",
    messenger: client.messenger ?? "",
    email: client.email ?? "",
    birthDay: client.birthDay != null ? String(client.birthDay) : "",
    birthMonth: client.birthMonth != null ? String(client.birthMonth) : "",
    birthYear: client.birthYear != null ? String(client.birthYear) : "",
    notes: client.notes ?? "",
    status: isClientStatus(client.status)
      ? client.status
      : DEFAULT_CLIENT_STATUS,
    tagIds: client.tags.map((t) => t.id),
  };
}

function formToPayload(form: ClientFormState) {
  return {
    name: form.name,
    contact: form.contact,
    messenger: form.messenger,
    email: form.email,
    notes: form.notes,
    status: form.status,
    birthDay: form.birthDay.trim() === "" ? null : form.birthDay,
    birthMonth: form.birthMonth.trim() === "" ? null : form.birthMonth,
    birthYear: form.birthYear.trim() === "" ? null : form.birthYear,
    tagIds: form.tagIds,
  };
}

function formatCreatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function displayName(client: ClientListItem): string {
  const name = client.name?.trim();
  return name ? name : "Без имени";
}

function clientStatusOf(value: string): ClientStatus {
  return isClientStatus(value) ? value : DEFAULT_CLIENT_STATUS;
}

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

type SortKey = "name" | "status" | "birthday" | "createdAt";
type SortDir = "asc" | "desc";

/** VIP → Активный → Потенциальный → Архив */
const STATUS_SORT_ORDER: Record<ClientStatus, number> = {
  vip: 0,
  active: 1,
  potential: 2,
  archive: 3,
};

function normalizeSearchText(value: string | null | undefined): string {
  return (value ?? "").trim().toLowerCase();
}

function clientMatchesSearch(client: ClientListItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    client.name,
    client.contact,
    client.messenger,
    client.email,
    client.notes,
  ]
    .map(normalizeSearchText)
    .join("\n");
  return haystack.includes(q);
}

function birthdaySortKey(client: ClientListItem): number | null {
  if (client.birthMonth == null || client.birthDay == null) return null;
  return client.birthMonth * 100 + client.birthDay;
}

function compareClients(
  a: ClientListItem,
  b: ClientListItem,
  sortKey: SortKey,
  sortDir: SortDir,
): number {
  const dir = sortDir === "asc" ? 1 : -1;
  let result = 0;

  if (sortKey === "name") {
    const aName = a.name?.trim() ?? "";
    const bName = b.name?.trim() ?? "";
    const aEmpty = aName === "";
    const bEmpty = bName === "";
    if (aEmpty !== bEmpty) {
      // Nameless always at the bottom, regardless of direction.
      return aEmpty ? 1 : -1;
    }
    result = aName.localeCompare(bName, "ru", { sensitivity: "base" });
  } else if (sortKey === "status") {
    result =
      STATUS_SORT_ORDER[clientStatusOf(a.status)] -
      STATUS_SORT_ORDER[clientStatusOf(b.status)];
  } else if (sortKey === "birthday") {
    const aKey = birthdaySortKey(a);
    const bKey = birthdaySortKey(b);
    if (aKey == null && bKey == null) result = 0;
    else if (aKey == null) return 1;
    else if (bKey == null) return -1;
    else result = aKey - bKey;
  } else {
    const aTime = new Date(a.createdAt).getTime();
    const bTime = new Date(b.createdAt).getTime();
    const aValid = !Number.isNaN(aTime);
    const bValid = !Number.isNaN(bTime);
    if (!aValid && !bValid) result = 0;
    else if (!aValid) return 1;
    else if (!bValid) return -1;
    else result = aTime - bTime;
  }

  if (result !== 0) return result * dir;
  return a.id.localeCompare(b.id);
}

function SortableTh({
  label,
  column,
  sortKey,
  sortDir,
  onSort,
}: {
  label: string;
  column: SortKey;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (column: SortKey) => void;
}) {
  const active = sortKey === column;
  return (
    <th className="whitespace-nowrap px-3 py-2.5 sm:px-4">
      <button
        type="button"
        className={cx(
          "inline-flex items-center gap-1 uppercase tracking-wide transition",
          active ? "text-slate-800" : "text-slate-500 hover:text-slate-700",
        )}
        onClick={() => onSort(column)}
      >
        {label}
        {active ? (
          <span className="text-[10px] font-normal normal-case" aria-hidden>
            {sortDir === "asc" ? "↑" : "↓"}
          </span>
        ) : null}
      </button>
    </th>
  );
}

const fieldLabelClass = "mb-1 block text-xs font-medium text-slate-500";
const fieldInputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8";
const fieldSelectClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8";
const modalOverlayClass =
  "fixed inset-0 z-[104] flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]";
const modalPanelClass =
  "max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[20px] border border-slate-200/80 bg-white p-5 shadow-xl shadow-slate-300/25";
const modalTitleClass = "text-lg font-semibold tracking-tight text-slate-900";
const modalFooterClass =
  "mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3.5";
const modalErrorClass =
  "rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700";
const btnPrimaryClass =
  "inline-flex items-center justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-50 sm:px-3.5 sm:py-2 sm:text-sm";
const btnSecondaryClass =
  "inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:pointer-events-none disabled:opacity-50";
const btnDangerClass =
  "inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:border-red-300 hover:bg-red-100 disabled:pointer-events-none disabled:opacity-50";
const btnGhostClass =
  "inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-50";
const statusBadgeClass =
  "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none";
const tagChipClass =
  "inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium text-slate-600";

const MONTH_OPTIONS = [
  { value: "", label: "Месяц" },
  { value: "1", label: "Январь" },
  { value: "2", label: "Февраль" },
  { value: "3", label: "Март" },
  { value: "4", label: "Апрель" },
  { value: "5", label: "Май" },
  { value: "6", label: "Июнь" },
  { value: "7", label: "Июль" },
  { value: "8", label: "Август" },
  { value: "9", label: "Сентябрь" },
  { value: "10", label: "Октябрь" },
  { value: "11", label: "Ноябрь" },
  { value: "12", label: "Декабрь" },
] as const;

function StatusBadge({ status }: { status: string }) {
  const value = clientStatusOf(status);
  return (
    <span className={cx(statusBadgeClass, CLIENT_STATUS_BADGE_CLASS[value])}>
      {CLIENT_STATUS_LABELS[value]}
    </span>
  );
}

function ClientFormFields({
  form,
  onChange,
  idPrefix,
  availableTags,
}: {
  form: ClientFormState;
  onChange: (next: ClientFormState) => void;
  idPrefix: string;
  availableTags: ClientTagOption[];
}) {
  function toggleTag(tagId: string) {
    const has = form.tagIds.includes(tagId);
    onChange({
      ...form,
      tagIds: has
        ? form.tagIds.filter((id) => id !== tagId)
        : [...form.tagIds, tagId],
    });
  }

  return (
    <div className="mt-4 space-y-3">
      <div>
        <label htmlFor={`${idPrefix}-name`} className={fieldLabelClass}>
          Имя
        </label>
        <input
          id={`${idPrefix}-name`}
          className={fieldInputClass}
          value={form.name}
          onChange={(e) => onChange({ ...form, name: e.target.value })}
          placeholder="Необязательно"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-status`} className={fieldLabelClass}>
          Статус
        </label>
        <select
          id={`${idPrefix}-status`}
          className={fieldSelectClass}
          value={form.status}
          onChange={(e) =>
            onChange({
              ...form,
              status: clientStatusOf(e.target.value),
            })
          }
        >
          {CLIENT_STATUSES.map((status) => (
            <option key={status} value={status}>
              {CLIENT_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <div className={fieldLabelClass}>Теги</div>
        {availableTags.length === 0 ? (
          <p className="text-xs text-slate-400">Теги пока недоступны</p>
        ) : (
          <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
            {availableTags.map((tag) => {
              const checked = form.tagIds.includes(tag.id);
              return (
                <label
                  key={tag.id}
                  className={cx(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-xs transition",
                    checked
                      ? "border-slate-300 bg-white text-slate-900 shadow-sm"
                      : "border-transparent text-slate-600 hover:bg-white/70",
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-3.5 rounded border-slate-300 text-slate-900 focus:ring-slate-900/20"
                    checked={checked}
                    onChange={() => toggleTag(tag.id)}
                  />
                  {tag.name}
                </label>
              );
            })}
          </div>
        )}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-contact`} className={fieldLabelClass}>
          Контакт
        </label>
        <input
          id={`${idPrefix}-contact`}
          className={fieldInputClass}
          value={form.contact}
          onChange={(e) => onChange({ ...form, contact: e.target.value })}
          placeholder="Телефон или другой контакт"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-messenger`} className={fieldLabelClass}>
          Мессенджер
        </label>
        <input
          id={`${idPrefix}-messenger`}
          className={fieldInputClass}
          value={form.messenger}
          onChange={(e) => onChange({ ...form, messenger: e.target.value })}
          placeholder="Telegram, WhatsApp…"
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-email`} className={fieldLabelClass}>
          Email
        </label>
        <input
          id={`${idPrefix}-email`}
          type="email"
          className={fieldInputClass}
          value={form.email}
          onChange={(e) => onChange({ ...form, email: e.target.value })}
          placeholder="email@example.com"
        />
      </div>
      <div>
        <div className={fieldLabelClass}>День рождения</div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label htmlFor={`${idPrefix}-birth-day`} className="sr-only">
              День
            </label>
            <input
              id={`${idPrefix}-birth-day`}
              inputMode="numeric"
              className={fieldInputClass}
              value={form.birthDay}
              onChange={(e) => onChange({ ...form, birthDay: e.target.value })}
              placeholder="День"
            />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-birth-month`} className="sr-only">
              Месяц
            </label>
            <select
              id={`${idPrefix}-birth-month`}
              className={fieldSelectClass}
              value={form.birthMonth}
              onChange={(e) =>
                onChange({ ...form, birthMonth: e.target.value })
              }
            >
              {MONTH_OPTIONS.map((opt) => (
                <option key={opt.value || "empty"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${idPrefix}-birth-year`} className="sr-only">
              Год
            </label>
            <input
              id={`${idPrefix}-birth-year`}
              inputMode="numeric"
              className={fieldInputClass}
              value={form.birthYear}
              onChange={(e) => onChange({ ...form, birthYear: e.target.value })}
              placeholder="Год"
            />
          </div>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          Год указывать необязательно
        </p>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-notes`} className={fieldLabelClass}>
          Комментарий
        </label>
        <textarea
          id={`${idPrefix}-notes`}
          rows={3}
          className={fieldInputClass}
          value={form.notes}
          onChange={(e) => onChange({ ...form, notes: e.target.value })}
          placeholder="Заметки о клиенте"
        />
      </div>
    </div>
  );
}

export default function ClientsPanel() {
  const [clients, setClients] = useState<ClientListItem[]>([]);
  const [availableTags, setAvailableTags] = useState<ClientTagOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<ClientStatus | "">("");
  const [tagFilterIds, setTagFilterIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<ClientFormState>(emptyForm);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [selected, setSelected] = useState<ClientListItem | null>(null);
  const [editForm, setEditForm] = useState<ClientFormState>(emptyForm);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadClients = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const response = await fetch("/api/clients");
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setListError(payload?.error ?? "Не удалось загрузить клиентов");
        setClients([]);
        setAvailableTags([]);
        return;
      }
      const data = (await response.json()) as {
        clients?: ClientListItem[];
        tags?: ClientTagOption[];
      };
      setClients(data.clients ?? []);
      setAvailableTags(data.tags ?? []);
    } catch {
      setListError("Не удалось загрузить клиентов");
      setClients([]);
      setAvailableTags([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClients();
  }, [loadClients]);

  const visibleClients = useMemo(() => {
    const filtered = clients.filter((client) => {
      if (!clientMatchesSearch(client, searchQuery)) return false;
      if (statusFilter && clientStatusOf(client.status) !== statusFilter) {
        return false;
      }
      if (tagFilterIds.length > 0) {
        const clientTagIds = new Set(client.tags.map((t) => t.id));
        const hasAll = tagFilterIds.every((id) => clientTagIds.has(id));
        if (!hasAll) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) =>
      compareClients(a, b, sortKey, sortDir),
    );
  }, [clients, searchQuery, statusFilter, tagFilterIds, sortKey, sortDir]);

  const filtersActive = statusFilter !== "" || tagFilterIds.length > 0;

  function resetFilters() {
    setStatusFilter("");
    setTagFilterIds([]);
  }

  function toggleTagFilter(tagId: string) {
    setTagFilterIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId],
    );
  }

  function handleSort(column: SortKey) {
    if (sortKey === column) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(column);
    setSortDir("asc");
  }

  function openCreate() {
    setCreateForm(emptyForm());
    setCreateError(null);
    setIsCreateOpen(true);
  }

  function closeCreate() {
    if (isCreating) return;
    setIsCreateOpen(false);
    setCreateError(null);
  }

  function openClient(client: ClientListItem) {
    setSelected(client);
    setEditForm(formFromClient(client));
    setEditError(null);
    setConfirmDelete(false);
  }

  function closeClient() {
    if (isSaving || isDeleting) return;
    setSelected(null);
    setEditError(null);
    setConfirmDelete(false);
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setIsCreating(true);
    setCreateError(null);
    try {
      const response = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formToPayload(createForm)),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        client?: ClientListItem;
      } | null;
      if (!response.ok || !payload?.client) {
        setCreateError(payload?.error ?? "Не удалось создать клиента");
        return;
      }
      setClients((prev) => [payload.client!, ...prev]);
      setIsCreateOpen(false);
      setCreateForm(emptyForm());
    } catch {
      setCreateError("Не удалось создать клиента");
    } finally {
      setIsCreating(false);
    }
  }

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setIsSaving(true);
    setEditError(null);
    try {
      const response = await fetch(`/api/clients/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formToPayload(editForm)),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        client?: ClientListItem;
      } | null;
      if (!response.ok || !payload?.client) {
        setEditError(payload?.error ?? "Не удалось сохранить");
        return;
      }
      setClients((prev) =>
        prev.map((c) => (c.id === payload.client!.id ? payload.client! : c)),
      );
      setSelected(payload.client);
      setEditForm(formFromClient(payload.client));
    } catch {
      setEditError("Не удалось сохранить");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!selected) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setIsDeleting(true);
    setEditError(null);
    try {
      const response = await fetch(`/api/clients/${selected.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setEditError(payload?.error ?? "Не удалось удалить");
        setConfirmDelete(false);
        return;
      }
      setClients((prev) => prev.filter((c) => c.id !== selected.id));
      setSelected(null);
      setConfirmDelete(false);
    } catch {
      setEditError("Не удалось удалить");
      setConfirmDelete(false);
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
        <div className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-3.5">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900">
              Клиенты
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              База клиентов команды QuizHeroes
            </p>
          </div>
          <button
            type="button"
            className={btnPrimaryClass}
            onClick={() => openCreate()}
          >
            Добавить клиента
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
        <div className="flex flex-col gap-2.5 px-3 py-3 sm:px-3.5">
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <div className="min-w-0 flex-1">
              <label htmlFor="clients-search" className="sr-only">
                Поиск по клиентам
              </label>
              <input
                id="clients-search"
                type="search"
                className={fieldInputClass}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Поиск по клиентам…"
                autoComplete="off"
              />
            </div>
            <button
              type="button"
              className={cx(
                btnSecondaryClass,
                "w-full shrink-0 md:w-auto",
                (isFiltersOpen || filtersActive) &&
                  "border-slate-300 bg-slate-50",
              )}
              aria-expanded={isFiltersOpen}
              onClick={() => setIsFiltersOpen((open) => !open)}
            >
              Фильтры
              {filtersActive ? (
                <span className="ml-1.5 inline-flex size-1.5 rounded-full bg-slate-700" />
              ) : null}
            </button>
          </div>

          {isFiltersOpen ? (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-3">
              <div className="flex flex-col gap-3">
                <div className="max-w-xs">
                  <label
                    htmlFor="clients-filter-status"
                    className={fieldLabelClass}
                  >
                    Статус
                  </label>
                  <select
                    id="clients-filter-status"
                    className={fieldSelectClass}
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(
                        e.target.value === ""
                          ? ""
                          : clientStatusOf(e.target.value),
                      )
                    }
                  >
                    <option value="">Все статусы</option>
                    {CLIENT_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {CLIENT_STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className={fieldLabelClass}>Теги</div>
                  <div className="flex flex-wrap gap-1.5">
                    {availableTags.map((tag) => {
                      const active = tagFilterIds.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          className={cx(
                            "rounded-md border px-2 py-1 text-[11px] font-medium transition",
                            active
                              ? "border-slate-300 bg-slate-900 text-white"
                              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                          )}
                          aria-pressed={active}
                          onClick={() => toggleTagFilter(tag.id)}
                        >
                          {tag.name}
                        </button>
                      );
                    })}
                  </div>
                  {tagFilterIds.length > 0 ? (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      Показаны клиенты со всеми выбранными тегами
                    </p>
                  ) : null}
                </div>
                {filtersActive ? (
                  <div>
                    <button
                      type="button"
                      className={btnSecondaryClass}
                      onClick={() => resetFilters()}
                    >
                      Сбросить
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {listError ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {listError}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
        {loading ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">
            Загрузка…
          </p>
        ) : visibleClients.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">
            {clients.length === 0
              ? "Клиентов пока нет. Добавьте первого."
              : "Нет клиентов по выбранным условиям."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold tracking-wide">
                  <SortableTh
                    label="Имя"
                    column="name"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                  <SortableTh
                    label="Статус"
                    column="status"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                  <th className="whitespace-nowrap px-3 py-2.5 uppercase text-slate-500 sm:px-4">
                    Теги
                  </th>
                  <th className="whitespace-nowrap px-3 py-2.5 uppercase text-slate-500 sm:px-4">
                    Контакт
                  </th>
                  <th className="whitespace-nowrap px-3 py-2.5 uppercase text-slate-500 sm:px-4">
                    Мессенджер
                  </th>
                  <th className="whitespace-nowrap px-3 py-2.5 uppercase text-slate-500 sm:px-4">
                    Email
                  </th>
                  <SortableTh
                    label="День рождения"
                    column="birthday"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                  <th className="min-w-[10rem] px-3 py-2.5 uppercase text-slate-500 sm:px-4">
                    Комментарий
                  </th>
                  <th className="whitespace-nowrap px-3 py-2.5 uppercase text-slate-500 sm:px-4">
                    Добавил
                  </th>
                  <SortableTh
                    label="Дата добавления"
                    column="createdAt"
                    sortKey={sortKey}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                </tr>
              </thead>
              <tbody>
                {visibleClients.map((client) => (
                  <tr
                    key={client.id}
                    className="cursor-pointer border-b border-slate-100 last:border-b-0 transition hover:bg-slate-50/80"
                    onClick={() => openClient(client)}
                  >
                    <td className="max-w-[12rem] px-3 py-2.5 font-medium text-slate-900 sm:px-4">
                      <span className="line-clamp-2 break-words">
                        {displayName(client)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 sm:px-4">
                      <StatusBadge status={client.status} />
                    </td>
                    <td className="max-w-[14rem] px-3 py-2.5 sm:px-4">
                      {client.tags.length === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {client.tags.map((tag) => (
                            <span key={tag.id} className={tagChipClass}>
                              {tag.name}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="max-w-[10rem] px-3 py-2.5 text-slate-600 sm:px-4">
                      <span className="line-clamp-2 break-words">
                        {client.contact?.trim() || "—"}
                      </span>
                    </td>
                    <td className="max-w-[10rem] px-3 py-2.5 text-slate-600 sm:px-4">
                      <span className="line-clamp-2 break-words">
                        {client.messenger?.trim() || "—"}
                      </span>
                    </td>
                    <td className="max-w-[12rem] px-3 py-2.5 text-slate-600 sm:px-4">
                      <span className="line-clamp-2 break-words">
                        {client.email?.trim() || "—"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600 sm:px-4">
                      {formatClientBirthday(
                        client.birthDay,
                        client.birthMonth,
                        client.birthYear,
                      )}
                    </td>
                    <td className="max-w-[14rem] px-3 py-2.5 text-slate-600 sm:px-4">
                      <span className="line-clamp-2 break-words">
                        {client.notes?.trim() || "—"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600 sm:px-4">
                      {client.createdBy?.login ?? "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600 sm:px-4">
                      {formatCreatedAt(client.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isCreateOpen
        ? createPortal(
            <div
              className={modalOverlayClass}
              role="dialog"
              aria-modal="true"
              aria-labelledby="client-create-title"
              onClick={() => closeCreate()}
            >
              <div
                className={modalPanelClass}
                onClick={(e) => e.stopPropagation()}
              >
                <h2 id="client-create-title" className={modalTitleClass}>
                  Новый клиент
                </h2>
                <form onSubmit={(e) => void handleCreate(e)}>
                  <ClientFormFields
                    form={createForm}
                    onChange={setCreateForm}
                    idPrefix="client-create"
                    availableTags={availableTags}
                  />
                  {createError ? (
                    <p className={`${modalErrorClass} mt-3`}>{createError}</p>
                  ) : null}
                  <div className={modalFooterClass}>
                    <button
                      type="button"
                      className={btnGhostClass}
                      disabled={isCreating}
                      onClick={() => closeCreate()}
                    >
                      Отмена
                    </button>
                    <button
                      type="submit"
                      className={btnPrimaryClass}
                      disabled={isCreating}
                    >
                      {isCreating ? "Сохранение…" : "Сохранить"}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}

      {selected
        ? createPortal(
            <div
              className={modalOverlayClass}
              role="dialog"
              aria-modal="true"
              aria-labelledby="client-edit-title"
              onClick={() => closeClient()}
            >
              <div
                className={modalPanelClass}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <h2 id="client-edit-title" className={modalTitleClass}>
                    {displayName(selected)}
                  </h2>
                  <button
                    type="button"
                    className={btnGhostClass}
                    disabled={isSaving || isDeleting}
                    onClick={() => closeClient()}
                  >
                    Закрыть
                  </button>
                </div>
                <form onSubmit={(e) => void handleSave(e)}>
                  <ClientFormFields
                    form={editForm}
                    onChange={setEditForm}
                    idPrefix="client-edit"
                    availableTags={availableTags}
                  />
                  {editError ? (
                    <p className={`${modalErrorClass} mt-3`}>{editError}</p>
                  ) : null}
                  {confirmDelete ? (
                    <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      Удалить клиента «{displayName(selected)}»? Это действие
                      нельзя отменить.
                    </p>
                  ) : null}
                  <div className={modalFooterClass}>
                    <button
                      type="button"
                      className={btnDangerClass}
                      disabled={isSaving || isDeleting}
                      onClick={() => void handleDelete()}
                    >
                      {isDeleting
                        ? "Удаление…"
                        : confirmDelete
                          ? "Подтвердить удаление"
                          : "Удалить"}
                    </button>
                    {confirmDelete ? (
                      <button
                        type="button"
                        className={btnSecondaryClass}
                        disabled={isDeleting}
                        onClick={() => setConfirmDelete(false)}
                      >
                        Отмена удаления
                      </button>
                    ) : null}
                    <div className="flex-1" />
                    <button
                      type="button"
                      className={btnGhostClass}
                      disabled={isSaving || isDeleting}
                      onClick={() => closeClient()}
                    >
                      Отмена
                    </button>
                    <button
                      type="submit"
                      className={btnPrimaryClass}
                      disabled={isSaving || isDeleting}
                    >
                      {isSaving ? "Сохранение…" : "Сохранить"}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
