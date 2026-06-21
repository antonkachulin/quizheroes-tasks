import type { Prisma } from "@prisma/client";
import { creatorUserId } from "@/lib/task-telegram-notify";

export function canUserAccessTask(
  task: {
    isPrivate: boolean;
    createdById: string | null;
    userId: string;
  },
  userId: string,
): boolean {
  if (!task.isPrivate) return true;
  return creatorUserId(task) === userId;
}

export function taskVisibilityFilter(userId: string): Prisma.TaskWhereInput {
  return {
    OR: [
      { isPrivate: false },
      {
        isPrivate: true,
        OR: [{ createdById: userId }, { createdById: null, userId }],
      },
    ],
  };
}

export function withTaskVisibility(
  userId: string,
  where: Prisma.TaskWhereInput,
): Prisma.TaskWhereInput {
  return { AND: [where, taskVisibilityFilter(userId)] };
}
