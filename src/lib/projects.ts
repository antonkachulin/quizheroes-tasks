export const PROJECT_COLOR_PALETTE = [
  "#DBEAFE", // soft blue
  "#D1FAE5", // soft green
  "#FEF3C7", // soft amber
  "#FCE7F3", // soft pink
  "#EDE9FE", // soft violet
  "#FFEDD5", // soft orange
  "#E0F2FE", // soft sky
  "#F3F4F6", // soft gray
] as const;

export type ProjectColor = (typeof PROJECT_COLOR_PALETTE)[number];

const ALLOWED_EFFORTS = [1, 2, 3, 5, 8, 13] as const;

export function isProjectColor(value: unknown): value is ProjectColor {
  return (
    typeof value === "string" &&
    (PROJECT_COLOR_PALETTE as readonly string[]).includes(value.toUpperCase())
  );
}

export function normalizeProjectColor(
  value: unknown,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const upper = value.trim().toUpperCase();
  if ((PROJECT_COLOR_PALETTE as readonly string[]).includes(upper)) {
    return upper;
  }
  return undefined;
}

export function isAllowedProjectEffort(effort: number): boolean {
  return (ALLOWED_EFFORTS as readonly number[]).includes(effort as never);
}

export function parseOptionalPriority(
  value: unknown,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 5) {
    return { ok: false, error: "Приоритет должен быть от 1 до 5" };
  }
  return { ok: true, value: n };
}

export function parseOptionalEffort(
  value: unknown,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || !isAllowedProjectEffort(n)) {
    return { ok: false, error: "Оценка должна быть одной из: 1, 2, 3, 5, 8, 13" };
  }
  return { ok: true, value: n };
}

export function parseOptionalDeadlineOffset(
  value: unknown,
): { ok: true; value: number | null } | { ok: false; error: string } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 3650) {
    return {
      ok: false,
      error: "Дедлайн через N дней: целое число от 0 до 3650",
    };
  }
  return { ok: true, value: n };
}

export function normalizeOptionalText(
  value: unknown,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export const projectListInclude = {
  createdBy: { select: { id: true, login: true } },
  _count: { select: { tasks: true, launches: true } },
  launches: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
    select: { id: true, weekStart: true, createdAt: true },
  },
  tasks: {
    select: { assigneeId: true },
  },
};

export type ProjectListStats = {
  taskCount: number;
  uniqueAssigneeCount: number;
  launchCount: number;
  lastLaunchAt: string | null;
};

export function mapProjectListItem<
  T extends {
    id: string;
    _count: { tasks: number; launches: number };
    launches: Array<{ createdAt: Date | string }>;
    tasks: Array<{ assigneeId: string | null }>;
  },
>(project: T) {
  const assigneeIds = new Set<string>();
  for (const task of project.tasks) {
    if (task.assigneeId) assigneeIds.add(task.assigneeId);
  }

  const lastLaunch = project.launches[0] ?? null;
  const { tasks: _tasks, ...rest } = project;

  const stats: ProjectListStats = {
    taskCount: project._count.tasks,
    uniqueAssigneeCount: assigneeIds.size,
    launchCount: project._count.launches,
    lastLaunchAt: lastLaunch
      ? new Date(lastLaunch.createdAt).toISOString()
      : null,
  };

  return { ...rest, stats };
}

export const projectDetailInclude = {
  createdBy: { select: { id: true, login: true } },
  tasks: {
    orderBy: [{ position: "asc" as const }, { createdAt: "asc" as const }],
    include: {
      assignee: { select: { id: true, login: true, color: true } },
    },
  },
  launches: {
    orderBy: { createdAt: "desc" as const },
    take: 5,
    select: {
      id: true,
      weekStart: true,
      createdAt: true,
      launchedBy: { select: { id: true, login: true } },
    },
  },
  _count: { select: { tasks: true } },
};

export function dueDateFromOffsetDays(
  launchAt: Date,
  offsetDays: number,
): Date {
  const d = new Date(launchAt.getTime());
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d;
}
