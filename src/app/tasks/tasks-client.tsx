"use client";

import type { TaskListItem } from "@/lib/task-list";
import { resolveUserColor } from "@/lib/user-color";
import {
  formatWeekRangeLabel,
  shiftUtcMondayKey,
  utcMondayKeyContaining,
} from "@/lib/week";
import type {
  DragEvent,
  FormEvent,
  KeyboardEvent,
  ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { QUIZHEROES_LOGO_SRC } from "@/components/quizheroes-logo";
import {
  BarChart3,
  BookOpen,
  Calendar,
  Contact,
  Folder,
  LayoutGrid,
  Menu,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Users,
  X,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ClientsPanel from "./clients-panel";
import LibraryPanel from "./library-panel";
import ProjectsPanel from "./projects-panel";

const TASK_STATUSES = ["backlog", "week", "todo", "in_progress", "done"] as const;

const REVIEW_CARRY_STATUSES: readonly string[] = ["week", "todo", "in_progress"];

function compareSortOrder(a: TaskListItem, b: TaskListItem): number {
  const oa = a.sortOrder ?? 0;
  const ob = b.sortOrder ?? 0;
  if (oa !== ob) return oa - ob;
  return (
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

function taskInKanbanColumn(
  task: TaskListItem,
  columnStatus: (typeof TASK_STATUSES)[number],
  weekMondayKey: string,
): boolean {
  if (task.status !== columnStatus) return false;
  if (columnStatus === "backlog") return true;
  return sprintTaskBelongsToWeek(task, weekMondayKey);
}

function reorderTaskIds(
  ids: string[],
  draggedId: string,
  targetId: string,
  position: "before" | "after",
): string[] {
  const fromIdx = ids.indexOf(draggedId);
  let toIdx = ids.indexOf(targetId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return ids;
  const next = [...ids];
  next.splice(fromIdx, 1);
  if (position === "after") toIdx += 1;
  if (fromIdx < toIdx) toIdx -= 1;
  next.splice(toIdx, 0, draggedId);
  return next;
}

function moveTaskIdToEnd(ids: string[], draggedId: string): string[] {
  return [...ids.filter((id) => id !== draggedId), draggedId];
}

function taskCreatorId(task: TaskListItem): string {
  return task.createdById ?? task.userId;
}

function isMyPrivateTask(task: TaskListItem, userId: string): boolean {
  return task.isPrivate === true && taskCreatorId(task) === userId;
}

function privateTaskInScope(
  task: TaskListItem,
  weekMondayKey: string,
): boolean {
  if (task.status === "backlog") return true;
  return sprintTaskBelongsToWeek(task, weekMondayKey);
}

const privateTaskBadgeClass =
  "inline-flex rounded-full border border-violet-200 bg-violet-50 px-1.5 py-0 text-[10px] font-medium text-violet-700";

const taskCardPrivateBadgeClass =
  "inline-flex rounded-full border border-violet-100 bg-violet-50/70 px-1.5 py-px text-[9px] font-medium text-violet-400";

const taskCardClass =
  "relative box-border w-full max-w-full list-none cursor-pointer overflow-hidden rounded-[14px] border border-slate-200/60 bg-white min-w-0 shadow-[0_2px_10px_rgba(15,23,42,0.05)] transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-[2px] hover:border-slate-300/70 hover:shadow-[0_6px_16px_rgba(15,23,42,0.08)]";

const taskCardStripeClass =
  "pointer-events-none absolute bottom-3 left-0 top-3 w-1 rounded-r-full";

const kanbanColumnClass =
  "flex min-w-0 max-w-full flex-col overflow-x-hidden rounded-[20px] bg-[#EBEEF2] p-3.5 transition-colors sm:p-4";

const kanbanColumnDragOverClass =
  "bg-[#E4E8ED] ring-1 ring-inset ring-slate-300/45";

const kanbanColumnTitleClass =
  "mb-3.5 min-w-0 max-w-full break-words text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-500";

const tasksContentShellClass =
  "mx-auto w-full max-w-none md:w-[calc(100vw-110px)]";

const kanbanBoardClass =
  "hidden min-w-0 md:grid md:grid-cols-[repeat(5,minmax(260px,1fr))] md:gap-5";

const modalOverlayMobileClass =
  "max-md:items-stretch max-md:justify-start max-md:bg-white max-md:p-0 max-md:backdrop-blur-none";

const modalPanelMobileClass =
  "max-md:h-full max-md:max-h-none max-md:rounded-none max-md:border-0 max-md:shadow-none";

const taskModalOverlayMobileClass =
  "max-md:items-stretch max-md:justify-start max-md:bg-white max-md:p-0";

const taskModalCardMobileClass =
  "max-md:h-full max-md:max-h-none max-md:w-full max-md:max-w-none max-md:rounded-none max-md:shadow-none max-md:p-5";

const mobileNavItemClass =
  "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-slate-700 transition hover:bg-white";

const mobileNavItemActiveClass =
  "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/60";

const mobileKanbanBoardClass = "flex flex-col gap-1.5 md:hidden";

const mobileKanbanSectionHeaderClass =
  "flex w-full items-center gap-2 rounded-lg px-1 py-1 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600 transition hover:bg-white/50";

const mobileTaskStatusMenuBtnClass =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-lg leading-none text-slate-400 transition hover:bg-slate-100 hover:text-slate-700";

const mobileStatusSheetRootClass =
  "fixed inset-0 z-[95] flex flex-col justify-end bg-slate-900/40 md:hidden";

const mobileStatusSheetPanelClass =
  "flex w-full max-h-[50vh] min-h-[40vh] flex-col rounded-t-[20px] bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-5 shadow-[0_-8px_40px_rgba(15,23,42,0.12)]";

const mobileStatusSheetTitleClass =
  "text-base font-semibold tracking-tight text-slate-900";

const mobileStatusSheetOptionClass =
  "flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 transition hover:bg-slate-50 active:bg-slate-100 disabled:cursor-default disabled:opacity-45";

const mobileStatusSheetCancelClass =
  "mt-auto flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-medium text-slate-500 transition hover:bg-slate-50 active:bg-slate-100";

const mobileBottomBarClass =
  "fixed bottom-3 left-4 right-4 z-[88] flex h-16 items-stretch gap-1 rounded-[24px] border border-slate-200/70 bg-white px-2 shadow-[0_8px_32px_rgba(15,23,42,0.12)] md:hidden";

const mobileBottomBarBtnClass =
  "flex flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-medium text-slate-500 transition hover:text-slate-800";

const mobileBottomBarBtnActiveClass =
  "bg-slate-100 text-slate-900";

function sprintTaskBelongsToWeek(
  task: TaskListItem,
  selectedMondayKey: string,
): boolean {
  if (task.weekStart == null) return false;
  const d =
    typeof task.weekStart === "string"
      ? new Date(task.weekStart)
      : task.weekStart;
  if (Number.isNaN(d.getTime())) return false;
  return utcMondayKeyContaining(d) === selectedMondayKey;
}

const COLUMN_LABELS: Record<(typeof TASK_STATUSES)[number], string> = {
  backlog: "Backlog",
  week: "Неделя",
  todo: "To do",
  in_progress: "В работе",
  done: "Сделано",
};

const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MEDIA_QUERY);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isMobile;
}

const TASK_PRIORITIES = [1, 2, 3, 4, 5] as const;

const TASK_EFFORTS = [1, 2, 3, 5, 8, 13] as const;

const SORT_OPTIONS = [
  { value: "newest", label: "newest" },
  { value: "oldest", label: "oldest" },
  { value: "by_status", label: "by status" },
] as const;

function cx(...parts: (string | false | undefined | null)[]) {
  return parts.filter(Boolean).join(" ");
}

function UserColorSwatch({
  user,
  className,
}: {
  user: { id: string; color?: string | null } | null | undefined;
  className?: string;
}) {
  const color = resolveUserColor(user);
  if (!color) return null;
  return (
    <span
      className={cx(
        "inline-block shrink-0 rounded-full border border-slate-200",
        className ?? "size-3",
      )}
      style={{ backgroundColor: color }}
      aria-hidden
    />
  );
}

const DESCRIPTION_URL_RE = /https?:\/\/[^\s]+/gi;

function splitUrlAndTrailingPunctuation(raw: string): { href: string; tail: string } {
  let href = raw;
  let tail = "";
  while (href.length > 0 && ".,;:!?".includes(href[href.length - 1]!)) {
    tail = href[href.length - 1]! + tail;
    href = href.slice(0, -1);
  }
  return { href, tail };
}

function renderDescriptionWithLinks(text: string): ReactNode {
  const content = text.trim();
  if (!content) {
    return "—";
  }

  const nodes: ReactNode[] = [];
  let last = 0;
  const re = new RegExp(DESCRIPTION_URL_RE.source, DESCRIPTION_URL_RE.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    const start = m.index;
    if (start > last) {
      nodes.push(content.slice(last, start));
    }
    const raw = m[0];
    const { href, tail } = splitUrlAndTrailingPunctuation(raw);
    if (href) {
      nodes.push(
        <a
          key={`url-${start}`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900"
        >
          {href}
        </a>,
      );
    }
    if (tail) {
      nodes.push(tail);
    }
    last = start + raw.length;
  }
  if (last < content.length) {
    nodes.push(content.slice(last));
  }

  return <>{nodes}</>;
}

const CHAT_URL_RE = /https?:\/\/[^\s]+/gi;

function renderChatMessageLinks(text: string, messageId: string): ReactNode {
  const nodes: ReactNode[] = [];
  let last = 0;
  const re = new RegExp(CHAT_URL_RE.source, CHAT_URL_RE.flags);
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const start = m.index;
    if (start > last) {
      nodes.push(text.slice(last, start));
    }
    const raw = m[0];
    const { href, tail } = splitUrlAndTrailingPunctuation(raw);
    if (href) {
      nodes.push(
        <a
          key={`${messageId}-url-${start}`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all text-sky-700 underline decoration-sky-300 underline-offset-2 hover:text-sky-900"
        >
          {href}
        </a>,
      );
    }
    if (tail) {
      nodes.push(tail);
    }
    last = start + raw.length;
  }
  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return <>{nodes}</>;
}

type ChatRow = {
  id: string;
  text: string;
  createdAt: string;
  userId: string;
  user: { login: string };
};

const CHAT_QUICK_EMOJIS = [
  "😀",
  "😄",
  "😂",
  "❤️",
  "👍",
  "👎",
  "🔥",
  "🎉",
  "👀",
  "✅",
  "❌",
  "🙏",
  "🤔",
  "😎",
  "😭",
] as const;

const btnChatPrimarySm =
  "inline-flex shrink-0 items-center justify-center rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-50";

const btnChatGhostSm =
  "inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50";

function TasksChatPanel({
  mobileOpen = false,
  onMobileOpenChange,
}: {
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
}) {
  const isMobile = useIsMobileViewport();
  const [desktopOpen, setDesktopOpen] = useState(false);
  const open = isMobile ? mobileOpen : desktopOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (isMobile) onMobileOpenChange?.(next);
      else setDesktopOpen(next);
    },
    [isMobile, onMobileOpenChange],
  );
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [messages, setMessages] = useState<ChatRow[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/chat/messages");
      if (!res.ok) {
        setError("Не удалось загрузить сообщения");
        return;
      }
      const data = (await res.json()) as { messages: ChatRow[] };
      setMessages(data.messages ?? []);
    } catch {
      setError("Не удалось загрузить сообщения");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadMessages();
  }, [open, loadMessages]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, open, scrollToBottom]);

  function insertEmoji(emoji: string) {
    const el = textareaRef.current;
    if (!el) {
      setDraft((d) => d + emoji);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setDraft((prev) => prev.slice(0, start) + emoji + prev.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  }

  async function handleSend() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => null)) as
          | { error?: string }
          | null;
        setError(payload?.error ?? "Не удалось отправить");
        return;
      }
      setDraft("");
      setEmojiOpen(false);
      await loadMessages();
    } catch {
      setError("Не удалось отправить");
    } finally {
      setSending(false);
    }
  }

  const chatPanel = open ? (
        <div
          className={cx(
            "pointer-events-auto flex flex-col overflow-hidden bg-white shadow-lg shadow-slate-200/80",
            isMobile
              ? "fixed inset-0 z-[92] border-0"
              : "max-h-[min(28rem,calc(100vh-5rem))] w-[min(100vw-2rem,22rem)] rounded-xl border border-slate-200 ring-1 ring-slate-100",
          )}
        >
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-3 py-2">
            <span className="text-sm font-semibold text-slate-900">
              Командный чат
            </span>
            <button
              type="button"
              className={btnChatGhostSm}
              aria-label="Свернуть чат"
              onClick={() => {
                setOpen(false);
                setEmojiOpen(false);
              }}
            >
              {isMobile ? "✕" : "Свернуть"}
            </button>
          </div>

          <div
            ref={listRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3"
          >
            {loading && messages.length === 0 ? (
              <p className="text-center text-xs text-slate-500">Загрузка…</p>
            ) : messages.length === 0 ? (
              <p className="text-center text-xs text-slate-500">
                Пока нет сообщений
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
                >
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px]">
                    <span className="font-semibold text-slate-800">
                      {msg.user.login}
                    </span>
                    <span className="tabular-nums text-slate-400">
                      {new Date(msg.createdAt).toLocaleString("ru-RU", {
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                  <div className="mt-1 whitespace-pre-wrap break-words text-sm leading-snug text-slate-700 [overflow-wrap:anywhere]">
                    {renderChatMessageLinks(msg.text, msg.id)}
                  </div>
                </div>
              ))
            )}
          </div>

          {error ? (
            <p className="border-t border-slate-200 px-3 py-1.5 text-xs text-red-600">
              {error}
            </p>
          ) : null}

          <div className="relative border-t border-slate-200 bg-slate-50/80 p-2">
            <div className="relative mb-2 flex gap-1.5">
              <textarea
                ref={textareaRef}
                rows={2}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Сообщение…"
                className="min-w-0 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8"
              />
              <button
                type="button"
                className={cx(
                  btnChatGhostSm,
                  "size-[2.625rem] shrink-0 items-center justify-center px-0 py-0 text-xl leading-none",
                  emojiOpen && "border-slate-400 bg-slate-100",
                )}
                aria-label="Выбрать эмодзи"
                aria-expanded={emojiOpen}
                onClick={() => setEmojiOpen((o) => !o)}
              >
                😀
              </button>
              {emojiOpen ? (
                <div
                  className="absolute bottom-full right-0 z-20 mb-1 max-h-[min(12rem,40vh)] w-[11.5rem] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-lg ring-1 ring-slate-100"
                  role="listbox"
                  aria-label="Быстрые эмодзи"
                >
                  <div className="grid grid-cols-5 gap-0.5">
                    {CHAT_QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        role="option"
                        className="flex size-8 items-center justify-center rounded-md text-lg leading-none hover:bg-slate-100"
                        onClick={() => insertEmoji(em)}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                className={btnChatPrimarySm}
                disabled={sending || !draft.trim()}
                onClick={() => void handleSend()}
              >
                {sending ? "…" : "Отправить"}
              </button>
            </div>
          </div>
        </div>
  ) : null;

  return (
    <>
      {isMobile && open
        ? createPortal(
            <div className="pointer-events-none fixed inset-0 z-[91]">
              {chatPanel}
            </div>,
            document.body,
          )
        : null}
      {!isMobile ? (
        <div className="pointer-events-none fixed bottom-4 right-4 z-[85] flex flex-col items-end gap-2">
          {chatPanel}
          {!open ? (
            <button
              type="button"
              className="pointer-events-auto rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-md shadow-slate-200/60 ring-1 ring-slate-100 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
              aria-expanded={open}
              aria-label="Открыть чат"
              onClick={() => setOpen(true)}
            >
              Чат
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

const fieldLabelClass =
  "mb-1 block text-xs font-medium text-slate-500";

const fieldInputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8";

const fieldSelectClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8";

const modalOverlayClass =
  "fixed inset-0 flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]";

const taskModalOverlayClass =
  "fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(15,23,42,0.12)] p-4 transition-opacity duration-200 ease-out";

const taskModalCardClass =
  "relative max-h-[min(90vh,calc(100dvh-2rem))] w-[760px] max-w-[92vw] overflow-y-auto rounded-[24px] bg-white p-8 shadow-[0_24px_80px_rgba(15,23,42,0.12)] transition-[transform,opacity] duration-200 ease-out";

const modalPanelClass =
  "max-h-[90vh] w-full overflow-y-auto rounded-[20px] border border-slate-200/80 bg-white p-5 shadow-xl shadow-slate-300/25";

const modalTitleClass =
  "text-lg font-semibold tracking-tight text-slate-900";

const modalSectionTitleClass = "text-xs font-medium text-slate-500";

const modalFooterClass =
  "mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3.5";

const modalErrorClass =
  "rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700";

const btnModalGhostClass =
  "inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-50";

/** Стрелки календаря / мобильных колонок */
const weekNavArrowBtnClass =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-sm leading-none text-slate-500 transition hover:bg-slate-100 hover:text-slate-800";

/** Переключатель недели в шапке */
const weekSwitcherArrowBtnClass =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-full text-base leading-none text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 sm:size-9";

const weekSelectClass =
  "max-w-full cursor-pointer appearance-none rounded-lg border-0 bg-transparent px-2 py-1.5 text-center text-xs font-medium tabular-nums text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/10 sm:text-sm";

const btnPrimaryClass =
  "inline-flex items-center justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-50 sm:px-3.5 sm:py-2 sm:text-sm";

const btnSecondaryClass =
  "inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50";

const btnGhostClass =
  "inline-flex items-center justify-center rounded-md px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-50";

const btnToolbarClass =
  "inline-flex items-center justify-center rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-400 transition hover:bg-slate-50 hover:text-slate-600 disabled:pointer-events-none disabled:opacity-50";

const sidebarNavItemClass =
  "group relative flex size-11 items-center justify-center rounded-2xl text-slate-500 transition hover:bg-white/70 hover:text-slate-700";

const sidebarNavItemActiveClass =
  "bg-white text-slate-900 shadow-sm before:absolute before:bottom-2.5 before:left-1.5 before:top-2.5 before:w-0.5 before:rounded-full before:bg-blue-500 before:content-['']";

function SidebarNavButton({
  label,
  active,
  onClick,
  children,
  ariaExpanded,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
  ariaExpanded?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-expanded={ariaExpanded}
      className={cx(sidebarNavItemClass, active && sidebarNavItemActiveClass)}
      onClick={onClick}
    >
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-[calc(100%+10px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {label}
      </span>
    </button>
  );
}

const btnDangerClass =
  "inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:border-red-300 hover:bg-red-100";

const tabToggleActiveClass =
  "bg-slate-100 text-slate-900";

const tabToggleInactiveClass =
  "text-slate-500 hover:bg-slate-50 hover:text-slate-800";

type TaskModalCommentRow = {
  id: string;
  text: string;
  createdAt: string;
  userId: string;
  user: { login: string };
};

function TaskModalCommentsSection({
  comments,
  loading,
  error,
  draft,
  onDraftChange,
  sending,
  onSubmit,
}: {
  comments: TaskModalCommentRow[];
  loading: boolean;
  error: string | null;
  draft: string;
  onDraftChange: (value: string) => void;
  sending: boolean;
  onSubmit: () => void;
}) {
  return (
    <div className="mt-6 border-t border-slate-100 pt-5">
      <h3 className="text-sm font-semibold text-slate-900">Комментарии</h3>
      {error ? (
        <p className={cx(modalErrorClass, "mt-2 text-xs")}>{error}</p>
      ) : null}
      <div className="mt-2.5 max-h-52 space-y-2.5 overflow-y-auto rounded-xl bg-slate-50 px-3 py-2.5">
        {loading && comments.length === 0 ? (
          <p className="text-center text-xs text-slate-500">Загрузка…</p>
        ) : comments.length === 0 ? (
          <p className="text-center text-xs text-slate-500">
            Пока нет комментариев
          </p>
        ) : (
          comments.map((c) => (
            <div
              key={c.id}
              className="border-b border-slate-200/80 pb-2.5 last:border-0 last:pb-0"
            >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[11px]">
                <span className="font-semibold text-slate-800">
                  {c.user.login}
                </span>
                <span className="tabular-nums text-slate-400">
                  {new Date(c.createdAt).toLocaleString("ru-RU", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
              <div className="mt-1 whitespace-pre-wrap break-words text-sm leading-snug text-slate-700 [overflow-wrap:anywhere]">
                {renderChatMessageLinks(c.text, c.id)}
              </div>
            </div>
          ))
        )}
      </div>
      <div className="mt-3">
        <label htmlFor="task-modal-comment" className={fieldLabelClass}>
          Новый комментарий
        </label>
        <textarea
          id="task-modal-comment"
          rows={3}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder="Текст комментария…"
          className={cx(fieldInputClass, "mt-1 min-h-[68px] resize-y")}
        />
        <div className="mt-2 flex justify-end">
          <button
            type="button"
            className={btnPrimaryClass}
            disabled={sending || !draft.trim()}
            onClick={() => onSubmit()}
          >
            {sending ? "…" : "Отправить"}
          </button>
        </div>
      </div>
    </div>
  );
}

function priorityBadgeClass(_priority: number): string {
  return "inline-flex rounded-full border border-slate-200/80 bg-slate-50/90 px-2 py-0.5 text-[9px] font-medium tabular-nums text-slate-500";
}

function effortBadgeClass(): string {
  return "inline-flex rounded-full border border-slate-200/80 bg-slate-50/90 px-2 py-0.5 text-[9px] font-medium tabular-nums text-slate-500";
}

function priorityPreviewTextClass(priority: unknown): string {
  if (typeof priority !== "number") return "text-slate-500";
  if (priority === 5) return "font-semibold text-red-600";
  if (priority === 4 || priority === 3) return "font-semibold text-amber-700";
  return "text-slate-600";
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Старые dueDate сохранялись как «дата без времени» через new Date("YYYY-MM-DD"),
 * то есть UTC-полночь. Эвристика: если UTC-время ровно 00:00:00.000 — это legacy
 * запись без времени, отображаем её как только дату; в остальных случаях
 * показываем и дату, и время.
 */
function isLegacyDateOnlyDueDate(d: Date): boolean {
  return (
    d.getUTCHours() === 0 &&
    d.getUTCMinutes() === 0 &&
    d.getUTCSeconds() === 0 &&
    d.getUTCMilliseconds() === 0
  );
}

function isTaskDueDatePast(
  dueDate: string | Date | null | undefined,
): boolean {
  if (dueDate == null) return false;
  const due = typeof dueDate === "string" ? new Date(dueDate) : dueDate;
  if (Number.isNaN(due.getTime())) return false;
  if (isLegacyDateOnlyDueDate(due)) {
    const today = startOfLocalDay(new Date());
    const dueDay = startOfLocalDay(due);
    return today > dueDay;
  }
  return Date.now() > due.getTime();
}

function isTaskOverdue(task: {
  dueDate: string | Date | null | undefined;
  status: string;
}): boolean {
  if (task.status === "done") return false;
  return isTaskDueDatePast(task.dueDate);
}

function formatRecurrenceNextDate(
  value: string | Date | null | undefined,
): string {
  if (value == null) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function formatTaskDueDate(
  dueDate: string | Date | null | undefined,
): string | null {
  if (dueDate == null) return null;
  const d = typeof dueDate === "string" ? new Date(dueDate) : dueDate;
  if (Number.isNaN(d.getTime())) return null;
  if (isLegacyDateOnlyDueDate(d)) {
    return d.toLocaleDateString("ru-RU");
  }
  return d.toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function toDueDateTimeLocalValue(
  dueDate: string | Date | null | undefined,
): string {
  if (dueDate == null) return "";
  const d = typeof dueDate === "string" ? new Date(dueDate) : dueDate;
  if (Number.isNaN(d.getTime())) return "";
  if (isLegacyDateOnlyDueDate(d)) {
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}T00:00`;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const h = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day}T${h}:${min}`;
}

function toDateTimeLocalValue(
  eventAt: string | Date | null | undefined,
): string {
  if (eventAt == null) return "";
  const d = typeof eventAt === "string" ? new Date(eventAt) : eventAt;
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const h = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day}T${h}:${min}`;
}

function formatTaskEventAt(
  eventAt: string | Date | null | undefined,
): string | null {
  if (eventAt == null) return null;
  const d = typeof eventAt === "string" ? new Date(eventAt) : eventAt;
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString("ru-RU", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function formatCalendarEventTime(
  eventAt: string | Date | null | undefined,
): string {
  if (eventAt == null) return "—";
  const d = typeof eventAt === "string" ? new Date(eventAt) : eventAt;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

const CALENDAR_WEEKDAY_LABELS = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"] as const;

function localDayKeyFromDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function taskEventLocalDayKey(task: TaskListItem): string | null {
  if (task.eventAt == null) return null;
  const d =
    typeof task.eventAt === "string" ? new Date(task.eventAt) : task.eventAt;
  if (Number.isNaN(d.getTime())) return null;
  return localDayKeyFromDate(d);
}

function buildCalendarMonthGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const cells: Date[] = [];
  for (let i = 0; i < 42; i++) {
    cells.push(new Date(year, month, 1 - lead + i));
  }
  return cells;
}

type UserOption = {
  id: string;
  login: string;
  role: string;
  color?: string | null;
};

type TasksClientProps = {
  initialTasks: TaskListItem[];
  weekMondayKey: string;
  currentUserId: string;
  telegramConnected: boolean;
  isAdmin?: boolean;
};

export default function TasksClient({
  initialTasks,
  weekMondayKey,
  currentUserId,
  telegramConnected,
  isAdmin = false,
}: TasksClientProps) {
  const router = useRouter();
  const [tasks, setTasks] = useState<TaskListItem[]>(initialTasks);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [createPriority, setCreatePriority] = useState<number>(3);
  const [createEffort, setCreateEffort] = useState<number>(3);
  const [createStatus, setCreateStatus] =
    useState<(typeof TASK_STATUSES)[number]>("todo");
  const [createDueDate, setCreateDueDate] = useState("");
  const [createEventAt, setCreateEventAt] = useState("");
  const [createAssigneeId, setCreateAssigneeId] = useState("");
  const [createRecurrenceDays, setCreateRecurrenceDays] = useState("");
  const [createIsPrivate, setCreateIsPrivate] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isModalEditing, setIsModalEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<string>("todo");
  const [editPriority, setEditPriority] = useState<number>(3);
  const [editEffort, setEditEffort] = useState<number>(3);
  const [editAssigneeId, setEditAssigneeId] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editEventAt, setEditEventAt] = useState("");
  const [editRecurrenceDays, setEditRecurrenceDays] = useState("");
  const [editIsPrivate, setEditIsPrivate] = useState(false);
  const [sortBy, setSortBy] =
    useState<(typeof SORT_OPTIONS)[number]["value"]>("newest");
  const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);
  const [dragInsert, setDragInsert] = useState<{
    taskId: string;
    position: "before" | "after";
  } | null>(null);
  const isMobileViewport = useIsMobileViewport();
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isTaskModalEntered, setIsTaskModalEntered] = useState(false);
  const taskModalCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const skipCardClickOpenRef = useRef(false);
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [carrySelection, setCarrySelection] = useState<Record<string, boolean>>(
    {},
  );
  const [isCarryingSubmitting, setIsCarryingSubmitting] = useState(false);
  const [tasksViewTab, setTasksViewTab] = useState<
    "board" | "calendar" | "clients" | "projects" | "library"
  >("board");
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const n = new Date();
    return { year: n.getFullYear(), month: n.getMonth() };
  });
  const [showClientBirthdays, setShowClientBirthdays] = useState(false);
  const [clientBirthdayEvents, setClientBirthdayEvents] = useState<
    Array<{
      id: string;
      clientId: string;
      label: string;
      date: string;
      birthDay: number;
    }>
  >([]);
  const [assigneeScope, setAssigneeScope] = useState<"all" | "mine">("all");
  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState(false);
  const [telegramModalCode, setTelegramModalCode] = useState("");
  const [isTelegramLinkSubmitting, setIsTelegramLinkSubmitting] =
    useState(false);
  const [isTelegramTestSubmitting, setIsTelegramTestSubmitting] =
    useState(false);
  const [isUsersModalOpen, setIsUsersModalOpen] = useState(false);
  const [newUserLogin, setNewUserLogin] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserRole, setNewUserRole] = useState<"admin" | "user">("user");
  const [usersModalError, setUsersModalError] = useState<string | null>(null);
  const [isUsersSubmitting, setIsUsersSubmitting] = useState(false);
  const [myColorDraft, setMyColorDraft] = useState("#BFDBFE");
  const [isColorSaving, setIsColorSaving] = useState(false);
  const [isRecurrencesModalOpen, setIsRecurrencesModalOpen] = useState(false);
  const [isStatsExpanded, setIsStatsExpanded] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [mobileStatusMenuTaskId, setMobileStatusMenuTaskId] = useState<
    string | null
  >(null);
  const [mobileSectionExpanded, setMobileSectionExpanded] = useState<
    Partial<Record<(typeof TASK_STATUSES)[number], boolean>>
  >({});
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const [recurrenceTasks, setRecurrenceTasks] = useState<TaskListItem[]>([]);
  const [recurrencesLoading, setRecurrencesLoading] = useState(false);
  const [recurrencesModalError, setRecurrencesModalError] = useState<
    string | null
  >(null);
  const [stoppingRecurrenceId, setStoppingRecurrenceId] = useState<
    string | null
  >(null);
  const [savingRecurrenceId, setSavingRecurrenceId] = useState<string | null>(
    null,
  );
  const [recurrenceIntervalDrafts, setRecurrenceIntervalDrafts] = useState<
    Record<string, string>
  >({});
  const [modalTaskComments, setModalTaskComments] = useState<
    TaskModalCommentRow[]
  >([]);
  const [modalCommentsLoading, setModalCommentsLoading] = useState(false);
  const [modalCommentDraft, setModalCommentDraft] = useState("");
  const [modalCommentSending, setModalCommentSending] = useState(false);
  const [modalCommentError, setModalCommentError] = useState<string | null>(
    null,
  );

  const selectedTask = selectedTaskId
    ? tasks.find((t) => t.id === selectedTaskId) ?? null
    : null;

  const todayMondayKey = useMemo(
    () => utcMondayKeyContaining(new Date()),
    [],
  );

  const weekSelectOptions = useMemo(() => {
    const keys = new Set<string>();
    for (let i = -8; i <= 8; i++) {
      keys.add(shiftUtcMondayKey(todayMondayKey, i));
    }
    keys.add(weekMondayKey);
    return [...keys].sort().map((key) => ({
      key,
      label: formatWeekRangeLabel(key),
    }));
  }, [todayMondayKey, weekMondayKey]);

  useEffect(() => {
    setTasks(initialTasks);
  }, [initialTasks]);

  useEffect(() => {
    if (taskModalCloseTimerRef.current) {
      clearTimeout(taskModalCloseTimerRef.current);
      taskModalCloseTimerRef.current = null;
    }
    setSelectedTaskId(null);
    setIsTaskModalEntered(false);
    setIsModalEditing(false);
    setIsReviewMode(false);
    setCarrySelection({});
  }, [weekMondayKey]);

  useEffect(
    () => () => {
      if (taskModalCloseTimerRef.current) {
        clearTimeout(taskModalCloseTimerRef.current);
      }
    },
    [],
  );

  const loadUsers = useCallback(async () => {
    const response = await fetch("/api/users");
    if (!response.ok) return;
    const data = (await response.json()) as { users: UserOption[] };
    const list = data.users ?? [];
    setUsers(list);
    const me = list.find((u) => u.id === currentUserId);
    if (me) {
      setMyColorDraft(resolveUserColor(me) ?? "#BFDBFE");
    }
    return list;
  }, [currentUserId]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const loadModalTaskComments = useCallback(async (taskId: string) => {
    setModalCommentsLoading(true);
    setModalCommentError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}/comments`);
      if (!res.ok) {
        setModalTaskComments([]);
        setModalCommentError("Не удалось загрузить комментарии");
        return;
      }
      const data = (await res.json()) as { comments: TaskModalCommentRow[] };
      setModalTaskComments(data.comments ?? []);
    } catch {
      setModalTaskComments([]);
      setModalCommentError("Не удалось загрузить комментарии");
    } finally {
      setModalCommentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedTaskId) {
      setModalTaskComments([]);
      setModalCommentDraft("");
      setModalCommentError(null);
      setModalCommentsLoading(false);
      return;
    }
    setModalCommentDraft("");
    setModalCommentError(null);
    void loadModalTaskComments(selectedTaskId);
  }, [selectedTaskId, loadModalTaskComments]);

  useEffect(() => {
    setIsModalEditing(false);
  }, [selectedTaskId]);

  useEffect(() => {
    if (!selectedTask) {
      setIsTaskModalEntered(false);
      return;
    }
    if (taskModalCloseTimerRef.current) {
      clearTimeout(taskModalCloseTimerRef.current);
      taskModalCloseTimerRef.current = null;
    }
    setIsTaskModalEntered(false);
    const frame = requestAnimationFrame(() => setIsTaskModalEntered(true));
    return () => cancelAnimationFrame(frame);
  }, [selectedTask?.id]);

  const loadEditFormFromTask = useCallback((task: TaskListItem) => {
    setEditTitle(task.title);
    setEditDescription(task.description ?? "");
    setEditStatus(task.status);
    setEditPriority(
      typeof task.priority === "number" && task.priority >= 1 && task.priority <= 5
        ? task.priority
        : 3,
    );
    setEditEffort(
      typeof task.effort === "number" &&
        (TASK_EFFORTS as readonly number[]).includes(task.effort)
        ? task.effort
        : 3,
    );
    setEditAssigneeId(task.assigneeId ?? "");
    setEditDueDate(toDueDateTimeLocalValue(task.dueDate));
    setEditEventAt(toDateTimeLocalValue(task.eventAt));
    const interval = task.recurrenceIntervalDays;
    setEditRecurrenceDays(
      task.recurrenceActive &&
        typeof interval === "number" &&
        interval > 0
        ? String(interval)
        : "",
    );
    setEditIsPrivate(task.isPrivate === true);
  }, []);

  const closeTaskModal = useCallback(() => {
    if (isModalEditing) {
      const t = tasks.find((x) => x.id === selectedTaskId);
      if (t) loadEditFormFromTask(t);
      setIsModalEditing(false);
      return;
    }
    setIsTaskModalEntered(false);
    if (taskModalCloseTimerRef.current) {
      clearTimeout(taskModalCloseTimerRef.current);
    }
    taskModalCloseTimerRef.current = setTimeout(() => {
      setSelectedTaskId(null);
      taskModalCloseTimerRef.current = null;
    }, 200);
  }, [isModalEditing, selectedTaskId, tasks, loadEditFormFromTask]);

  useEffect(() => {
    if (selectedTaskId == null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      closeTaskModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selectedTaskId, closeTaskModal]);

  const resetCreateForm = useCallback(() => {
    setTitle("");
    setDescription("");
    setCreateStatus("todo");
    setCreatePriority(3);
    setCreateEffort(3);
    setCreateDueDate("");
    setCreateEventAt("");
    setCreateAssigneeId("");
    setCreateRecurrenceDays("");
    setCreateIsPrivate(false);
  }, []);

  const closeCreateModal = useCallback(() => {
    setIsCreateModalOpen(false);
    resetCreateForm();
  }, [resetCreateForm]);

  useEffect(() => {
    if (!isCreateModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") closeCreateModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isCreateModalOpen, closeCreateModal]);

  function openCreateModal() {
    if (taskModalCloseTimerRef.current) {
      clearTimeout(taskModalCloseTimerRef.current);
      taskModalCloseTimerRef.current = null;
    }
    setIsTaskModalEntered(false);
    setSelectedTaskId(null);
    resetCreateForm();
    setIsCreateModalOpen(true);
  }

  function handleCreateDescriptionKeyDown(
    e: KeyboardEvent<HTMLTextAreaElement>,
  ) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      e.currentTarget.form?.requestSubmit();
    }
  }

  const searchFilteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter((task) => {
      const assigneeHaystack =
        task.assignee?.login?.toLowerCase() ?? "";
      return (
        task.title.toLowerCase().includes(q) ||
        (task.description ?? "").toLowerCase().includes(q) ||
        assigneeHaystack.includes(q)
      );
    });
  }, [tasks, searchQuery]);

  const assigneeScopeTasks = useMemo(() => {
    if (assigneeScope !== "mine") return searchFilteredTasks;
    if (!currentUserId) return [];
    return searchFilteredTasks.filter(
      (task) =>
        task.assigneeId != null &&
        task.assigneeId !== "" &&
        task.assigneeId === currentUserId,
    );
  }, [searchFilteredTasks, assigneeScope, currentUserId]);

  const sortedFilteredTasks = useMemo(() => {
    const list = [...assigneeScopeTasks];
    const t = (d: string | Date) => new Date(d).getTime();

    list.sort((a, b) => {
      const byOrder = compareSortOrder(a, b);
      if (byOrder !== 0) return byOrder;
      if (sortBy === "newest") return t(b.createdAt) - t(a.createdAt);
      if (sortBy === "oldest") return t(a.createdAt) - t(b.createdAt);
      const ia = TASK_STATUSES.indexOf(
        a.status as (typeof TASK_STATUSES)[number],
      );
      const ib = TASK_STATUSES.indexOf(
        b.status as (typeof TASK_STATUSES)[number],
      );
      const sa = ia === -1 ? TASK_STATUSES.length : ia;
      const sb = ib === -1 ? TASK_STATUSES.length : ib;
      if (sa !== sb) return sa - sb;
      return t(b.createdAt) - t(a.createdAt);
    });
    return list;
  }, [assigneeScopeTasks, sortBy]);

  const mobileSectionResetKey = `${weekMondayKey}|${searchQuery}|${assigneeScope}|${sortBy}`;

  useEffect(() => {
    setMobileSectionExpanded(
      Object.fromEntries(
        TASK_STATUSES.map((status) => {
          const count = sortedFilteredTasks.filter((task) =>
            taskInKanbanColumn(task, status, weekMondayKey),
          ).length;
          return [status, count > 0];
        }),
      ) as Record<(typeof TASK_STATUSES)[number], boolean>,
    );
  }, [mobileSectionResetKey, sortedFilteredTasks, weekMondayKey]);

  const calendarMonthGrid = useMemo(
    () => buildCalendarMonthGrid(calendarMonth.year, calendarMonth.month),
    [calendarMonth.year, calendarMonth.month],
  );

  const calendarTasksByDayKey = useMemo(() => {
    const map = new Map<string, TaskListItem[]>();
    for (const task of assigneeScopeTasks) {
      const key = taskEventLocalDayKey(task);
      if (!key) continue;
      const cur = map.get(key);
      if (cur) cur.push(task);
      else map.set(key, [task]);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          new Date(a.eventAt as string | Date).getTime() -
          new Date(b.eventAt as string | Date).getTime(),
      );
    }
    return map;
  }, [assigneeScopeTasks]);

  const calendarMonthTitle = useMemo(
    () =>
      new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString(
        "ru-RU",
        { month: "long", year: "numeric" },
      ),
    [calendarMonth.year, calendarMonth.month],
  );

  useEffect(() => {
    if (tasksViewTab === "calendar") {
      setShowClientBirthdays(false);
    }
  }, [tasksViewTab]);

  useEffect(() => {
    if (tasksViewTab !== "calendar" || !showClientBirthdays) {
      setClientBirthdayEvents([]);
      return;
    }

    let cancelled = false;
    const month = calendarMonth.month + 1;
    const year = calendarMonth.year;

    void (async () => {
      try {
        const response = await fetch(
          `/api/clients/birthdays?year=${encodeURIComponent(String(year))}&month=${encodeURIComponent(String(month))}`,
        );
        if (!response.ok) {
          if (!cancelled) setClientBirthdayEvents([]);
          return;
        }
        const data = (await response.json()) as {
          events?: Array<{
            id: string;
            clientId: string;
            label: string;
            date: string;
            birthDay: number;
          }>;
        };
        if (!cancelled) setClientBirthdayEvents(data.events ?? []);
      } catch {
        if (!cancelled) setClientBirthdayEvents([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    tasksViewTab,
    showClientBirthdays,
    calendarMonth.year,
    calendarMonth.month,
  ]);

  const calendarBirthdaysByDayKey = useMemo(() => {
    const map = new Map<string, typeof clientBirthdayEvents>();
    if (!showClientBirthdays) return map;
    for (const event of clientBirthdayEvents) {
      const key = event.date;
      const cur = map.get(key);
      if (cur) cur.push(event);
      else map.set(key, [event]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.birthDay - b.birthDay || a.label.localeCompare(b.label, "ru"));
    }
    return map;
  }, [clientBirthdayEvents, showClientBirthdays]);

  const taskStats = useMemo(() => {
    const teamTasks = tasks.filter((t) => !t.isPrivate);
    return {
      total: teamTasks.length,
      done: teamTasks.filter((t) => t.status === "done").length,
      inProgress: teamTasks.filter((t) => t.status === "in_progress").length,
      todo: teamTasks.filter((t) => t.status === "todo").length,
    };
  }, [tasks]);

  const privateTaskStats = useMemo(() => {
    const mine = tasks.filter(
      (t) =>
        isMyPrivateTask(t, currentUserId) &&
        privateTaskInScope(t, weekMondayKey),
    );
    const done = mine.filter(
      (t) =>
        t.status === "done" && sprintTaskBelongsToWeek(t, weekMondayKey),
    );
    const effortSum = done.reduce(
      (sum, t) =>
        sum +
        (typeof t.effort === "number" && Number.isFinite(t.effort)
          ? t.effort
          : 0),
      0,
    );
    return { total: mine.length, done: done.length, effortSum };
  }, [tasks, currentUserId, weekMondayKey]);

  const doneWorkloadByAssignee = useMemo(() => {
    const done = tasks.filter(
      (t) =>
        !t.isPrivate &&
        t.status === "done" &&
        sprintTaskBelongsToWeek(t, weekMondayKey),
    );
    const map = new Map<
      string,
      { label: string; count: number; effortSum: number }
    >();

    for (const t of done) {
      const noAssignee = t.assigneeId == null || t.assigneeId === "";
      const key = noAssignee ? "__none__" : String(t.assigneeId);
      const label = noAssignee
        ? "Без исполнителя"
        : (t.assignee?.login ?? t.assigneeId ?? "?");
      const effort =
        typeof t.effort === "number" && Number.isFinite(t.effort)
          ? t.effort
          : 0;
      const cur = map.get(key);
      if (cur) {
        cur.count += 1;
        cur.effortSum += effort;
      } else {
        map.set(key, { label, count: 1, effortSum: effort });
      }
    }

    const rows = [...map.entries()].map(([key, v]) => ({
      key,
      label: v.label,
      count: v.count,
      effortSum: v.effortSum,
    }));

    rows.sort((a, b) => {
      if (a.key === "__none__") return 1;
      if (b.key === "__none__") return -1;
      return a.label.localeCompare(b.label, "ru");
    });

    return rows;
  }, [tasks, weekMondayKey]);

  const incompleteTasksForReview = useMemo(
    () =>
      tasks.filter(
        (t) =>
          REVIEW_CARRY_STATUSES.includes(t.status) &&
          sprintTaskBelongsToWeek(t, weekMondayKey),
      ),
    [tasks, weekMondayKey],
  );

  function startReview() {
    const next: Record<string, boolean> = {};
    for (const t of incompleteTasksForReview) {
      next[t.id] = true;
    }
    setCarrySelection(next);
    setIsReviewMode(true);
  }

  function toggleReviewCarry(taskId: string) {
    setCarrySelection((prev) => ({
      ...prev,
      [taskId]: !prev[taskId],
    }));
  }

  async function handleCarrySelectedTasks() {
    const ids = incompleteTasksForReview
      .filter((t) => carrySelection[t.id] === true)
      .map((t) => t.id);
    if (ids.length === 0) {
      setError("Отметьте хотя бы одну задачу для переноса");
      return;
    }
    const nextWeekKey = shiftUtcMondayKey(weekMondayKey, 1);
    setError(null);
    setIsCarryingSubmitting(true);
    try {
      for (const taskId of ids) {
        const response = await fetch(`/api/tasks/${taskId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ weekStart: nextWeekKey }),
        });
        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(payload?.error ?? "Не удалось перенести задачи");
          return;
        }
      }
      setIsReviewMode(false);
      setCarrySelection({});
      router.push(`/tasks?week=${encodeURIComponent(nextWeekKey)}`);
      router.refresh();
    } finally {
      setIsCarryingSubmitting(false);
    }
  }

  async function reloadTasks() {
    const response = await fetch(
      `/api/tasks?week=${encodeURIComponent(weekMondayKey)}`,
    );
    if (!response.ok) {
      setError("Failed to reload tasks");
      return;
    }

    const data = (await response.json()) as { tasks: TaskListItem[] };
    setTasks(data.tasks);
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    const recurrencePayload =
      createStatus !== "backlog" && createRecurrenceDays.trim()
        ? (() => {
            const n = parseInt(createRecurrenceDays.trim(), 10);
            if (!Number.isFinite(n) || n <= 0) return {};
            return { recurrenceIntervalDays: n };
          })()
        : {};

    const response = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim(),
        description: description.trim(),
        status: createStatus,
        priority: createPriority,
        effort: createEffort,
        ...(createStatus === "backlog"
          ? {}
          : { weekStart: weekMondayKey }),
        ...(createDueDate ? { dueDate: createDueDate } : {}),
        ...(createEventAt.trim() ? { eventAt: createEventAt } : {}),
        ...(createAssigneeId ? { assigneeId: createAssigneeId } : {}),
        ...(createIsPrivate ? { isPrivate: true } : {}),
        ...recurrencePayload,
      }),
    });

    setIsSubmitting(false);

    if (!response.ok) {
      const raw = await response.text();
      let message = "Failed to create task";
      try {
        const payload = JSON.parse(raw) as { error?: unknown };
        if (typeof payload.error === "string" && payload.error.length > 0) {
          message = payload.error;
        }
      } catch {
        if (raw.trim().length > 0) {
          message = raw.trim();
        }
      }
      setError(message);
      return;
    }

    const data = (await response.json()) as { task: TaskListItem };
    setTasks((prev) => [...prev, data.task]);
    closeCreateModal();
  }

  const loadRecurrenceTasks = useCallback(async () => {
    setRecurrencesLoading(true);
    setRecurrencesModalError(null);
    try {
      const response = await fetch("/api/tasks/recurring");
      if (!response.ok) {
        setRecurrencesModalError("Не удалось загрузить повторы");
        return;
      }
      const data = (await response.json()) as { tasks: TaskListItem[] };
      const tasks = data.tasks ?? [];
      setRecurrenceTasks(tasks);
      setRecurrenceIntervalDrafts(
        Object.fromEntries(
          tasks.map((t) => [
            t.id,
            typeof t.recurrenceIntervalDays === "number" &&
            t.recurrenceIntervalDays > 0
              ? String(t.recurrenceIntervalDays)
              : "",
          ]),
        ),
      );
    } catch {
      setRecurrencesModalError("Не удалось загрузить повторы");
    } finally {
      setRecurrencesLoading(false);
    }
  }, []);

  function openRecurrencesModal() {
    setRecurrencesModalError(null);
    setIsRecurrencesModalOpen(true);
    void loadRecurrenceTasks();
  }

  function closeRecurrencesModal() {
    setIsRecurrencesModalOpen(false);
    setRecurrencesModalError(null);
    setRecurrenceIntervalDrafts({});
  }

  async function handleSaveRecurrenceInterval(taskId: string) {
    const raw = recurrenceIntervalDrafts[taskId]?.trim() ?? "";
    const n = raw === "" ? NaN : parseInt(raw, 10);
    const stop = !Number.isFinite(n) || n <= 0;

    setRecurrencesModalError(null);
    setSavingRecurrenceId(taskId);
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recurrenceIntervalDays: stop ? null : n,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        setRecurrencesModalError(
          payload?.error ?? "Не удалось сохранить частоту повтора",
        );
        return;
      }
      if (stop) {
        setRecurrenceTasks((prev) => prev.filter((t) => t.id !== taskId));
        setRecurrenceIntervalDrafts((prev) => {
          const next = { ...prev };
          delete next[taskId];
          return next;
        });
      } else {
        await loadRecurrenceTasks();
      }
      await reloadTasks();
    } catch {
      setRecurrencesModalError("Не удалось сохранить частоту повтора");
    } finally {
      setSavingRecurrenceId(null);
    }
  }

  async function handleStopRecurrence(taskId?: string) {
    const id = taskId ?? selectedTaskId;
    if (!id) return;
    setRecurrencesModalError(null);
    setStoppingRecurrenceId(id);
    try {
      const response = await fetch(`/api/tasks/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recurrenceStop: true }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        const message = payload?.error ?? "Не удалось остановить повторение";
        if (isRecurrencesModalOpen) {
          setRecurrencesModalError(message);
        } else {
          setError(message);
        }
        return;
      }
      setRecurrenceTasks((prev) => prev.filter((t) => t.id !== id));
      await reloadTasks();
    } catch {
      const message = "Не удалось остановить повторение";
      if (isRecurrencesModalOpen) {
        setRecurrencesModalError(message);
      } else {
        setError(message);
      }
    } finally {
      setStoppingRecurrenceId(null);
    }
  }

  async function handleTelegramBind() {
    setError(null);
    setIsTelegramLinkSubmitting(true);
    try {
      const response = await fetch("/api/user/telegram-link", {
        method: "POST",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        setError(payload?.error ?? "Не удалось получить код");
        return;
      }
      const data = (await response.json()) as { code: string };
      setTelegramModalCode(data.code);
      setIsTelegramModalOpen(true);
    } catch {
      setError("Не удалось получить код");
    } finally {
      setIsTelegramLinkSubmitting(false);
    }
  }

  function closeTelegramModal() {
    setIsTelegramModalOpen(false);
    setTelegramModalCode("");
    router.refresh();
  }

  async function handleTelegramTest() {
    setError(null);
    setIsTelegramTestSubmitting(true);
    try {
      const response = await fetch("/api/user/telegram-test", {
        method: "POST",
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        setError(payload?.error ?? "Не удалось отправить тест");
        return;
      }
    } catch {
      setError("Не удалось отправить тест");
    } finally {
      setIsTelegramTestSubmitting(false);
    }
  }

  function openUsersModal() {
    setUsersModalError(null);
    setIsUsersModalOpen(true);
    void loadUsers();
  }

  function closeUsersModal() {
    setIsUsersModalOpen(false);
    setUsersModalError(null);
  }

  function applyUserColorToTasks(userId: string, color: string | null) {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.assigneeId !== userId || !t.assignee) return t;
        return { ...t, assignee: { ...t.assignee, color } };
      }),
    );
  }

  async function handleSaveMyColor() {
    setUsersModalError(null);
    setIsColorSaving(true);
    try {
      const response = await fetch("/api/users/me/color", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ color: myColorDraft }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string; user?: UserOption }
        | null;
      if (!response.ok || !payload?.user) {
        setUsersModalError(payload?.error ?? "Не удалось сохранить цвет");
        return;
      }
      const updated = payload.user;
      setUsers((prev) =>
        prev.map((u) => (u.id === updated.id ? { ...u, ...updated } : u)),
      );
      applyUserColorToTasks(updated.id, updated.color ?? null);
    } catch {
      setUsersModalError("Не удалось сохранить цвет");
    } finally {
      setIsColorSaving(false);
    }
  }

  async function handleCreateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAdmin) return;
    const login = newUserLogin.trim();
    if (!login || !newUserPassword) {
      setUsersModalError("Укажите логин и пароль");
      return;
    }
    setUsersModalError(null);
    setIsUsersSubmitting(true);
    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          login,
          password: newUserPassword,
          role: newUserRole,
        }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) {
        setUsersModalError(
          payload?.error ?? "Не удалось создать пользователя",
        );
        return;
      }
      setNewUserLogin("");
      setNewUserPassword("");
      setNewUserRole("user");
      await loadUsers();
    } catch {
      setUsersModalError("Не удалось создать пользователя");
    } finally {
      setIsUsersSubmitting(false);
    }
  }

  useEffect(() => {
    if (!isUsersModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setIsUsersModalOpen(false);
      setUsersModalError(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isUsersModalOpen]);

  useEffect(() => {
    if (!isRecurrencesModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      closeRecurrencesModal();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isRecurrencesModalOpen]);

  useEffect(() => {
    if (!isToolsMenuOpen) return;
    const onDocClick = (event: MouseEvent) => {
      if (
        toolsMenuRef.current &&
        !toolsMenuRef.current.contains(event.target as Node)
      ) {
        setIsToolsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [isToolsMenuOpen]);

  useEffect(() => {
    if (!isMobileViewport) {
      setIsMobileNavOpen(false);
      setIsMobileFiltersOpen(false);
      setMobileStatusMenuTaskId(null);
      setIsChatOpen(false);
    }
  }, [isMobileViewport]);

  useEffect(() => {
    if (!mobileStatusMenuTaskId || !isMobileViewport) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMobileStatusMenuTaskId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileStatusMenuTaskId, isMobileViewport]);

  function closeMobileStatusSheet() {
    setMobileStatusMenuTaskId(null);
  }

  useEffect(() => {
    if (!isMobileNavOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setIsMobileNavOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isMobileNavOpen]);

  function closeMobileNav() {
    setIsMobileNavOpen(false);
  }

  useEffect(() => {
    if (!isTelegramModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setIsTelegramModalOpen(false);
      setTelegramModalCode("");
      router.refresh();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isTelegramModalOpen, router]);

  async function handleStatusChange(taskId: string, newStatus: string) {
    setError(null);
    const task = tasks.find((t) => t.id === taskId);
    const body: Record<string, unknown> = { status: newStatus };
    if (task?.status === "backlog" && newStatus !== "backlog") {
      body.weekStart = weekMondayKey;
    }

    const response = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      setError(payload?.error ?? "Failed to update status");
      return;
    }

    await reloadTasks();
  }

  function beginModalEdit() {
    const task = tasks.find((t) => t.id === selectedTaskId);
    if (!task) return;
    loadEditFormFromTask(task);
    setIsModalEditing(true);
  }

  function cancelModalEdit() {
    const task = tasks.find((t) => t.id === selectedTaskId);
    if (!task) return;
    loadEditFormFromTask(task);
    setIsModalEditing(false);
  }

  async function handleSaveEdit() {
    if (!selectedTaskId) return;
    setError(null);

    const prevTask = tasks.find((t) => t.id === selectedTaskId);
    const body: Record<string, unknown> = {
      title: editTitle.trim(),
      description: editDescription.trim(),
      status: editStatus,
      priority: editPriority,
      effort: editEffort,
      assigneeId: editAssigneeId.trim() || null,
      dueDate: editDueDate.trim() ? editDueDate.trim() : null,
      eventAt: editEventAt.trim() ? editEventAt : null,
    };

    const trimmedRec = editRecurrenceDays.trim();
    const nParsed =
      trimmedRec === "" ? NaN : parseInt(trimmedRec, 10);
    const legacyRecurrenceOnly =
      Boolean(prevTask?.recurrenceActive) &&
      !(
        typeof prevTask?.recurrenceIntervalDays === "number" &&
        prevTask.recurrenceIntervalDays > 0
      ) &&
      Boolean(prevTask?.recurrenceType);

    if (trimmedRec === "") {
      if (!legacyRecurrenceOnly) {
        body.recurrenceIntervalDays = null;
      }
    } else if (Number.isFinite(nParsed) && nParsed > 0) {
      body.recurrenceIntervalDays = nParsed;
    } else if (!legacyRecurrenceOnly) {
      body.recurrenceIntervalDays = null;
    }

    if (prevTask?.status === "backlog" && editStatus !== "backlog") {
      body.weekStart = weekMondayKey;
    }

    if (
      prevTask &&
      (isAdmin || taskCreatorId(prevTask) === currentUserId)
    ) {
      body.isPrivate = editIsPrivate;
    }

    const response = await fetch(`/api/tasks/${selectedTaskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      setError(payload?.error ?? "Failed to update task");
      return;
    }

    setIsModalEditing(false);
    await reloadTasks();
  }

  async function handleDeleteTask() {
    if (!selectedTaskId) return;
    if (!window.confirm("Удалить задачу?")) return;
    setError(null);

    const id = selectedTaskId;
    const response = await fetch(`/api/tasks/${id}`, { method: "DELETE" });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      setError(payload?.error ?? "Failed to delete task");
      return;
    }

    setIsTaskModalEntered(false);
    setSelectedTaskId(null);
    setIsModalEditing(false);
    await reloadTasks();
  }

  async function handleSubmitTaskComment() {
    if (!selectedTaskId || modalCommentSending) return;
    const text = modalCommentDraft.trim();
    if (!text) return;
    setModalCommentSending(true);
    setModalCommentError(null);
    try {
      const response = await fetch(`/api/tasks/${selectedTaskId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: string; comment?: TaskModalCommentRow }
        | null;
      if (!response.ok) {
        setModalCommentError(
          typeof payload?.error === "string"
            ? payload.error
            : "Не удалось отправить комментарий",
        );
        return;
      }
      if (payload?.comment) {
        setModalTaskComments((prev) => [...prev, payload.comment!]);
        setTasks((prev) =>
          prev.map((t) =>
            t.id === selectedTaskId
              ? {
                  ...t,
                  _count: {
                    comments: (t._count?.comments ?? 0) + 1,
                  },
                }
              : t,
          ),
        );
      }
      setModalCommentDraft("");
    } catch {
      setModalCommentError("Не удалось отправить комментарий");
    } finally {
      setModalCommentSending(false);
    }
  }

  function getColumnTaskIds(
    columnStatus: (typeof TASK_STATUSES)[number],
  ): string[] {
    return sortedFilteredTasks
      .filter((t) => taskInKanbanColumn(t, columnStatus, weekMondayKey))
      .map((t) => t.id);
  }

  async function saveColumnOrder(
    columnStatus: (typeof TASK_STATUSES)[number],
    orderedIds: string[],
  ) {
    setError(null);
    const orderMap = new Map(orderedIds.map((id, i) => [id, i]));
    setTasks((prev) =>
      prev.map((t) =>
        orderMap.has(t.id) ? { ...t, sortOrder: orderMap.get(t.id)! } : t,
      ),
    );

    const response = await fetch("/api/tasks/reorder", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: columnStatus, taskIds: orderedIds }),
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      setError(payload?.error ?? "Failed to save task order");
      await reloadTasks();
    }
  }

  function handleColumnDragZone(
    columnStatus: (typeof TASK_STATUSES)[number],
    e: DragEvent<HTMLElement>,
  ) {
    e.preventDefault();
    setDragOverColumn(columnStatus);
    e.dataTransfer.dropEffect = "move";
  }

  function handleColumnDragLeave(
    columnStatus: (typeof TASK_STATUSES)[number],
    e: DragEvent<HTMLElement>,
  ) {
    const to = e.relatedTarget as Node | null;
    if (to && e.currentTarget.contains(to)) return;
    setDragOverColumn((cur) => (cur === columnStatus ? null : cur));
  }

  function handleColumnDrop(columnStatus: (typeof TASK_STATUSES)[number]) {
    return (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      setDragOverColumn(null);
      setDragInsert(null);
      const taskId = e.dataTransfer.getData("text/plain");
      if (!taskId) return;
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return;
      if (task.status === columnStatus) {
        void saveColumnOrder(
          columnStatus,
          moveTaskIdToEnd(getColumnTaskIds(columnStatus), taskId),
        );
        return;
      }
      void handleStatusChange(taskId, columnStatus);
    };
  }

  function handleTaskDragOver(
    targetTaskId: string,
    columnStatus: (typeof TASK_STATUSES)[number],
  ) {
    return (e: DragEvent<HTMLLIElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const position =
        e.clientY < rect.top + rect.height / 2 ? "before" : "after";
      setDragOverColumn(columnStatus);
      setDragInsert({ taskId: targetTaskId, position });
      e.dataTransfer.dropEffect = "move";
    };
  }

  function handleTaskDrop(
    targetTaskId: string,
    columnStatus: (typeof TASK_STATUSES)[number],
  ) {
    return (e: DragEvent<HTMLLIElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOverColumn(null);
      setDragInsert(null);
      const draggedId = e.dataTransfer.getData("text/plain");
      if (!draggedId) return;
      const task = tasks.find((t) => t.id === draggedId);
      if (!task) return;
      if (task.status !== columnStatus) {
        void handleStatusChange(draggedId, columnStatus);
        return;
      }
      if (draggedId === targetTaskId) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const position =
        e.clientY < rect.top + rect.height / 2 ? "before" : "after";
      void saveColumnOrder(
        columnStatus,
        reorderTaskIds(
          getColumnTaskIds(columnStatus),
          draggedId,
          targetTaskId,
          position,
        ),
      );
    };
  }

  function handleTaskDragStart(taskId: string) {
    return (e: DragEvent<HTMLLIElement>) => {
      skipCardClickOpenRef.current = true;
      e.dataTransfer.setData("text/plain", taskId);
      e.dataTransfer.effectAllowed = "move";
    };
  }

  function renderKanbanColumn(
    columnStatus: (typeof TASK_STATUSES)[number],
    options: { mobile: boolean; showColumnTitle?: boolean },
  ) {
    const columnTasks = sortedFilteredTasks.filter((task) =>
      taskInKanbanColumn(task, columnStatus, weekMondayKey),
    );
    const enableDrag = !isMobileViewport && !options.mobile;
    const isMobileSectionExpanded =
      !options.mobile ||
      (mobileSectionExpanded[columnStatus] ?? columnTasks.length > 0);

    return (
      <div
        key={options.mobile ? `mobile-${columnStatus}` : columnStatus}
        className={cx(
          kanbanColumnClass,
          options.mobile ? "min-h-0" : "min-h-[220px]",
          options.mobile && !isMobileSectionExpanded && "p-2.5 sm:p-2.5",
          enableDrag &&
            dragOverColumn === columnStatus &&
            kanbanColumnDragOverClass,
        )}
        {...(enableDrag
          ? {
              onDragEnter: (e: DragEvent<HTMLElement>) =>
                handleColumnDragZone(columnStatus, e),
              onDragOver: (e: DragEvent<HTMLElement>) =>
                handleColumnDragZone(columnStatus, e),
              onDragLeave: (e: DragEvent<HTMLElement>) =>
                handleColumnDragLeave(columnStatus, e),
              onDrop: handleColumnDrop(columnStatus),
            }
          : {})}
      >
        {options.showColumnTitle !== false ? (
          options.mobile ? (
            <button
              type="button"
              className={mobileKanbanSectionHeaderClass}
              aria-expanded={isMobileSectionExpanded}
              onClick={() =>
                setMobileSectionExpanded((prev) => ({
                  ...prev,
                  [columnStatus]: !(
                    prev[columnStatus] ?? columnTasks.length > 0
                  ),
                }))
              }
            >
              <span aria-hidden className="w-4 shrink-0 text-slate-500">
                {isMobileSectionExpanded ? "▼" : "▶"}
              </span>
              <span className="min-w-0 truncate">
                {COLUMN_LABELS[columnStatus].toUpperCase()} ({columnTasks.length})
              </span>
            </button>
          ) : (
            <div className={kanbanColumnTitleClass}>
              {COLUMN_LABELS[columnStatus]} ({columnTasks.length})
            </div>
          )
        ) : null}
        {isMobileSectionExpanded ? (
        <ul
          className="min-h-0 w-full min-w-0 max-w-full flex-1 space-y-0 overflow-x-hidden p-0 [&>li]:list-none"
          {...(enableDrag
            ? {
                onDragEnter: (e: DragEvent<HTMLElement>) =>
                  handleColumnDragZone(columnStatus, e),
                onDragOver: (e: DragEvent<HTMLElement>) =>
                  handleColumnDragZone(columnStatus, e),
              }
            : {})}
        >
          {columnTasks.map((task) => {
            const overdue = isTaskOverdue(task);
            const assigneeColor = resolveUserColor(task.assignee);
            return (
              <li
                key={task.id}
                className={cx(
                  taskCardClass,
                  options.mobile ? "mb-1.5 p-2.5" : "mb-2 p-3.5",
                  enableDrag &&
                    dragInsert?.taskId === task.id &&
                    dragInsert.position === "before" &&
                    "border-t-2 border-t-slate-400",
                  enableDrag &&
                    dragInsert?.taskId === task.id &&
                    dragInsert.position === "after" &&
                    "border-b-2 border-b-slate-400",
                )}
                draggable={enableDrag}
                {...(enableDrag
                  ? {
                      onDragStart: handleTaskDragStart(task.id),
                      onDragEnd: () => {
                        setDragOverColumn(null);
                        setDragInsert(null);
                        window.setTimeout(() => {
                          skipCardClickOpenRef.current = false;
                        }, 100);
                      },
                      onDragEnter: (e: DragEvent<HTMLLIElement>) =>
                        handleColumnDragZone(columnStatus, e),
                      onDragOver: handleTaskDragOver(task.id, columnStatus),
                      onDrop: handleTaskDrop(task.id, columnStatus),
                    }
                  : {})}
                onClick={() => {
                  if (skipCardClickOpenRef.current) return;
                  setSelectedTaskId(task.id);
                }}
              >
                {options.mobile ? (
                  <div
                    className="absolute right-2 top-2 z-10"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className={mobileTaskStatusMenuBtnClass}
                      aria-label="Сменить статус"
                      aria-haspopup="dialog"
                      onClick={(e) => {
                        e.stopPropagation();
                        setMobileStatusMenuTaskId(task.id);
                      }}
                    >
                      ⋯
                    </button>
                  </div>
                ) : null}
                {assigneeColor ? (
                  <span
                    className={taskCardStripeClass}
                    style={{ backgroundColor: assigneeColor }}
                    aria-hidden
                  />
                ) : null}
                <div
                  className={cx(
                    "max-w-full break-words font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere]",
                    options.mobile ? "pr-8 text-base" : "text-base",
                  )}
                >
                  {task.title}
                  {task.isPrivate ? (
                    <span
                      className={cx(
                        taskCardPrivateBadgeClass,
                        "ml-1.5 align-middle",
                      )}
                    >
                      Личная
                    </span>
                  ) : null}
                  {overdue ? (
                    <span className="ml-1.5" aria-label="Просрочено">
                      ⏳
                    </span>
                  ) : null}
                </div>
                <div
                  className={cx(
                    "flex max-w-full flex-wrap items-center break-words",
                    options.mobile ? "mt-1 gap-1" : "mt-2 gap-1.5",
                  )}
                >
                  {typeof task.priority === "number" &&
                  task.priority >= 1 &&
                  task.priority <= 5 ? (
                    <span className={priorityBadgeClass(task.priority)}>
                      P {task.priority}
                    </span>
                  ) : null}
                  {typeof task.effort === "number" ? (
                    <span className={effortBadgeClass()}>E {task.effort}</span>
                  ) : null}
                  {(task._count?.comments ?? 0) > 0 ? (
                    <span
                      className={cx(
                        "inline-flex items-center gap-0.5 font-medium tabular-nums text-slate-400",
                        "text-[11px]",
                      )}
                    >
                      💬 {task._count?.comments ?? 0}
                    </span>
                  ) : null}
                </div>
                <div
                  className={cx(
                    "max-w-full break-words text-[11px] leading-tight text-slate-500 [overflow-wrap:anywhere]",
                    options.mobile ? "mt-1" : "mt-2",
                  )}
                >
                  Исполнитель:{" "}
                  <span className="text-slate-600">
                    {task.assignee?.login ?? "—"}
                  </span>
                </div>
                {!options.mobile ? (
                  <div className="mt-0.5 max-w-full break-words text-[11px] leading-tight text-slate-500 [overflow-wrap:anywhere]">
                    Постановщик:{" "}
                    <span className="text-slate-600">
                      {task.createdBy?.login ?? "—"}
                    </span>
                  </div>
                ) : null}
                <div
                  className={cx(
                    "mt-0.5 max-w-full break-words text-[11px] leading-tight [overflow-wrap:anywhere]",
                    overdue
                      ? "font-medium text-red-600"
                      : "text-slate-500",
                  )}
                >
                  Дедлайн:{" "}
                  <span className={overdue ? "text-red-600" : "text-slate-600"}>
                    {formatTaskDueDate(task.dueDate) ?? "—"}
                  </span>
                  {overdue ? " ⏳" : ""}
                </div>
                {task.eventAt ? (
                  <div className="mt-1 max-w-full break-words text-[11px] leading-snug text-slate-400 [overflow-wrap:anywhere]">
                    Событие:{" "}
                    <span className="text-slate-500">
                      {formatTaskEventAt(task.eventAt) ?? "—"}
                    </span>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        ) : null}
      </div>
    );
  }

  return (
    <>
    <div className="flex min-h-0 w-full flex-1 bg-[#eef2f7]">
      <div className={cx("flex min-h-0", tasksContentShellClass)}>
      <aside className="sticky top-0 hidden h-[calc(100dvh-2.75rem)] w-[86px] shrink-0 flex-col border-r border-slate-200/50 bg-[#F1F4F8] md:flex">
        <nav
          className="flex flex-1 flex-col items-center gap-1 px-2 py-3"
          aria-label="Разделы задач"
        >
          <SidebarNavButton
            label="Доска"
            active={tasksViewTab === "board" && !isStatsExpanded}
            onClick={() => {
              setTasksViewTab("board");
              setIsStatsExpanded(false);
            }}
          >
            <LayoutGrid className="size-5" strokeWidth={1.75} aria-hidden />
          </SidebarNavButton>
          <SidebarNavButton
            label="Календарь"
            active={tasksViewTab === "calendar" && !isStatsExpanded}
            onClick={() => {
              setTasksViewTab("calendar");
              setIsStatsExpanded(false);
            }}
          >
            <Calendar className="size-5" strokeWidth={1.75} aria-hidden />
          </SidebarNavButton>
          <SidebarNavButton
            label="Повторы"
            active={isRecurrencesModalOpen}
            onClick={() => openRecurrencesModal()}
          >
            <Repeat2 className="size-5" strokeWidth={1.75} aria-hidden />
          </SidebarNavButton>
          <SidebarNavButton
            label="Проекты"
            active={tasksViewTab === "projects"}
            onClick={() => {
              setTasksViewTab("projects");
              setIsStatsExpanded(false);
            }}
          >
            <Folder className="size-5" strokeWidth={1.75} aria-hidden />
          </SidebarNavButton>
          <SidebarNavButton
            label="Библиотека"
            active={tasksViewTab === "library"}
            onClick={() => {
              setTasksViewTab("library");
              setIsStatsExpanded(false);
            }}
          >
            <BookOpen className="size-5" strokeWidth={1.75} aria-hidden />
          </SidebarNavButton>
          <SidebarNavButton
            label="Пользователи"
            active={isUsersModalOpen}
            onClick={() => openUsersModal()}
          >
            <Users className="size-5" strokeWidth={1.75} aria-hidden />
          </SidebarNavButton>
          {isAdmin ? (
            <SidebarNavButton
              label="Клиенты"
              active={tasksViewTab === "clients"}
              onClick={() => {
                setTasksViewTab("clients");
                setIsStatsExpanded(false);
              }}
            >
              <Contact className="size-5" strokeWidth={1.75} aria-hidden />
            </SidebarNavButton>
          ) : null}
          <SidebarNavButton
            label="Статистика"
            active={
              isStatsExpanded &&
              tasksViewTab !== "clients" &&
              tasksViewTab !== "projects" &&
              tasksViewTab !== "library"
            }
            ariaExpanded={isStatsExpanded}
            onClick={() => {
              if (
                tasksViewTab === "clients" ||
                tasksViewTab === "projects" ||
                tasksViewTab === "library"
              ) {
                setTasksViewTab("board");
              }
              setIsStatsExpanded((prev) => !prev);
            }}
          >
            <BarChart3 className="size-5" strokeWidth={1.75} aria-hidden />
          </SidebarNavButton>
        </nav>
        <div
          ref={toolsMenuRef}
          className="relative flex justify-center border-t border-slate-200/60 px-2 py-2"
        >
          <SidebarNavButton
            label="Инструменты"
            active={isToolsMenuOpen}
            ariaExpanded={isToolsMenuOpen}
            onClick={() => setIsToolsMenuOpen((open) => !open)}
          >
            <MoreHorizontal className="size-5" strokeWidth={1.75} aria-hidden />
          </SidebarNavButton>
          {isToolsMenuOpen ? (
            <div
              className="absolute bottom-full left-1/2 z-50 mb-1.5 w-44 -translate-x-1/2 rounded-lg border border-slate-200 bg-white py-1 shadow-lg ring-1 ring-slate-100"
              role="menu"
            >
              <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Инструменты
              </div>
              {!isReviewMode ? (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full px-2.5 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-50"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    startReview();
                  }}
                >
                  Review
                </button>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full px-2.5 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-50"
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    setIsReviewMode(false);
                    setCarrySelection({});
                  }}
                >
                  Выйти из Review
                </button>
              )}
              {telegramConnected ? (
                <>
                  <div className="mx-2.5 flex items-center gap-1 border-t border-slate-100 py-1.5 text-[10px] text-emerald-600">
                    <span
                      className="size-1 rounded-full bg-emerald-500"
                      aria-hidden
                    />
                    Telegram подключён
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full px-2.5 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                    disabled={isTelegramTestSubmitting}
                    onClick={() => {
                      setIsToolsMenuOpen(false);
                      void handleTelegramTest();
                    }}
                  >
                    {isTelegramTestSubmitting ? "Отправка…" : "Тест Telegram"}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full px-2.5 py-1.5 text-left text-xs text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  disabled={isTelegramLinkSubmitting}
                  onClick={() => {
                    setIsToolsMenuOpen(false);
                    void handleTelegramBind();
                  }}
                >
                  {isTelegramLinkSubmitting ? "…" : "Подключить Telegram"}
                </button>
              )}
            </div>
          ) : null}
        </div>
      </aside>

      <div className="min-w-0 flex-1 px-4 py-1.5 pb-[92px] md:py-3 md:pb-3 md:pl-6 md:pr-8">
      <div className="w-full space-y-1.5 md:space-y-2">
      {tasksViewTab === "clients" && isAdmin ? (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm md:hidden">
            <div className="flex items-center gap-2 px-3 py-2">
              <button
                type="button"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="Меню"
                onClick={() => setIsMobileNavOpen(true)}
              >
                <Menu className="size-5" strokeWidth={1.75} aria-hidden />
              </button>
              <Image
                src={QUIZHEROES_LOGO_SRC}
                alt=""
                width={512}
                height={160}
                className="h-5 max-h-[22px] w-auto"
                aria-hidden
              />
              <h2 className="min-w-0 truncate text-base font-semibold tracking-tight text-slate-900">
                Клиенты
              </h2>
            </div>
          </div>
          <ClientsPanel />
        </>
      ) : tasksViewTab === "projects" ? (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm md:hidden">
            <div className="flex items-center gap-2 px-3 py-2">
              <button
                type="button"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="Меню"
                onClick={() => setIsMobileNavOpen(true)}
              >
                <Menu className="size-5" strokeWidth={1.75} aria-hidden />
              </button>
              <Image
                src={QUIZHEROES_LOGO_SRC}
                alt=""
                width={512}
                height={160}
                className="h-5 max-h-[22px] w-auto"
                aria-hidden
              />
              <h2 className="min-w-0 truncate text-base font-semibold tracking-tight text-slate-900">
                Проекты
              </h2>
            </div>
          </div>
          <ProjectsPanel
            isAdmin={isAdmin}
            onOpenBoard={() => {
              setTasksViewTab("board");
              setIsStatsExpanded(false);
              router.refresh();
            }}
          />
        </>
      ) : tasksViewTab === "library" ? (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm md:hidden">
            <div className="flex items-center gap-2 px-3 py-2">
              <button
                type="button"
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100"
                aria-label="Меню"
                onClick={() => setIsMobileNavOpen(true)}
              >
                <Menu className="size-5" strokeWidth={1.75} aria-hidden />
              </button>
              <Image
                src={QUIZHEROES_LOGO_SRC}
                alt=""
                width={512}
                height={160}
                className="h-5 max-h-[22px] w-auto"
                aria-hidden
              />
              <h2 className="min-w-0 truncate text-base font-semibold tracking-tight text-slate-900">
                Библиотека
              </h2>
            </div>
          </div>
          <LibraryPanel isAdmin={isAdmin} />
        </>
      ) : (
      <>
      <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
        <div className="flex flex-col gap-1.5 px-3 py-2 sm:px-3.5 md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:gap-y-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 md:hidden"
              aria-label="Меню"
              onClick={() => setIsMobileNavOpen(true)}
            >
              <Menu className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
            <Image
              src={QUIZHEROES_LOGO_SRC}
              alt=""
              width={512}
              height={160}
              className="h-5 max-h-[22px] w-auto md:h-6 md:max-h-[26px]"
              aria-hidden
            />
            <h2 className="hidden min-w-0 truncate text-base font-semibold tracking-tight text-slate-900 md:block">
              Задачи QuizHeroes
            </h2>
          </div>
          <div className="flex w-full min-w-0 items-center justify-center md:flex-1">
            <div className="inline-flex max-w-full items-center gap-4 sm:gap-5 md:gap-6">
              <button
                type="button"
                aria-label="Предыдущая неделя"
                className={weekSwitcherArrowBtnClass}
                onClick={() =>
                  router.push(
                    `/tasks?week=${encodeURIComponent(
                      shiftUtcMondayKey(weekMondayKey, -1),
                    )}`,
                  )
                }
              >
                ←
              </button>
              <div className="min-w-0 shrink-0 text-center">
                <label htmlFor="tasks-week-select" className="sr-only">
                  Неделя
                </label>
                <select
                  id="tasks-week-select"
                  aria-label="Неделя спринта"
                  className={weekSelectClass}
                  value={weekMondayKey}
                  onChange={(event) => {
                    router.push(
                      `/tasks?week=${encodeURIComponent(event.target.value)}`,
                    );
                  }}
                >
                  {weekSelectOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                aria-label="Следующая неделя"
                className={weekSwitcherArrowBtnClass}
                onClick={() =>
                  router.push(
                    `/tasks?week=${encodeURIComponent(
                      shiftUtcMondayKey(weekMondayKey, 1),
                    )}`,
                  )
                }
              >
                →
              </button>
            </div>
          </div>
          <button
            type="button"
            className={cx(btnPrimaryClass, "w-full shrink-0 md:w-auto md:inline-flex")}
            onClick={() => openCreateModal()}
          >
            Создать задачу
          </button>
        </div>
      </div>

        {isStatsExpanded ? (
          <div className="space-y-2 rounded-xl border border-slate-200/70 bg-white px-3 py-2 shadow-sm sm:px-3.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 sm:text-sm">
              <span>
                Всего задач:{" "}
                <span className="font-semibold text-slate-900">
                  {taskStats.total}
                </span>
              </span>
              <span>
                Done:{" "}
                <span className="font-semibold text-emerald-700">
                  {taskStats.done}
                </span>
              </span>
              <span>
                In progress:{" "}
                <span className="font-semibold text-amber-700">
                  {taskStats.inProgress}
                </span>
              </span>
              <span>
                Todo:{" "}
                <span className="font-semibold text-sky-700">
                  {taskStats.todo}
                </span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 sm:text-sm">
              <span>
                Личных задач:{" "}
                <span className="font-semibold text-violet-700">
                  {privateTaskStats.total}
                </span>
              </span>
              <span>
                Выполнено личных:{" "}
                <span className="font-semibold text-violet-700">
                  {privateTaskStats.done}
                </span>
              </span>
              <span>
                Объем личных:{" "}
                <span className="font-semibold tabular-nums text-violet-700">
                  {privateTaskStats.effortSum} SP
                </span>
              </span>
            </div>
            <div className="rounded-lg bg-slate-50 px-2.5 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Выполнено за неделю по пользователям
              </div>
              {doneWorkloadByAssignee.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-500">
                  Нет выполненных задач на этой неделе.
                </p>
              ) : (
                <ul className="mt-1.5 divide-y divide-slate-200/80">
                  {doneWorkloadByAssignee.map((row) => (
                    <li
                      key={row.key}
                      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-1.5 first:pt-0 last:pb-0"
                    >
                      <span className="min-w-0 break-words text-sm font-medium text-slate-900">
                        {row.label}
                      </span>
                      <span className="max-w-full shrink-0 text-right text-xs leading-snug text-slate-500">
                        <span>
                          Выполнено задач:{" "}
                          <span className="font-medium tabular-nums text-slate-800">
                            {row.count}
                          </span>
                        </span>
                        <span className="mx-2 text-slate-300">·</span>
                        <span>
                          Объём:{" "}
                          <span className="font-medium tabular-nums text-emerald-700">
                            {row.effortSum} SP
                          </span>
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}

      {isReviewMode ? (
        <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 px-3 py-3 sm:px-4">
          <h3 className="text-sm font-semibold text-amber-900">
            Review спринта
          </h3>
          <p className="mt-1 text-xs text-slate-600">
            Незавершённые задачи недели (Неделя, to do и в работе). Отметьте,
            какие перенести на следующую неделю:{" "}
            <span className="tabular-nums text-slate-800">
              {formatWeekRangeLabel(shiftUtcMondayKey(weekMondayKey, 1))}
            </span>
            .
          </p>
          {incompleteTasksForReview.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              Нет незавершённых задач.
            </p>
          ) : (
            <ul className="mt-2 max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {incompleteTasksForReview.map((task) => (
                <li
                  key={task.id}
                  className="flex gap-3 rounded-[14px] border border-slate-200/70 bg-white px-3 py-2 shadow-sm"
                >
                  <label className="flex flex-1 cursor-pointer items-start gap-3 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-1 shrink-0 rounded border-slate-300"
                      checked={carrySelection[task.id] === true}
                      onChange={() => toggleReviewCarry(task.id)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-slate-900 break-words">
                        {task.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {COLUMN_LABELS[
                          task.status as (typeof TASK_STATUSES)[number]
                        ] ?? task.status}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={btnPrimaryClass}
              disabled={
                isCarryingSubmitting ||
                incompleteTasksForReview.filter(
                  (t) => carrySelection[t.id] === true,
                ).length === 0
              }
              onClick={() => void handleCarrySelectedTasks()}
            >
              {isCarryingSubmitting ? "Перенос…" : "Перенести выбранные задачи"}
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {(tasksViewTab === "calendar" || tasks.length > 0) ? (
        <>
          <button
            type="button"
            className={cx(
              btnSecondaryClass,
              "w-full justify-center md:hidden",
            )}
            aria-expanded={isMobileFiltersOpen}
            onClick={() => setIsMobileFiltersOpen((open) => !open)}
          >
            {isMobileFiltersOpen ? "Скрыть фильтры" : "Фильтры"}
          </button>
          <div
            className={cx(
              "flex-col gap-3 rounded-xl border border-slate-200/70 bg-white px-3 py-3 shadow-sm md:flex md:flex-row md:flex-wrap md:items-end md:gap-2 md:py-1.5",
              isMobileFiltersOpen ? "flex" : "hidden md:flex",
            )}
          >
          <div className="w-full md:w-auto">
            <label htmlFor="sort-by" className={fieldLabelClass}>
              Сортировка
            </label>
            <select
              id="sort-by"
              className={cx(fieldSelectClass, "w-full md:min-w-[140px]")}
              value={sortBy}
              onChange={(event) =>
                setSortBy(
                  event.target.value as (typeof SORT_OPTIONS)[number]["value"],
                )
              }
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full md:min-w-[180px] md:flex-1">
            <label htmlFor="task-search" className={fieldLabelClass}>
              Поиск
            </label>
            <input
              id="task-search"
              type="search"
              className={fieldInputClass}
              placeholder="Поиск задач..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              autoComplete="off"
            />
          </div>
          <div className="w-full md:min-w-[200px]">
            <span className={fieldLabelClass}>Показать</span>
            <div className="mt-1 flex flex-wrap gap-1">
              <button
                type="button"
                className={cx(
                  "rounded-md px-2 py-1 text-xs font-medium transition",
                  assigneeScope === "all"
                    ? tabToggleActiveClass
                    : tabToggleInactiveClass,
                )}
                onClick={() => setAssigneeScope("all")}
              >
                Все задачи
              </button>
              <button
                type="button"
                className={cx(
                  "rounded-md px-2 py-1 text-xs font-medium transition",
                  assigneeScope === "mine"
                    ? tabToggleActiveClass
                    : tabToggleInactiveClass,
                )}
                onClick={() => setAssigneeScope("mine")}
              >
                Только мои задачи
              </button>
              {tasksViewTab === "calendar" ? (
                <label
                  className={cx(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition",
                    showClientBirthdays
                      ? tabToggleActiveClass
                      : tabToggleInactiveClass,
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-3 rounded border-slate-300 text-slate-900 focus:ring-slate-900/20"
                    checked={showClientBirthdays}
                    onChange={(e) => setShowClientBirthdays(e.target.checked)}
                  />
                  Дни рождения клиентов
                </label>
              ) : null}
            </div>
          </div>
        </div>
        </>
      ) : null}

      {tasksViewTab === "calendar" ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-sm">
          <div className="mb-4 flex min-w-[280px] flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              aria-label="Предыдущий месяц"
              className={weekNavArrowBtnClass}
              onClick={() =>
                setCalendarMonth((prev) => {
                  const d = new Date(prev.year, prev.month - 1, 1);
                  return { year: d.getFullYear(), month: d.getMonth() };
                })
              }
            >
              ←
            </button>
            <div className="min-w-0 flex-1 text-center text-base font-semibold capitalize text-slate-900">
              {calendarMonthTitle}
            </div>
            <button
              type="button"
              aria-label="Следующий месяц"
              className={weekNavArrowBtnClass}
              onClick={() =>
                setCalendarMonth((prev) => {
                  const d = new Date(prev.year, prev.month + 1, 1);
                  return { year: d.getFullYear(), month: d.getMonth() };
                })
              }
            >
              →
            </button>
          </div>
          <div className="grid min-w-[640px] grid-cols-7 gap-1 border-b border-slate-200 pb-2">
            {CALENDAR_WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500"
              >
                {label}
              </div>
            ))}
          </div>
          <div className="mt-1 grid min-w-[640px] grid-cols-7 gap-1">
            {calendarMonthGrid.map((cellDate, cellIndex) => {
              const dayKey = localDayKeyFromDate(cellDate);
              const dayTasks = calendarTasksByDayKey.get(dayKey) ?? [];
              const dayBirthdays =
                calendarBirthdaysByDayKey.get(dayKey) ?? [];
              const inCurrentMonth =
                cellDate.getMonth() === calendarMonth.month &&
                cellDate.getFullYear() === calendarMonth.year;
              return (
                <div
                  key={`${dayKey}-${cellIndex}`}
                  className={cx(
                    "flex min-h-[92px] flex-col border border-slate-200 bg-slate-50/60 p-1.5",
                    !inCurrentMonth && "bg-slate-100/80 opacity-70",
                  )}
                >
                  <div
                    className={cx(
                      "mb-1 text-right text-xs tabular-nums",
                      inCurrentMonth ? "text-slate-700" : "text-slate-400",
                    )}
                  >
                    {cellDate.getDate()}
                  </div>
                  <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
                    {dayBirthdays.map((event) => (
                      <div
                        key={`bday-${event.id}`}
                        className="w-full rounded border border-rose-200/80 bg-rose-50 px-1 py-0.5 text-left text-[11px] leading-snug text-rose-800"
                        title="День рождения клиента"
                      >
                        <span className="line-clamp-2 font-medium [overflow-wrap:anywhere]">
                          {event.label}
                        </span>
                      </div>
                    ))}
                    {dayTasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        className="w-full rounded border border-zinc-700/70 bg-zinc-800/90 px-1 py-0.5 text-left text-[11px] leading-snug transition hover:border-amber-500/45 hover:bg-zinc-800"
                        onClick={() => setSelectedTaskId(task.id)}
                      >
                        <span className="block tabular-nums text-sky-400">
                          {formatCalendarEventTime(task.eventAt)}
                        </span>
                        <span className="line-clamp-2 font-medium text-zinc-200 [overflow-wrap:anywhere]">
                          {task.title}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : tasks.length === 0 ? (
        <p className="text-center text-sm text-slate-500">No tasks yet.</p>
      ) : (
        <>
          <div className={kanbanBoardClass}>
            {TASK_STATUSES.map((columnStatus) =>
              renderKanbanColumn(columnStatus, {
                mobile: false,
                showColumnTitle: true,
              }),
            )}
          </div>

          <div className={mobileKanbanBoardClass}>
            {TASK_STATUSES.map((columnStatus) =>
              renderKanbanColumn(columnStatus, {
                mobile: true,
                showColumnTitle: true,
              }),
            )}
          </div>
        </>
      )}
      </>
      )}
      </div>
      </div>
      </div>
    </div>

    {isMobileNavOpen
      ? createPortal(
          <div className="fixed inset-0 z-[90] md:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-slate-900/30"
              aria-label="Закрыть меню"
              onClick={() => closeMobileNav()}
            />
            <aside
              className="relative flex h-full w-[min(300px,88vw)] flex-col border-r border-slate-200/60 bg-[#F1F4F8] shadow-xl"
              aria-label="Навигация"
            >
              <div className="flex items-center justify-between border-b border-slate-200/60 px-4 py-3">
                <span className="text-sm font-semibold text-slate-900">Меню</span>
                <button
                  type="button"
                  className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-slate-800"
                  aria-label="Закрыть меню"
                  onClick={() => closeMobileNav()}
                >
                  <X className="size-5" strokeWidth={1.75} aria-hidden />
                </button>
              </div>
              <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
                <button
                  type="button"
                  className={cx(
                    mobileNavItemClass,
                    tasksViewTab === "board" &&
                      !isStatsExpanded &&
                      mobileNavItemActiveClass,
                  )}
                  onClick={() => {
                    setTasksViewTab("board");
                    setIsStatsExpanded(false);
                    closeMobileNav();
                  }}
                >
                  <LayoutGrid className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
                  Доска
                </button>
                <button
                  type="button"
                  className={cx(
                    mobileNavItemClass,
                    tasksViewTab === "calendar" &&
                      !isStatsExpanded &&
                      mobileNavItemActiveClass,
                  )}
                  onClick={() => {
                    setTasksViewTab("calendar");
                    setIsStatsExpanded(false);
                    closeMobileNav();
                  }}
                >
                  <Calendar className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
                  Календарь
                </button>
                <button
                  type="button"
                  className={cx(
                    mobileNavItemClass,
                    isRecurrencesModalOpen && mobileNavItemActiveClass,
                  )}
                  onClick={() => {
                    openRecurrencesModal();
                    closeMobileNav();
                  }}
                >
                  <Repeat2 className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
                  Повторы
                </button>
                <button
                  type="button"
                  className={cx(
                    mobileNavItemClass,
                    tasksViewTab === "projects" && mobileNavItemActiveClass,
                  )}
                  onClick={() => {
                    setTasksViewTab("projects");
                    setIsStatsExpanded(false);
                    closeMobileNav();
                  }}
                >
                  <Folder className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
                  Проекты
                </button>
                <button
                  type="button"
                  className={cx(
                    mobileNavItemClass,
                    tasksViewTab === "library" && mobileNavItemActiveClass,
                  )}
                  onClick={() => {
                    setTasksViewTab("library");
                    setIsStatsExpanded(false);
                    closeMobileNav();
                  }}
                >
                  <BookOpen className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
                  Библиотека
                </button>
                <button
                  type="button"
                  className={cx(
                    mobileNavItemClass,
                    isUsersModalOpen && mobileNavItemActiveClass,
                  )}
                  onClick={() => {
                    openUsersModal();
                    closeMobileNav();
                  }}
                >
                  <Users className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
                  Пользователи
                </button>
                {isAdmin ? (
                  <button
                    type="button"
                    className={cx(
                      mobileNavItemClass,
                      tasksViewTab === "clients" && mobileNavItemActiveClass,
                    )}
                    onClick={() => {
                      setTasksViewTab("clients");
                      setIsStatsExpanded(false);
                      closeMobileNav();
                    }}
                  >
                    <Contact className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
                    Клиенты
                  </button>
                ) : null}
                <button
                  type="button"
                  className={cx(
                    mobileNavItemClass,
                    isStatsExpanded &&
                      tasksViewTab !== "clients" &&
                      tasksViewTab !== "projects" &&
                      tasksViewTab !== "library" &&
                      mobileNavItemActiveClass,
                  )}
                  onClick={() => {
                    if (
                      tasksViewTab === "clients" ||
                      tasksViewTab === "projects" ||
                      tasksViewTab === "library"
                    ) {
                      setTasksViewTab("board");
                    }
                    setIsStatsExpanded((prev) => !prev);
                    closeMobileNav();
                  }}
                >
                  <BarChart3 className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
                  Статистика
                </button>
              </nav>
              <div className="border-t border-slate-200/60 p-3">
                <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                  Инструменты
                </p>
                {!isReviewMode ? (
                  <button
                    type="button"
                    className={mobileNavItemClass}
                    onClick={() => {
                      startReview();
                      closeMobileNav();
                    }}
                  >
                    Review
                  </button>
                ) : (
                  <button
                    type="button"
                    className={mobileNavItemClass}
                    onClick={() => {
                      setIsReviewMode(false);
                      setCarrySelection({});
                      closeMobileNav();
                    }}
                  >
                    Выйти из Review
                  </button>
                )}
                {telegramConnected ? (
                  <button
                    type="button"
                    className={cx(mobileNavItemClass, "mt-1")}
                    disabled={isTelegramTestSubmitting}
                    onClick={() => {
                      closeMobileNav();
                      void handleTelegramTest();
                    }}
                  >
                    {isTelegramTestSubmitting
                      ? "Отправка теста…"
                      : "Тест Telegram"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={cx(mobileNavItemClass, "mt-1")}
                    disabled={isTelegramLinkSubmitting}
                    onClick={() => {
                      closeMobileNav();
                      void handleTelegramBind();
                    }}
                  >
                    {isTelegramLinkSubmitting
                      ? "Подключение…"
                      : "Подключить Telegram"}
                  </button>
                )}
              </div>
            </aside>
          </div>,
          document.body,
        )
      : null}

    {isTelegramModalOpen
      ? createPortal(
          <div
            className={cx(modalOverlayClass, modalOverlayMobileClass, "z-[102]")}
            role="dialog"
            aria-modal="true"
            aria-labelledby="telegram-link-modal-title"
          >
            <div
              className={cx(modalPanelClass, modalPanelMobileClass, "max-w-md")}
              onClick={(e) => e.stopPropagation()}
            >
              <h2 id="telegram-link-modal-title" className={modalTitleClass}>
                Привязка Telegram
              </h2>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {`Напишите боту код:\n${telegramModalCode}`}
              </p>
              <div className={modalFooterClass}>
                <button
                  type="button"
                  className={btnModalGhostClass}
                  onClick={() => closeTelegramModal()}
                >
                  Закрыть
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null}

    {isRecurrencesModalOpen
      ? createPortal(
          <div
            className={cx(modalOverlayClass, modalOverlayMobileClass, "z-[103]")}
            role="dialog"
            aria-modal="true"
            aria-labelledby="recurrences-modal-title"
            onClick={() => closeRecurrencesModal()}
          >
            <div
              className={cx(modalPanelClass, modalPanelMobileClass, "max-w-lg")}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id="recurrences-modal-title" className={modalTitleClass}>
                  Повторы
                </h2>
                <button
                  type="button"
                  className={btnModalGhostClass}
                  onClick={() => closeRecurrencesModal()}
                >
                  Закрыть
                </button>
              </div>

              {recurrencesModalError ? (
                <p className={cx(modalErrorClass, "mt-3")}>
                  {recurrencesModalError}
                </p>
              ) : null}

              <div className="mt-4">
                {recurrencesLoading && recurrenceTasks.length === 0 ? (
                  <p className="text-sm text-slate-500">Загрузка…</p>
                ) : recurrenceTasks.length === 0 ? (
                  <p className="text-sm text-slate-500">Активных повторов нет</p>
                ) : (
                  <ul className="space-y-2.5">
                    {recurrenceTasks.map((task) => (
                      <li
                        key={task.id}
                        className="rounded-xl border border-slate-200/70 bg-slate-50 px-3 py-2.5"
                      >
                        <div className="font-medium text-slate-900 break-words">
                          {task.title}
                        </div>
                        <div className="mt-1.5 space-y-0.5 text-xs text-slate-500">
                          <p>
                            Следующий повтор:{" "}
                            <span className="text-slate-700">
                              {formatRecurrenceNextDate(task.recurrenceNextDate)}
                            </span>
                          </p>
                          <p>
                            Исполнитель:{" "}
                            <span className="text-slate-700">
                              {task.assignee?.login ?? "—"}
                            </span>
                          </p>
                          <p>
                            Постановщик:{" "}
                            <span className="text-slate-700">
                              {task.createdBy?.login ?? "—"}
                            </span>
                          </p>
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-end gap-2">
                          <div className="min-w-[8rem] flex-1">
                            <label
                              htmlFor={`recurrence-interval-${task.id}`}
                              className={fieldLabelClass}
                            >
                              Каждые N дней
                            </label>
                            <input
                              id={`recurrence-interval-${task.id}`}
                              type="number"
                              min={1}
                              className={cx(fieldInputClass, "mt-1")}
                              value={recurrenceIntervalDrafts[task.id] ?? ""}
                              onChange={(e) =>
                                setRecurrenceIntervalDrafts((prev) => ({
                                  ...prev,
                                  [task.id]: e.target.value,
                                }))
                              }
                            />
                          </div>
                          <button
                            type="button"
                            className={btnPrimaryClass}
                            disabled={
                              savingRecurrenceId === task.id ||
                              stoppingRecurrenceId === task.id
                            }
                            onClick={() =>
                              void handleSaveRecurrenceInterval(task.id)
                            }
                          >
                            {savingRecurrenceId === task.id ? "…" : "Сохранить"}
                          </button>
                        </div>
                        <div className="mt-2">
                          <button
                            type="button"
                            className={btnModalGhostClass}
                            disabled={
                              stoppingRecurrenceId === task.id ||
                              savingRecurrenceId === task.id
                            }
                            onClick={() =>
                              void handleStopRecurrence(task.id)
                            }
                          >
                            {stoppingRecurrenceId === task.id
                              ? "…"
                              : "Остановить повтор"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null}

    {isUsersModalOpen
      ? createPortal(
          <div
            className={cx(modalOverlayClass, modalOverlayMobileClass, "z-[103]")}
            role="dialog"
            aria-modal="true"
            aria-labelledby="users-modal-title"
            onClick={() => closeUsersModal()}
          >
            <div
              className={cx(modalPanelClass, modalPanelMobileClass, "max-w-lg")}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id="users-modal-title" className={modalTitleClass}>
                  Пользователи
                </h2>
                <button
                  type="button"
                  className={btnModalGhostClass}
                  onClick={() => closeUsersModal()}
                >
                  Закрыть
                </button>
              </div>

              {usersModalError ? (
                <p className={cx(modalErrorClass, "mt-3")}>{usersModalError}</p>
              ) : null}

              <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5">
                <div className={modalSectionTitleClass}>Мой цвет</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <UserColorSwatch
                    user={{ id: currentUserId, color: myColorDraft }}
                    className="size-4"
                  />
                  <input
                    id="users-my-color"
                    type="color"
                    className="h-8 w-11 cursor-pointer rounded-lg border border-slate-200 bg-white"
                    value={myColorDraft}
                    onChange={(e) => setMyColorDraft(e.target.value.toUpperCase())}
                  />
                  <button
                    type="button"
                    className={btnPrimaryClass}
                    disabled={isColorSaving}
                    onClick={() => void handleSaveMyColor()}
                  >
                    {isColorSaving ? "…" : "Сохранить цвет"}
                  </button>
                </div>
              </div>

              <div className="mt-4">
                <div className={modalSectionTitleClass}>Список</div>
                {users.length === 0 ? (
                  <p className="mt-1.5 text-sm text-slate-500">Нет пользователей</p>
                ) : (
                  <ul className="mt-1.5 max-h-48 space-y-1 overflow-y-auto rounded-xl bg-slate-50 px-2 py-2">
                    {users.map((u) => (
                      <li
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-700"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <UserColorSwatch user={u} />
                          <span className="min-w-0 break-all font-medium text-slate-900">
                            {u.login}
                            {u.id === currentUserId ? (
                              <span className="text-slate-500"> (вы)</span>
                            ) : null}
                          </span>
                        </span>
                        {isAdmin ? (
                          <span
                            className={cx(
                              "shrink-0 rounded-full border px-2 py-0.5 text-xs tabular-nums",
                              u.role === "admin"
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-slate-200 bg-white text-slate-600",
                            )}
                          >
                            {u.role === "admin" ? "admin" : "user"}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {isAdmin ? (
              <form
                onSubmit={(e) => void handleCreateUser(e)}
                className="mt-5 space-y-3 border-t border-slate-100 pt-4"
              >
                <div className={modalSectionTitleClass}>Новый пользователь</div>
                <div>
                  <label htmlFor="users-new-login" className={fieldLabelClass}>
                    Логин
                  </label>
                  <input
                    id="users-new-login"
                    className={fieldInputClass}
                    value={newUserLogin}
                    onChange={(e) => setNewUserLogin(e.target.value)}
                    autoComplete="username"
                  />
                </div>
                <div>
                  <label
                    htmlFor="users-new-password"
                    className={fieldLabelClass}
                  >
                    Пароль
                  </label>
                  <input
                    id="users-new-password"
                    type="password"
                    className={fieldInputClass}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
                <div>
                  <label htmlFor="users-new-role" className={fieldLabelClass}>
                    Роль
                  </label>
                  <select
                    id="users-new-role"
                    className={fieldSelectClass}
                    value={newUserRole}
                    onChange={(e) =>
                      setNewUserRole(e.target.value as "admin" | "user")
                    }
                  >
                    <option value="user">user</option>
                    <option value="admin">admin</option>
                  </select>
                </div>
                <div className={modalFooterClass}>
                  <button
                    type="button"
                    className={btnModalGhostClass}
                    onClick={() => closeUsersModal()}
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={isUsersSubmitting}
                    className={btnPrimaryClass}
                  >
                    {isUsersSubmitting ? "Создание…" : "Создать"}
                  </button>
                </div>
              </form>
              ) : null}
            </div>
          </div>,
          document.body,
        )
      : null}

    {isCreateModalOpen
      ? createPortal(
          <div
            className={cx(modalOverlayClass, modalOverlayMobileClass, "z-[101]")}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-task-modal-title"
          >
            <div
              className={cx(modalPanelClass, modalPanelMobileClass, "max-w-2xl")}
              onClick={(e) => e.stopPropagation()}
            >
              <h2 id="create-task-modal-title" className={modalTitleClass}>
                Новая задача
              </h2>
              <form
                onSubmit={handleCreateSubmit}
                className="mt-3 space-y-3"
              >
                <div>
                  <label
                    htmlFor="modal-create-title"
                    className={fieldLabelClass}
                  >
                    Title
                  </label>
                  <input
                    id="modal-create-title"
                    className={fieldInputClass}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    required
                  />
                </div>
                <div>
                  <label
                    htmlFor="modal-create-description"
                    className={fieldLabelClass}
                  >
                    Description
                  </label>
                  <textarea
                    id="modal-create-description"
                    className={cx(fieldInputClass, "min-h-[72px] resize-y")}
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    onKeyDown={handleCreateDescriptionKeyDown}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="modal-create-status"
                      className={fieldLabelClass}
                    >
                      Статус
                    </label>
                    <select
                      id="modal-create-status"
                      className={fieldSelectClass}
                      value={createStatus}
                      onChange={(event) => {
                        const v = event.target
                          .value as (typeof TASK_STATUSES)[number];
                        setCreateStatus(v);
                        if (v === "backlog") setCreateRecurrenceDays("");
                      }}
                    >
                      {TASK_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {COLUMN_LABELS[s]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="modal-create-due"
                      className={fieldLabelClass}
                    >
                      Дедлайн
                    </label>
                    <input
                      id="modal-create-due"
                      type="datetime-local"
                      className={fieldInputClass}
                      value={createDueDate}
                      onChange={(event) =>
                        setCreateDueDate(event.target.value)
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="modal-create-event"
                      className={fieldLabelClass}
                    >
                      Дата и время события
                    </label>
                    <input
                      id="modal-create-event"
                      type="datetime-local"
                      className={fieldInputClass}
                      value={createEventAt}
                      onChange={(event) =>
                        setCreateEventAt(event.target.value)
                      }
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="modal-create-priority"
                      className={fieldLabelClass}
                    >
                      Приоритет
                    </label>
                    <select
                      id="modal-create-priority"
                      className={fieldSelectClass}
                      value={createPriority}
                      onChange={(event) =>
                        setCreatePriority(Number(event.target.value))
                      }
                    >
                      {TASK_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="modal-create-effort"
                      className={fieldLabelClass}
                    >
                      Объем
                    </label>
                    <select
                      id="modal-create-effort"
                      className={fieldSelectClass}
                      value={createEffort}
                      onChange={(event) =>
                        setCreateEffort(Number(event.target.value))
                      }
                    >
                      {TASK_EFFORTS.map((e) => (
                        <option key={e} value={e}>
                          {e}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="modal-create-assignee"
                      className={fieldLabelClass}
                    >
                      Исполнитель
                    </label>
                    <select
                      id="modal-create-assignee"
                      className={fieldSelectClass}
                      value={createAssigneeId}
                      onChange={(event) =>
                        setCreateAssigneeId(event.target.value)
                      }
                    >
                      <option value="">Не назначено</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.login}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        className="shrink-0 rounded border-slate-300"
                        checked={createIsPrivate}
                        onChange={(event) =>
                          setCreateIsPrivate(event.target.checked)
                        }
                      />
                      Личная задача
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="modal-create-recurrence"
                      className={fieldLabelClass}
                    >
                      Повторять каждые N дней
                    </label>
                    <input
                      id="modal-create-recurrence"
                      type="number"
                      min={1}
                      step={1}
                      placeholder="не повторять"
                      className={fieldInputClass}
                      disabled={createStatus === "backlog"}
                      value={createRecurrenceDays}
                      onChange={(event) =>
                        setCreateRecurrenceDays(event.target.value)
                      }
                    />
                  </div>
                </div>
                <div className={modalFooterClass}>
                  <button
                    type="button"
                    className={btnModalGhostClass}
                    onClick={() => closeCreateModal()}
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className={btnPrimaryClass}
                  >
                    Создать
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )
      : null}

    {selectedTask
      ? createPortal(
          <div
            className={cx(taskModalOverlayClass, taskModalOverlayMobileClass)}
            style={{ opacity: isTaskModalEntered ? 1 : 0 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-modal-title"
            onClick={() => closeTaskModal()}
          >
            <div
              className={cx(taskModalCardClass, taskModalCardMobileClass)}
              style={{
                opacity: isTaskModalEntered ? 1 : 0,
                transform: isMobileViewport
                  ? undefined
                  : isTaskModalEntered
                    ? "scale(1)"
                    : "scale(0.96)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="absolute right-5 top-5 inline-flex size-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Закрыть"
                onClick={() => closeTaskModal()}
              >
                <X className="size-5" strokeWidth={1.75} aria-hidden />
              </button>
              {!isModalEditing ? (
                <>
                  <h2
                    id="task-modal-title"
                    className="max-w-[calc(100%-2.5rem)] break-words pr-8 text-xl font-semibold text-slate-900 [overflow-wrap:anywhere]"
                  >
                    {selectedTask.title}
                  </h2>
                  {selectedTask.isPrivate ? (
                    <p className="mt-2">
                      <span className={privateTaskBadgeClass}>
                        Личная задача
                      </span>
                    </p>
                  ) : null}
                  {isTaskOverdue(selectedTask) ? (
                    <p className="mt-2 text-sm font-medium text-red-600">
                      ⏳ Просрочено
                    </p>
                  ) : null}
                  <dl className="mt-6 space-y-3 text-sm">
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      <dt className="text-slate-500">Статус</dt>
                      <dd className="font-medium text-slate-900">
                        {TASK_STATUSES.includes(
                          selectedTask.status as (typeof TASK_STATUSES)[number],
                        )
                          ? COLUMN_LABELS[
                              selectedTask.status as (typeof TASK_STATUSES)[number]
                            ]
                          : selectedTask.status}
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      <dt className="text-slate-500">Приоритет</dt>
                      <dd
                        className={cx(
                          "font-medium",
                          priorityPreviewTextClass(selectedTask.priority),
                        )}
                      >
                        {typeof selectedTask.priority === "number"
                          ? selectedTask.priority
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      <dt className="text-slate-500">Объем</dt>
                      <dd className="font-medium text-slate-900">
                        {typeof selectedTask.effort === "number"
                          ? selectedTask.effort
                          : "—"}
                      </dd>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <dt className="text-slate-500">Исполнитель</dt>
                      <dd className="flex max-w-full flex-wrap items-center gap-2 break-words font-medium text-slate-900 [overflow-wrap:anywhere]">
                        <UserColorSwatch user={selectedTask.assignee} />
                        {selectedTask.assignee?.login ?? "—"}
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      <dt className="text-slate-500">Постановщик</dt>
                      <dd className="max-w-full break-words font-medium text-slate-900 [overflow-wrap:anywhere]">
                        {selectedTask.createdBy?.login ?? "—"}
                      </dd>
                    </div>
                    {selectedTask.recurrenceActive &&
                    typeof selectedTask.recurrenceIntervalDays === "number" &&
                    selectedTask.recurrenceIntervalDays > 0 ? (
                      <div className="flex flex-wrap gap-x-2 gap-y-1">
                        <dt className="text-slate-500">Повторение</dt>
                        <dd className="font-medium text-slate-900">
                          Повторяется каждые{" "}
                          {selectedTask.recurrenceIntervalDays} дней
                        </dd>
                      </div>
                    ) : null}
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      <dt className="text-slate-500">Дедлайн</dt>
                      <dd
                        className={cx(
                          "font-medium",
                          isTaskOverdue(selectedTask)
                            ? "text-red-600"
                            : "text-slate-900",
                        )}
                      >
                        {formatTaskDueDate(selectedTask.dueDate) ?? "—"}
                        {isTaskOverdue(selectedTask) ? " ⏳" : ""}
                      </dd>
                    </div>
                    {selectedTask.eventAt ? (
                      <div className="flex flex-wrap gap-x-2 gap-y-1">
                        <dt className="text-slate-500">Событие</dt>
                        <dd className="font-medium text-sky-700">
                          {formatTaskEventAt(selectedTask.eventAt) ?? "—"}
                        </dd>
                      </div>
                    ) : null}
                    <div>
                      <dt className="text-slate-500">Описание</dt>
                      <dd className="mt-1 max-w-full whitespace-pre-wrap break-words font-medium leading-relaxed text-slate-900 [overflow-wrap:anywhere]">
                        {selectedTask.description?.trim()
                          ? renderDescriptionWithLinks(selectedTask.description)
                          : "—"}
                      </dd>
                    </div>
                  </dl>
                </>
              ) : (
                <>
                  <h2
                    id="task-modal-title"
                    className="max-w-[calc(100%-2.5rem)] break-words pr-8 text-xl font-semibold text-slate-900 [overflow-wrap:anywhere]"
                  >
                    Редактирование
                  </h2>
                  <div className="mt-3 space-y-3">
                    <div>
                      <label
                        htmlFor="modal-edit-title"
                        className={fieldLabelClass}
                      >
                        Title
                      </label>
                      <input
                        id="modal-edit-title"
                        className={fieldInputClass}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="modal-edit-description"
                        className={fieldLabelClass}
                      >
                        Description
                      </label>
                      <textarea
                        id="modal-edit-description"
                        className={cx(fieldInputClass, "min-h-[72px] resize-y")}
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="modal-edit-status"
                          className={fieldLabelClass}
                        >
                          Статус
                        </label>
                        <select
                          id="modal-edit-status"
                          className={fieldSelectClass}
                          value={editStatus}
                          onChange={(e) => {
                            const v = e.target.value;
                            setEditStatus(v);
                            if (v === "backlog") setEditRecurrenceDays("");
                          }}
                        >
                          {TASK_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {COLUMN_LABELS[s]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="modal-edit-due"
                          className={fieldLabelClass}
                        >
                          Дедлайн
                        </label>
                        <input
                          id="modal-edit-due"
                          type="datetime-local"
                          className={fieldInputClass}
                          value={editDueDate}
                          onChange={(e) => setEditDueDate(e.target.value)}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="modal-edit-event"
                          className={fieldLabelClass}
                        >
                          Дата и время события
                        </label>
                        <input
                          id="modal-edit-event"
                          type="datetime-local"
                          className={fieldInputClass}
                          value={editEventAt}
                          onChange={(e) => setEditEventAt(e.target.value)}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="modal-edit-priority"
                          className={fieldLabelClass}
                        >
                          Приоритет
                        </label>
                        <select
                          id="modal-edit-priority"
                          className={fieldSelectClass}
                          value={editPriority}
                          onChange={(e) =>
                            setEditPriority(Number(e.target.value))
                          }
                        >
                          {TASK_PRIORITIES.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="modal-edit-effort"
                          className={fieldLabelClass}
                        >
                          Объем
                        </label>
                        <select
                          id="modal-edit-effort"
                          className={fieldSelectClass}
                          value={editEffort}
                          onChange={(e) =>
                            setEditEffort(Number(e.target.value))
                          }
                        >
                          {TASK_EFFORTS.map((eff) => (
                            <option key={eff} value={eff}>
                              {eff}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="modal-edit-assignee"
                          className={fieldLabelClass}
                        >
                          Исполнитель
                        </label>
                        <select
                          id="modal-edit-assignee"
                          className={fieldSelectClass}
                          value={editAssigneeId}
                          onChange={(e) => setEditAssigneeId(e.target.value)}
                        >
                          <option value="">Не назначено</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.login}
                            </option>
                          ))}
                        </select>
                      </div>
                      {selectedTask &&
                      (isAdmin ||
                        taskCreatorId(selectedTask) === currentUserId) ? (
                        <div className="sm:col-span-2">
                          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              className="shrink-0 rounded border-slate-300"
                              checked={editIsPrivate}
                              onChange={(event) =>
                                setEditIsPrivate(event.target.checked)
                              }
                            />
                            Личная задача
                          </label>
                        </div>
                      ) : null}
                      <div className="sm:col-span-2">
                        <label
                          htmlFor="modal-edit-recurrence"
                          className={fieldLabelClass}
                        >
                          Повторять каждые N дней
                        </label>
                        <input
                          id="modal-edit-recurrence"
                          type="number"
                          min={1}
                          step={1}
                          placeholder="не повторять"
                          className={fieldInputClass}
                          disabled={editStatus === "backlog"}
                          value={editRecurrenceDays}
                          onChange={(e) =>
                            setEditRecurrenceDays(e.target.value)
                          }
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
              <TaskModalCommentsSection
                comments={modalTaskComments}
                loading={modalCommentsLoading}
                error={modalCommentError}
                draft={modalCommentDraft}
                onDraftChange={setModalCommentDraft}
                sending={modalCommentSending}
                onSubmit={() => void handleSubmitTaskComment()}
              />
              {!isModalEditing ? (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={btnDangerClass}
                      onClick={() => void handleDeleteTask()}
                    >
                      Удалить
                    </button>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    {selectedTask.recurrenceActive ? (
                      <button
                        type="button"
                        className={btnModalGhostClass}
                        onClick={() => void handleStopRecurrence()}
                      >
                        Остановить повторение
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={btnModalGhostClass}
                      onClick={() => beginModalEdit()}
                    >
                      Редактировать
                    </button>
                    <button
                      type="button"
                      className={btnModalGhostClass}
                      onClick={() => closeTaskModal()}
                    >
                      Закрыть
                    </button>
                  </div>
                </div>
              ) : (
                <div className={modalFooterClass}>
                  <button
                    type="button"
                    className={btnModalGhostClass}
                    onClick={() => cancelModalEdit()}
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    className={btnPrimaryClass}
                    onClick={() => void handleSaveEdit()}
                  >
                    Сохранить
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body,
        )
      : null}

    {mobileStatusMenuTaskId && isMobileViewport
      ? createPortal(
          <div
            className={mobileStatusSheetRootClass}
            role="presentation"
            onClick={() => closeMobileStatusSheet()}
          >
            <div
              className={mobileStatusSheetPanelClass}
              role="dialog"
              aria-modal="true"
              aria-labelledby="mobile-status-sheet-title"
              onClick={(e) => e.stopPropagation()}
            >
              <h2
                id="mobile-status-sheet-title"
                className={mobileStatusSheetTitleClass}
              >
                Изменить статус
              </h2>
              <div className="mt-4 flex flex-1 flex-col gap-2 overflow-y-auto">
                {TASK_STATUSES.map((status) => {
                  const sheetTask = tasks.find(
                    (t) => t.id === mobileStatusMenuTaskId,
                  );
                  return (
                    <button
                      key={status}
                      type="button"
                      className={mobileStatusSheetOptionClass}
                      disabled={sheetTask?.status === status}
                      onClick={() => {
                        const taskId = mobileStatusMenuTaskId;
                        closeMobileStatusSheet();
                        void handleStatusChange(taskId, status);
                      }}
                    >
                      {COLUMN_LABELS[status]}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={mobileStatusSheetCancelClass}
                  onClick={() => closeMobileStatusSheet()}
                >
                  Отмена
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null}

    {isMobileViewport
      ? createPortal(
          <nav className={mobileBottomBarClass} aria-label="Основная навигация">
            <button
              type="button"
              className={cx(
                mobileBottomBarBtnClass,
                tasksViewTab === "board" &&
                  !isChatOpen &&
                  !isStatsExpanded &&
                  mobileBottomBarBtnActiveClass,
              )}
              aria-current={
                tasksViewTab === "board" && !isChatOpen ? "page" : undefined
              }
              onClick={() => {
                setTasksViewTab("board");
                setIsStatsExpanded(false);
                setIsChatOpen(false);
              }}
            >
              <LayoutGrid className="size-5" strokeWidth={1.75} aria-hidden />
              Доска
            </button>
            <button
              type="button"
              className={cx(
                mobileBottomBarBtnClass,
                tasksViewTab === "calendar" &&
                  !isChatOpen &&
                  mobileBottomBarBtnActiveClass,
              )}
              aria-current={
                tasksViewTab === "calendar" && !isChatOpen ? "page" : undefined
              }
              onClick={() => {
                setTasksViewTab("calendar");
                setIsStatsExpanded(false);
                setIsChatOpen(false);
              }}
            >
              <Calendar className="size-5" strokeWidth={1.75} aria-hidden />
              Календарь
            </button>
            <button
              type="button"
              className={cx(
                mobileBottomBarBtnClass,
                isChatOpen && mobileBottomBarBtnActiveClass,
              )}
              aria-expanded={isChatOpen}
              onClick={() => setIsChatOpen(true)}
            >
              <MessageCircle className="size-5" strokeWidth={1.75} aria-hidden />
              Чат
            </button>
          </nav>,
          document.body,
        )
      : null}

      <TasksChatPanel
        mobileOpen={isChatOpen}
        onMobileOpenChange={setIsChatOpen}
      />
    </>
  );
}
