"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Folder, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";
import { PROJECT_COLOR_PALETTE } from "@/lib/projects";

type UserOption = {
  id: string;
  login: string;
  color?: string | null;
};

type ProjectListItem = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; login: string };
  _count: { tasks: number; launches?: number };
  launches: Array<{ id: string; weekStart: string; createdAt: string }>;
  stats: {
    taskCount: number;
    uniqueAssigneeCount: number;
    launchCount: number;
    lastLaunchAt: string | null;
  };
};

type ProjectTaskItem = {
  id: string;
  title: string;
  description: string | null;
  assigneeId: string | null;
  priority: number | null;
  effort: number | null;
  deadlineOffsetDays: number | null;
  position: number;
  assignee: { id: string; login: string; color?: string | null } | null;
};

type ProjectDetail = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: { id: string; login: string };
  _count: { tasks: number };
  tasks: ProjectTaskItem[];
};

type ProjectsPanelProps = {
  isAdmin: boolean;
  onOpenBoard: () => void;
};

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function formatLaunchDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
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
const btnLaunchClass =
  "inline-flex items-center justify-center rounded-lg bg-emerald-700 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:pointer-events-none disabled:opacity-50";

const EFFORT_OPTIONS = [1, 2, 3, 5, 8, 13] as const;

function FolderCard({
  project,
  isAdmin,
  onOpen,
  onArchive,
  onDelete,
}: {
  project: ProjectListItem;
  isAdmin: boolean;
  onOpen: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const color = project.color ?? PROJECT_COLOR_PALETTE[0];

  return (
    <div className="group relative">
      <button
        type="button"
        onClick={onOpen}
        className="w-full text-left transition"
      >
        <div
          className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition group-hover:border-slate-300 group-hover:shadow-md"
          style={{ backgroundColor: `${color}55` }}
        >
          <div
            className="absolute left-4 top-0 h-3 w-16 rounded-b-md border border-t-0 border-slate-200/70"
            style={{ backgroundColor: color ?? undefined }}
            aria-hidden
          />
          <div className="relative px-4 pb-4 pt-6">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div
                className="inline-flex size-10 items-center justify-center rounded-xl border border-white/70 bg-white/80 text-slate-600 shadow-sm"
                aria-hidden
              >
                <Folder className="size-5" strokeWidth={1.75} />
              </div>
            </div>
            <h3 className="line-clamp-2 text-base font-semibold tracking-tight text-slate-900">
              {project.name}
            </h3>
            <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-slate-600">
              {project.description?.trim() || "Без описания"}
            </p>
            <div className="mt-2.5 space-y-0.5 text-[11px] leading-snug text-slate-500">
              <div>
                📋 {project.stats.taskCount}{" "}
                {pluralRu(
                  project.stats.taskCount,
                  "задача",
                  "задачи",
                  "задач",
                )}
              </div>
              <div>
                {project.stats.uniqueAssigneeCount === 0
                  ? "👥 Без исполнителей"
                  : `👥 ${project.stats.uniqueAssigneeCount} ${pluralRu(
                      project.stats.uniqueAssigneeCount,
                      "исполнитель",
                      "исполнителя",
                      "исполнителей",
                    )}`}
              </div>
              <div>
                {project.stats.lastLaunchAt
                  ? `🚀 Последний запуск ${formatLaunchDate(project.stats.lastLaunchAt)}`
                  : "Никогда не запускался"}
              </div>
              <div>🔁 Запусков: {project.stats.launchCount}</div>
            </div>
          </div>
        </div>
      </button>
      {isAdmin ? (
        <div className="absolute right-2 top-5">
          <button
            type="button"
            className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200/80 bg-white/90 text-slate-500 shadow-sm transition hover:text-slate-800"
            aria-label="Меню проекта"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
          >
            <MoreHorizontal className="size-4" strokeWidth={1.75} />
          </button>
          {menuOpen ? (
            <div
              className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="flex w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                onClick={() => {
                  setMenuOpen(false);
                  onArchive();
                }}
              >
                В архив
              </button>
              <button
                type="button"
                className="flex w-full px-3 py-1.5 text-left text-xs text-red-700 hover:bg-red-50"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete();
                }}
              >
                Удалить
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export default function ProjectsPanel({
  isAdmin,
  onOpenBoard,
}: ProjectsPanelProps) {
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createColor, setCreateColor] = useState<string>(PROJECT_COLOR_PALETTE[0]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ProjectTaskItem | null>(null);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [taskPriority, setTaskPriority] = useState("3");
  const [taskEffort, setTaskEffort] = useState("3");
  const [taskDeadlineDays, setTaskDeadlineDays] = useState("");
  const [taskError, setTaskError] = useState<string | null>(null);
  const [isTaskSaving, setIsTaskSaving] = useState(false);

  const [launchConfirmOpen, setLaunchConfirmOpen] = useState(false);
  const [launchForceMode, setLaunchForceMode] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [isLaunching, setIsLaunching] = useState(false);
  const [launchSuccess, setLaunchSuccess] = useState<{
    taskCount: number;
  } | null>(null);

  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [isReordering, setIsReordering] = useState(false);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const response = await fetch("/api/projects");
      if (!response.ok) {
        setListError("Не удалось загрузить проекты");
        setProjects([]);
        return;
      }
      const data = (await response.json()) as { projects?: ProjectListItem[] };
      setProjects(data.projects ?? []);
    } catch {
      setListError("Не удалось загрузить проекты");
      setProjects([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      const response = await fetch("/api/users");
      if (!response.ok) return;
      const data = (await response.json()) as { users?: UserOption[] };
      setUsers(data.users ?? []);
    } catch {
      /* optional */
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const response = await fetch(`/api/projects/${id}`);
      if (!response.ok) {
        setDetailError("Не удалось открыть проект");
        setDetail(null);
        return;
      }
      const data = (await response.json()) as { project?: ProjectDetail };
      setDetail(data.project ?? null);
    } catch {
      setDetailError("Не удалось открыть проект");
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
    void loadUsers();
  }, [loadProjects, loadUsers]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  const taskCount = detail?.tasks.length ?? 0;

  function openCreate() {
    setCreateName("");
    setCreateDescription("");
    setCreateColor(PROJECT_COLOR_PALETTE[0]);
    setCreateError(null);
    setIsCreateOpen(true);
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setIsCreating(true);
    setCreateError(null);
    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: createName,
          description: createDescription,
          color: createColor,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        project?: ProjectListItem;
      } | null;
      if (!response.ok || !payload?.project) {
        setCreateError(payload?.error ?? "Не удалось создать проект");
        return;
      }
      setProjects((prev) => [payload.project!, ...prev]);
      setIsCreateOpen(false);
      setSelectedId(payload.project.id);
      setLaunchSuccess(null);
    } catch {
      setCreateError("Не удалось создать проект");
    } finally {
      setIsCreating(false);
    }
  }

  function openTaskForm(task?: ProjectTaskItem) {
    setEditingTask(task ?? null);
    setTaskTitle(task?.title ?? "");
    setTaskDescription(task?.description ?? "");
    setTaskAssigneeId(task?.assigneeId ?? "");
    setTaskPriority(task?.priority != null ? String(task.priority) : "3");
    setTaskEffort(task?.effort != null ? String(task.effort) : "3");
    setTaskDeadlineDays(
      task?.deadlineOffsetDays != null ? String(task.deadlineOffsetDays) : "",
    );
    setTaskError(null);
    setIsTaskFormOpen(true);
  }

  async function handleSaveTask(event: FormEvent) {
    event.preventDefault();
    if (!selectedId) return;
    setIsTaskSaving(true);
    setTaskError(null);
    const body = {
      title: taskTitle,
      description: taskDescription,
      assigneeId: taskAssigneeId || null,
      priority: taskPriority ? Number(taskPriority) : null,
      effort: taskEffort ? Number(taskEffort) : null,
      deadlineOffsetDays:
        taskDeadlineDays.trim() === "" ? null : Number(taskDeadlineDays),
    };
    try {
      const response = await fetch(
        editingTask
          ? `/api/projects/${selectedId}/tasks/${editingTask.id}`
          : `/api/projects/${selectedId}/tasks`,
        {
          method: editingTask ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        setTaskError(payload?.error ?? "Не удалось сохранить задачу");
        return;
      }
      setIsTaskFormOpen(false);
      await loadDetail(selectedId);
      await loadProjects();
    } catch {
      setTaskError("Не удалось сохранить задачу");
    } finally {
      setIsTaskSaving(false);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!selectedId) return;
    if (!window.confirm("Удалить задачу из проекта?")) return;
    const response = await fetch(
      `/api/projects/${selectedId}/tasks/${taskId}`,
      { method: "DELETE" },
    );
    if (response.ok) {
      await loadDetail(selectedId);
      await loadProjects();
    }
  }

  async function persistOrder(nextTasks: ProjectTaskItem[]) {
    if (!selectedId) return;
    setDetail((prev) => (prev ? { ...prev, tasks: nextTasks } : prev));
    setIsReordering(true);
    try {
      await fetch(`/api/projects/${selectedId}/tasks/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskIds: nextTasks.map((t) => t.id) }),
      });
      await loadProjects();
    } finally {
      setIsReordering(false);
    }
  }

  function moveTask(taskId: string, direction: -1 | 1) {
    if (!detail) return;
    const ids = detail.tasks.map((t) => t.id);
    const idx = ids.indexOf(taskId);
    const nextIdx = idx + direction;
    if (idx < 0 || nextIdx < 0 || nextIdx >= ids.length) return;
    const next = [...detail.tasks];
    const [item] = next.splice(idx, 1);
    next.splice(nextIdx, 0, item!);
    void persistOrder(next);
  }

  function onDropReorder(targetId: string) {
    if (!detail || !dragTaskId || dragTaskId === targetId) {
      setDragTaskId(null);
      return;
    }
    const next = [...detail.tasks];
    const from = next.findIndex((t) => t.id === dragTaskId);
    const to = next.findIndex((t) => t.id === targetId);
    if (from < 0 || to < 0) {
      setDragTaskId(null);
      return;
    }
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item!);
    setDragTaskId(null);
    void persistOrder(next);
  }

  async function handleLaunch(force = false) {
    if (!selectedId || !detail) return;
    setIsLaunching(true);
    setLaunchError(null);
    try {
      const response = await fetch(`/api/projects/${selectedId}/launch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        alreadyLaunched?: boolean;
        taskCount?: number;
      } | null;

      if (response.status === 409 && payload?.alreadyLaunched) {
        setLaunchConfirmOpen(false);
        setLaunchForceMode(true);
        setLaunchError(payload.error ?? "Проект уже запускался в эту неделю");
        return;
      }

      if (!response.ok) {
        setLaunchError(payload?.error ?? "Не удалось запустить проект");
        return;
      }

      setLaunchConfirmOpen(false);
      setLaunchForceMode(false);
      setLaunchSuccess({ taskCount: payload?.taskCount ?? detail.tasks.length });
      await loadDetail(selectedId);
      await loadProjects();
    } catch {
      setLaunchError("Не удалось запустить проект");
    } finally {
      setIsLaunching(false);
    }
  }

  async function archiveProject(id: string) {
    if (!window.confirm("Архивировать проект?")) return;
    const response = await fetch(`/api/projects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ archived: true }),
    });
    if (response.ok) {
      if (selectedId === id) {
        setSelectedId(null);
        setDetail(null);
      }
      await loadProjects();
    }
  }

  async function deleteProject(id: string) {
    if (!window.confirm("Удалить проект безвозвратно?")) return;
    const response = await fetch(`/api/projects/${id}`, { method: "DELETE" });
    if (response.ok) {
      if (selectedId === id) {
        setSelectedId(null);
        setDetail(null);
      }
      await loadProjects();
    }
  }

  const folderGrid = (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {projects.map((project) => (
          <FolderCard
            key={project.id}
            project={project}
            isAdmin={isAdmin}
            onOpen={() => {
              setSelectedId(project.id);
              setLaunchSuccess(null);
              setLaunchForceMode(false);
              setLaunchError(null);
            }}
            onArchive={() => void archiveProject(project.id)}
            onDelete={() => void deleteProject(project.id)}
          />
        ))}
      </div>
    );

  if (selectedId) {
    return (
      <div className="space-y-3">
        <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
          <div className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-3.5">
            <div className="min-w-0">
              <button
                type="button"
                className={btnGhostClass}
                onClick={() => {
                  setSelectedId(null);
                  setDetail(null);
                  setLaunchSuccess(null);
                }}
              >
                ← Назад к проектам
              </button>
              {detailLoading ? (
                <p className="mt-2 text-sm text-slate-500">Загрузка…</p>
              ) : detail ? (
                <>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span
                      className="inline-block size-3 rounded-full border border-slate-200"
                      style={{ backgroundColor: detail.color ?? "#E5E7EB" }}
                      aria-hidden
                    />
                    <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                      {detail.name}
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    {detail.description?.trim() || "Без описания"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Задач: {detail.tasks.length}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-red-600">
                  {detailError ?? "Проект не найден"}
                </p>
              )}
            </div>
            {detail ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btnSecondaryClass}
                  onClick={() => openTaskForm()}
                >
                  Добавить задачу
                </button>
                <button
                  type="button"
                  className={btnLaunchClass}
                  disabled={detail.tasks.length === 0}
                  onClick={() => {
                    setLaunchForceMode(false);
                    setLaunchError(null);
                    setLaunchConfirmOpen(true);
                  }}
                >
                  В реализацию
                </button>
              </div>
            ) : null}
          </div>
        </div>

        {launchSuccess ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-900">
            <p>
              Проект запущен: в колонку «Неделя» добавлено задач:{" "}
              <span className="font-semibold">{launchSuccess.taskCount}</span>
            </p>
            <button
              type="button"
              className={cx(btnPrimaryClass, "mt-2")}
              onClick={() => onOpenBoard()}
            >
              Открыть доску
            </button>
          </div>
        ) : null}

        {launchForceMode ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
            <p className="font-medium">
              Этот проект уже запускался в текущую неделю
            </p>
            <p className="mt-1 text-amber-900/80">
              Повторный запуск создаст ещё один набор задач.
            </p>
            {launchError ? (
              <p className="mt-2 text-amber-900">{launchError}</p>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={btnSecondaryClass}
                disabled={isLaunching}
                onClick={() => {
                  setLaunchForceMode(false);
                  setLaunchError(null);
                }}
              >
                Отмена
              </button>
              <button
                type="button"
                className={btnLaunchClass}
                disabled={isLaunching}
                onClick={() => void handleLaunch(true)}
              >
                {isLaunching ? "Запуск…" : "Запустить повторно"}
              </button>
            </div>
          </div>
        ) : null}

        <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
          {!detail || detail.tasks.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-500">
              В проекте пока нет задач. Добавьте шаблонные задачи.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {detail.tasks.map((task, index) => (
                <li
                  key={task.id}
                  className={cx(
                    "flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-3 sm:px-4",
                    dragTaskId === task.id && "bg-slate-50",
                  )}
                  draggable={!isReordering}
                  onDragStart={() => setDragTaskId(task.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => onDropReorder(task.id)}
                >
                  <div className="flex items-center gap-2 sm:w-16">
                    <span
                      className="hidden cursor-grab text-slate-300 sm:inline"
                      title="Перетащите для сортировки"
                      aria-hidden
                    >
                      ⋮⋮
                    </span>
                    <div className="flex gap-1 sm:hidden">
                      <button
                        type="button"
                        className={btnSecondaryClass}
                        disabled={index === 0 || isReordering}
                        aria-label="Выше"
                        onClick={() => moveTask(task.id, -1)}
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        className={btnSecondaryClass}
                        disabled={
                          index === detail.tasks.length - 1 || isReordering
                        }
                        aria-label="Ниже"
                        onClick={() => moveTask(task.id, 1)}
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-900">{task.title}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>
                        Исполнитель: {task.assignee?.login ?? "—"}
                      </span>
                      <span>Приоритет: {task.priority ?? "—"}</span>
                      <span>Оценка: {task.effort ?? "—"}</span>
                      <span>
                        Дедлайн:{" "}
                        {task.deadlineOffsetDays != null
                          ? `+${task.deadlineOffsetDays} дн.`
                          : "—"}
                      </span>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className={btnSecondaryClass}
                      aria-label="Редактировать"
                      onClick={() => openTaskForm(task)}
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      className={btnDangerClass}
                      aria-label="Удалить"
                      onClick={() => void handleDeleteTask(task.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {launchConfirmOpen
          ? createPortal(
              <div
                className={modalOverlayClass}
                role="dialog"
                aria-modal="true"
                onClick={() => !isLaunching && setLaunchConfirmOpen(false)}
              >
                <div
                  className={modalPanelClass}
                  onClick={(e) => e.stopPropagation()}
                >
                  <h2 className={modalTitleClass}>В реализацию</h2>
                  <p className="mt-3 text-sm text-slate-600">
                    Перенести проект в реализацию? В текущую неделю будет
                    добавлено задач:{" "}
                    <span className="font-semibold text-slate-900">
                      {taskCount}
                    </span>
                    .
                  </p>
                  {launchError ? (
                    <p className={cx(modalErrorClass, "mt-3")}>{launchError}</p>
                  ) : null}
                  <div className={modalFooterClass}>
                    <button
                      type="button"
                      className={btnGhostClass}
                      disabled={isLaunching}
                      onClick={() => setLaunchConfirmOpen(false)}
                    >
                      Отмена
                    </button>
                    <button
                      type="button"
                      className={btnLaunchClass}
                      disabled={isLaunching}
                      onClick={() => void handleLaunch(false)}
                    >
                      {isLaunching ? "Запуск…" : "Запустить"}
                    </button>
                  </div>
                </div>
              </div>,
              document.body,
            )
          : null}

        {isTaskFormOpen
          ? createPortal(
              <div
                className={modalOverlayClass}
                role="dialog"
                aria-modal="true"
                onClick={() => !isTaskSaving && setIsTaskFormOpen(false)}
              >
                <div
                  className={modalPanelClass}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h2 className={modalTitleClass}>
                      {editingTask ? "Редактировать задачу" : "Новая задача"}
                    </h2>
                    <button
                      type="button"
                      className={btnGhostClass}
                      onClick={() => setIsTaskFormOpen(false)}
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <form onSubmit={(e) => void handleSaveTask(e)} className="mt-4 space-y-3">
                    <div>
                      <label className={fieldLabelClass} htmlFor="pt-title">
                        Название
                      </label>
                      <input
                        id="pt-title"
                        className={fieldInputClass}
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        required
                      />
                    </div>
                    <div>
                      <label className={fieldLabelClass} htmlFor="pt-desc">
                        Описание
                      </label>
                      <textarea
                        id="pt-desc"
                        className={fieldInputClass}
                        rows={3}
                        value={taskDescription}
                        onChange={(e) => setTaskDescription(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className={fieldLabelClass} htmlFor="pt-assignee">
                        Исполнитель
                      </label>
                      <select
                        id="pt-assignee"
                        className={fieldSelectClass}
                        value={taskAssigneeId}
                        onChange={(e) => setTaskAssigneeId(e.target.value)}
                      >
                        <option value="">Без исполнителя</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.login}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={fieldLabelClass} htmlFor="pt-priority">
                          Приоритет
                        </label>
                        <select
                          id="pt-priority"
                          className={fieldSelectClass}
                          value={taskPriority}
                          onChange={(e) => setTaskPriority(e.target.value)}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className={fieldLabelClass} htmlFor="pt-effort">
                          Оценка
                        </label>
                        <select
                          id="pt-effort"
                          className={fieldSelectClass}
                          value={taskEffort}
                          onChange={(e) => setTaskEffort(e.target.value)}
                        >
                          {EFFORT_OPTIONS.map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className={fieldLabelClass} htmlFor="pt-deadline">
                        Дедлайн через N дней после запуска
                      </label>
                      <input
                        id="pt-deadline"
                        inputMode="numeric"
                        className={fieldInputClass}
                        value={taskDeadlineDays}
                        onChange={(e) => setTaskDeadlineDays(e.target.value)}
                        placeholder="Необязательно"
                      />
                    </div>
                    {taskError ? (
                      <p className={modalErrorClass}>{taskError}</p>
                    ) : null}
                    <div className={modalFooterClass}>
                      <button
                        type="button"
                        className={btnGhostClass}
                        disabled={isTaskSaving}
                        onClick={() => setIsTaskFormOpen(false)}
                      >
                        Отмена
                      </button>
                      <button
                        type="submit"
                        className={btnPrimaryClass}
                        disabled={isTaskSaving}
                      >
                        {isTaskSaving ? "Сохранение…" : "Сохранить"}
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

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
        <div className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-3.5">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900">
              Проекты
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Шаблоны задач для запуска в текущую неделю
            </p>
          </div>
          <button type="button" className={btnPrimaryClass} onClick={openCreate}>
            Новый проект
          </button>
        </div>
      </div>

      {listError ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {listError}
        </p>
      ) : null}

      {loading ? (
        <p className="px-2 py-8 text-center text-sm text-slate-500">Загрузка…</p>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
          <Folder className="mx-auto size-8 text-slate-300" strokeWidth={1.5} />
          <p className="mt-3 text-sm text-slate-600">
            Пока нет проектов. Создайте первый шаблонный набор задач.
          </p>
          <button
            type="button"
            className={cx(btnPrimaryClass, "mt-4")}
            onClick={openCreate}
          >
            Новый проект
          </button>
        </div>
      ) : (
        folderGrid
      )}

      {isCreateOpen
        ? createPortal(
            <div
              className={modalOverlayClass}
              role="dialog"
              aria-modal="true"
              onClick={() => !isCreating && setIsCreateOpen(false)}
            >
              <div
                className={modalPanelClass}
                onClick={(e) => e.stopPropagation()}
              >
                <h2 className={modalTitleClass}>Новый проект</h2>
                <form
                  onSubmit={(e) => void handleCreate(e)}
                  className="mt-4 space-y-3"
                >
                  <div>
                    <label className={fieldLabelClass} htmlFor="project-name">
                      Название
                    </label>
                    <input
                      id="project-name"
                      className={fieldInputClass}
                      value={createName}
                      onChange={(e) => setCreateName(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className={fieldLabelClass} htmlFor="project-desc">
                      Описание
                    </label>
                    <textarea
                      id="project-desc"
                      className={fieldInputClass}
                      rows={3}
                      value={createDescription}
                      onChange={(e) => setCreateDescription(e.target.value)}
                    />
                  </div>
                  <div>
                    <div className={fieldLabelClass}>Цвет</div>
                    <div className="flex flex-wrap gap-2">
                      {PROJECT_COLOR_PALETTE.map((color) => (
                        <button
                          key={color}
                          type="button"
                          className={cx(
                            "size-8 rounded-full border-2 transition",
                            createColor === color
                              ? "border-slate-800"
                              : "border-transparent",
                          )}
                          style={{ backgroundColor: color }}
                          aria-label={`Цвет ${color}`}
                          onClick={() => setCreateColor(color)}
                        />
                      ))}
                    </div>
                  </div>
                  {createError ? (
                    <p className={modalErrorClass}>{createError}</p>
                  ) : null}
                  <div className={modalFooterClass}>
                    <button
                      type="button"
                      className={btnGhostClass}
                      disabled={isCreating}
                      onClick={() => setIsCreateOpen(false)}
                    >
                      Отмена
                    </button>
                    <button
                      type="submit"
                      className={btnPrimaryClass}
                      disabled={isCreating}
                    >
                      {isCreating ? "Создание…" : "Создать"}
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
