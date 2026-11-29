import { randomBytes } from "node:crypto";
import TelegramBot from "node-telegram-bot-api";
import { prisma } from "@/lib/prisma";
import { nextSortOrderForStatus } from "@/lib/task-sort-order";
import { mondayDateFromKey, utcMondayKeyContaining } from "@/lib/week";

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();

const TASK_COMMAND_EMPTY_HINT =
  "Напишите задачу. Например: /task @Наташа Купить призы";
const TASK_COMMAND_NOT_LINKED =
  "Сначала привяжите Telegram к аккаунту.";
const TASK_ASSIGNEE_EXPIRED =
  "Время выбора исполнителя истекло. Отправьте /task ещё раз.";
const TASK_ASSIGNEE_DONE =
  "Действие уже завершено или устарело.";
const TASK_ASSIGNEE_FORBIDDEN = "Это не ваша команда.";
const TASK_PENDING_TTL_MS = 15 * 60_000;

const WATCHDOG_INTERVAL_MS = 60_000;
/** Healthy getUpdates completes within ~timeout(10s)+interval; longer means hung. */
const POLLING_HANG_MS = 2 * 60_000;
const RESTART_DELAY_MS = 3_000;
const ERROR_RETRY_DELAY_MS = 5_000;

/** Yellow warning when last successful long poll is older than this. */
const POLLING_STALE_MS = POLLING_HANG_MS;

type PollingControl = {
  /** Last time we considered polling healthy (start/restart or successful getUpdates). */
  lastSuccessfulPollAt: number;
  restarting: boolean;
  restartScheduled: boolean;
  lastError: string | null;
};

type TelegramBotPollingInternals = {
  _polling?: { _lastUpdate?: number };
};

type PendingTelegramTask = {
  id: string;
  creatorUserId: string;
  chatId: number;
  telegramUserId: number;
  title: string;
  description: string;
  createdAt: number;
  /** Once claimed, further callbacks are rejected (duplicate protection). */
  status: "pending" | "claimed";
};

type TelegramGlobal = typeof globalThis & {
  __quizheroesTelegramBot?: TelegramBot | null;
  __quizheroesTelegramPolling?: PollingControl;
  __quizheroesTelegramWatchdogStarted?: boolean;
  __quizheroesTelegramPendingTasks?: Map<string, PendingTelegramTask>;
};

function getPendingTelegramTasks(): Map<string, PendingTelegramTask> {
  const g = globalThis as TelegramGlobal;
  if (!g.__quizheroesTelegramPendingTasks) {
    g.__quizheroesTelegramPendingTasks = new Map();
  }
  return g.__quizheroesTelegramPendingTasks;
}

function purgeExpiredPendingTasks(now = Date.now()): void {
  const store = getPendingTelegramTasks();
  for (const [id, pending] of store) {
    if (now - pending.createdAt >= TASK_PENDING_TTL_MS) {
      store.delete(id);
    }
  }
}

function createPendingTelegramTask(input: {
  creatorUserId: string;
  chatId: number;
  telegramUserId: number;
  title: string;
  description: string;
}): PendingTelegramTask {
  purgeExpiredPendingTasks();
  const store = getPendingTelegramTasks();
  const pending: PendingTelegramTask = {
    id: randomBytes(6).toString("base64url"),
    creatorUserId: input.creatorUserId,
    chatId: input.chatId,
    telegramUserId: input.telegramUserId,
    title: input.title,
    description: input.description,
    createdAt: Date.now(),
    status: "pending",
  };
  store.set(pending.id, pending);
  return pending;
}

/** Atomically claim pending task for processing (duplicate-safe). */
function claimPendingTelegramTask(
  id: string,
):
  | { ok: true; pending: PendingTelegramTask }
  | { ok: false; reason: "missing" | "expired" | "done" } {
  purgeExpiredPendingTasks();
  const store = getPendingTelegramTasks();
  const pending = store.get(id);
  if (!pending) {
    return { ok: false, reason: "missing" };
  }
  if (Date.now() - pending.createdAt >= TASK_PENDING_TTL_MS) {
    store.delete(id);
    return { ok: false, reason: "expired" };
  }
  if (pending.status !== "pending") {
    return { ok: false, reason: "done" };
  }
  pending.status = "claimed";
  return { ok: true, pending };
}

function deletePendingTelegramTask(id: string): void {
  getPendingTelegramTasks().delete(id);
}

function getPollingControl(): PollingControl {
  const g = globalThis as TelegramGlobal;
  if (!g.__quizheroesTelegramPolling) {
    g.__quizheroesTelegramPolling = {
      lastSuccessfulPollAt: Date.now(),
      restarting: false,
      restartScheduled: false,
      lastError: null,
    };
  }
  return g.__quizheroesTelegramPolling;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Internal timestamp updated by node-telegram-bot-api on each successful getUpdates. */
function getLibraryLastPollAt(bot: TelegramBot): number | null {
  const last = (bot as TelegramBot & TelegramBotPollingInternals)._polling
    ?._lastUpdate;
  return typeof last === "number" && last > 0 ? last : null;
}

function syncSuccessfulPollAt(bot: TelegramBot, control: PollingControl): void {
  const libraryAt = getLibraryLastPollAt(bot);
  if (libraryAt != null && libraryAt > control.lastSuccessfulPollAt) {
    control.lastSuccessfulPollAt = libraryAt;
    control.lastError = null;
  }
}

function isPollingHung(bot: TelegramBot, control: PollingControl): boolean {
  if (!bot.isPolling()) {
    return false;
  }
  syncSuccessfulPollAt(bot, control);
  return Date.now() - control.lastSuccessfulPollAt >= POLLING_HANG_MS;
}

async function startPollingOnce(
  bot: TelegramBot,
  control: PollingControl,
): Promise<void> {
  if (bot.isPolling()) {
    return;
  }
  await bot.startPolling({ restart: false });
  control.lastSuccessfulPollAt = Date.now();
  control.lastError = null;
  console.log("TELEGRAM_POLLING_STARTED");
}

async function safeRestartPolling(
  bot: TelegramBot,
  control: PollingControl,
  reason: string,
): Promise<void> {
  if (control.restarting) {
    return;
  }
  control.restarting = true;
  console.log("TELEGRAM_POLLING_RESTARTING", reason);

  try {
    try {
      await bot.stopPolling({ cancel: true, reason: `restart:${reason}` });
      console.log("TELEGRAM_POLLING_STOPPED", reason);
    } catch (err) {
      console.error("TELEGRAM_POLLING_ERROR", "stopPolling", err);
    }

    await sleep(RESTART_DELAY_MS);

    if (bot.isPolling()) {
      try {
        await bot.stopPolling({ cancel: true, reason: "restart:already-running" });
      } catch (err) {
        console.error("TELEGRAM_POLLING_ERROR", "stopPolling-before-start", err);
      }
      await sleep(RESTART_DELAY_MS);
    }

    await bot.startPolling({ restart: false });
    control.lastSuccessfulPollAt = Date.now();
    control.lastError = null;
    console.log("TELEGRAM_POLLING_RESTARTED", reason);
  } catch (err) {
    control.lastError =
      err instanceof Error ? err.message : String(err);
    console.error("TELEGRAM_POLLING_ERROR", "restart", err);
    schedulePollingRestart(bot, control, "restart_failed");
  } finally {
    control.restarting = false;
  }
}

function schedulePollingRestart(
  bot: TelegramBot,
  control: PollingControl,
  reason: string,
  delayMs = ERROR_RETRY_DELAY_MS,
): void {
  if (control.restarting || control.restartScheduled) {
    return;
  }
  control.restartScheduled = true;
  setTimeout(() => {
    control.restartScheduled = false;
    void safeRestartPolling(bot, control, reason).catch((err) => {
      console.error("TELEGRAM_POLLING_ERROR", "scheduled_restart", err);
    });
  }, delayMs);
}

function ensurePollingWatchdog(
  bot: TelegramBot,
  control: PollingControl,
): void {
  const g = globalThis as TelegramGlobal;
  if (g.__quizheroesTelegramWatchdogStarted) {
    return;
  }
  g.__quizheroesTelegramWatchdogStarted = true;

  setInterval(() => {
    try {
      if (control.restarting || control.restartScheduled) {
        return;
      }

      syncSuccessfulPollAt(bot, control);

      const notPolling = !bot.isPolling();
      const hasError = control.lastError != null;
      const hung = isPollingHung(bot, control);

      if (!notPolling && !hasError && !hung) {
        return;
      }

      const reason = notPolling
        ? "not_polling"
        : hasError
          ? "error"
          : "hung";
      void safeRestartPolling(bot, control, reason).catch((err) => {
        console.error("TELEGRAM_POLLING_ERROR", "watchdog", err);
      });
    } catch (err) {
      console.error("TELEGRAM_POLLING_ERROR", "watchdog", err);
    }
  }, WATCHDOG_INTERVAL_MS);
}

function attachPollingLifecycleHandlers(
  bot: TelegramBot,
  control: PollingControl,
): void {
  bot.on("message", () => {
    console.log("TELEGRAM_UPDATE_RECEIVED");
  });

  bot.on("polling_error", (error) => {
    control.lastError =
      error instanceof Error ? error.message : String(error);
    console.error("TELEGRAM_POLLING_ERROR", "polling_error", error);
    schedulePollingRestart(bot, control, "polling_error");
  });

  bot.on("webhook_error", (error) => {
    control.lastError =
      error instanceof Error ? error.message : String(error);
    console.error("TELEGRAM_POLLING_ERROR", "webhook_error", error);
    schedulePollingRestart(bot, control, "webhook_error");
  });

  bot.on("error", (error) => {
    control.lastError =
      error instanceof Error ? error.message : String(error);
    console.error("TELEGRAM_POLLING_ERROR", "error", error);
    schedulePollingRestart(bot, control, "error");
  });
}

function parseTaskCommandPayload(payload: string): {
  title: string;
} {
  const trimmed = payload.trim();
  if (!trimmed.startsWith("@")) {
    return { title: trimmed };
  }

  const mentionMatch = trimmed.match(/^@(\S+)(?:\s+(.*))?$/);
  if (!mentionMatch) {
    return { title: "" };
  }

  // @login в тексте остаётся совместимым с подсказкой: берём только title после mention.
  return {
    title: (mentionMatch[2] ?? "").trim(),
  };
}

async function listAssignableUsers(): Promise<
  Array<{ id: string; login: string }>
> {
  // Тот же список, что GET /api/users: все пользователи User, без отдельного active.
  return prisma.user.findMany({
    select: { id: true, login: true },
    orderBy: { login: "asc" },
  });
}

function buildAssigneeKeyboard(
  pendingId: string,
  users: Array<{ id: string; login: string }>,
): TelegramBot.InlineKeyboardMarkup {
  const rows: TelegramBot.InlineKeyboardButton[][] = [
    [{ text: "Мне", callback_data: `tm:${pendingId}` }],
  ];
  for (const user of users) {
    rows.push([
      {
        text: user.login,
        callback_data: `ta:${pendingId}:${user.id}`,
      },
    ]);
  }
  rows.push([{ text: "Отмена", callback_data: `tc:${pendingId}` }]);
  return { inline_keyboard: rows };
}

async function createTelegramTask(params: {
  creatorUserId: string;
  assigneeId: string;
  title: string;
  description: string;
}): Promise<{ ok: true } | { ok: false }> {
  const weekStart = mondayDateFromKey(utcMondayKeyContaining(new Date()));
  const sortOrder = await nextSortOrderForStatus("week");

  try {
    await prisma.task.create({
      data: {
        title: params.title,
        description: params.description,
        status: "week",
        sortOrder,
        isPrivate: false,
        priority: 3,
        effort: 3,
        weekStart,
        userId: params.creatorUserId,
        createdById: params.creatorUserId,
        assigneeId: params.assigneeId,
      },
    });
  } catch {
    return { ok: false };
  }

  try {
    const { notifyTaskCreatedTelegram } = await import(
      "@/lib/task-telegram-notify"
    );
    // Автору уже уйдёт ✅ через editMessage — не дублируем «Вы поставили задачу».
    await notifyTaskCreatedTelegram({
      assigneeId: params.assigneeId,
      creatorId: params.creatorUserId,
      title: params.title,
      description: params.description,
      isPrivate: false,
      notifyCreator: false,
    });
  } catch {
    /* notification optional */
  }

  return { ok: true };
}

function formatUptime(uptimeSeconds: number): string {
  const total = Math.max(0, Math.floor(uptimeSeconds));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}д`);
  if (days > 0 || hours > 0) parts.push(`${hours}ч`);
  parts.push(`${minutes}м`);
  return parts.join(" ");
}

function formatAgo(elapsedMs: number): string {
  const sec = Math.max(0, Math.floor(elapsedMs / 1000));
  if (sec < 60) return `${sec} сек назад`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const hours = Math.floor(min / 60);
  if (hours < 48) return `${hours} ч назад`;
  const days = Math.floor(hours / 24);
  return `${days} д назад`;
}

function formatCheckTime(date: Date): string {
  return date.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function resolveAppVersion(): string {
  const fromEnv = process.env.APP_VERSION?.trim();
  if (fromEnv) return fromEnv;
  return "не указана";
}

async function checkPostgresHealthy(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

function buildHealthMessage(
  bot: TelegramBot,
  postgresOk: boolean,
): string {
  const control = getPollingControl();
  syncSuccessfulPollAt(bot, control);

  const pollingActive = bot.isPolling();
  const agoMs = Date.now() - control.lastSuccessfulPollAt;
  const pollingStale = agoMs >= POLLING_STALE_MS;
  const rssMb = Math.round(process.memoryUsage().rss / (1024 * 1024));

  const lines = [
    "🟢 QuizHeroes Tasks",
    "",
    "🟢 Приложение: работает",
    postgresOk ? "🟢 PostgreSQL: OK" : "🔴 PostgreSQL: ошибка",
    pollingActive
      ? "🟢 Telegram polling: активен"
      : "🔴 Telegram polling: остановлен",
    "",
    `⏱ Uptime: ${formatUptime(process.uptime())}`,
    `${pollingStale ? "🟡" : "📨"} Последний polling: ${formatAgo(agoMs)}`,
    `💾 RAM процесса: ${rssMb} MB`,
    `📦 Версия: ${resolveAppVersion()}`,
  ];

  if (control.lastError) {
    lines.push(`⚠️ Последняя ошибка polling: ${control.lastError}`);
  }

  lines.push("", `Время проверки: ${formatCheckTime(new Date())}`);
  return lines.join("\n");
}

async function handleHealthCommand(
  bot: TelegramBot,
  chatId: number,
): Promise<void> {
  let linkedUser: { id: string } | null = null;
  let userLookupFailed = false;

  try {
    linkedUser = await prisma.user.findFirst({
      where: { telegramChatId: String(chatId) },
      select: { id: true },
    });
  } catch {
    userLookupFailed = true;
  }

  if (!userLookupFailed && !linkedUser) {
    void bot.sendMessage(chatId, TASK_COMMAND_NOT_LINKED);
    return;
  }

  const postgresOk = userLookupFailed
    ? false
    : await checkPostgresHealthy();

  void bot.sendMessage(chatId, buildHealthMessage(bot, postgresOk));
}

async function handleTaskCommand(
  bot: TelegramBot,
  msg: TelegramBot.Message,
  payload: string,
): Promise<void> {
  const chatId = msg.chat.id;
  const telegramUserId = msg.from?.id;
  if (telegramUserId == null) {
    void bot.sendMessage(chatId, "Не удалось определить отправителя.");
    return;
  }

  const author = await prisma.user.findFirst({
    where: { telegramChatId: String(chatId) },
  });

  if (!author) {
    void bot.sendMessage(chatId, TASK_COMMAND_NOT_LINKED);
    return;
  }

  const { title } = parseTaskCommandPayload(payload);
  if (!title) {
    void bot.sendMessage(chatId, TASK_COMMAND_EMPTY_HINT);
    return;
  }

  const users = await listAssignableUsers();
  const pending = createPendingTelegramTask({
    creatorUserId: author.id,
    chatId,
    telegramUserId,
    title,
    description: "",
  });

  void bot.sendMessage(
    chatId,
    `Новая задача:\n${title}\n\nКому поставить?`,
    {
      reply_markup: buildAssigneeKeyboard(pending.id, users),
    },
  );
}

async function editCallbackMessage(
  bot: TelegramBot,
  query: TelegramBot.CallbackQuery,
  text: string,
): Promise<void> {
  const chatId = query.message?.chat.id;
  const messageId = query.message?.message_id;
  if (chatId == null || messageId == null) {
    void bot.sendMessage(query.from.id, text);
    return;
  }
  try {
    await bot.editMessageText(text, {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: [] },
    });
  } catch {
    try {
      await bot.editMessageReplyMarkup(
        { inline_keyboard: [] },
        { chat_id: chatId, message_id: messageId },
      );
    } catch {
      /* ignore */
    }
    void bot.sendMessage(chatId, text);
  }
}

async function handleTaskAssigneeCallback(
  bot: TelegramBot,
  query: TelegramBot.CallbackQuery,
): Promise<void> {
  const data = query.data?.trim() ?? "";
  if (
    !data.startsWith("tm:") &&
    !data.startsWith("ta:") &&
    !data.startsWith("tc:")
  ) {
    return;
  }

  const answer = async (text?: string) => {
    try {
      await bot.answerCallbackQuery(query.id, text ? { text } : {});
    } catch {
      /* ignore */
    }
  };

  let action: "me" | "assignee" | "cancel";
  let pendingId: string;
  let assigneeIdFromData: string | null = null;

  if (data.startsWith("tc:")) {
    action = "cancel";
    pendingId = data.slice(3);
  } else if (data.startsWith("tm:")) {
    action = "me";
    pendingId = data.slice(3);
  } else {
    action = "assignee";
    const rest = data.slice(3);
    const sep = rest.indexOf(":");
    if (sep <= 0) {
      await answer(TASK_ASSIGNEE_DONE);
      return;
    }
    pendingId = rest.slice(0, sep);
    assigneeIdFromData = rest.slice(sep + 1);
  }

  if (!pendingId) {
    await answer(TASK_ASSIGNEE_DONE);
    return;
  }

  const claimed = claimPendingTelegramTask(pendingId);
  if (!claimed.ok) {
    const text =
      claimed.reason === "expired"
        ? TASK_ASSIGNEE_EXPIRED
        : TASK_ASSIGNEE_DONE;
    await answer(text);
    await editCallbackMessage(bot, query, text);
    return;
  }

  const { pending } = claimed;

  if (query.from.id !== pending.telegramUserId) {
    // Чужой callback: вернуть pending, чтобы настоящий автор мог выбрать.
    pending.status = "pending";
    await answer(TASK_ASSIGNEE_FORBIDDEN);
    return;
  }

  if (action === "cancel") {
    deletePendingTelegramTask(pending.id);
    await answer();
    await editCallbackMessage(bot, query, "Создание задачи отменено");
    return;
  }

  let assigneeId =
    action === "me" ? pending.creatorUserId : assigneeIdFromData;
  if (!assigneeId) {
    deletePendingTelegramTask(pending.id);
    await answer("Некорректный исполнитель.");
    await editCallbackMessage(
      bot,
      query,
      "Не удалось создать задачу: некорректный исполнитель.",
    );
    return;
  }

  const assignee = await prisma.user.findUnique({
    where: { id: assigneeId },
    select: { id: true, login: true },
  });
  if (!assignee) {
    deletePendingTelegramTask(pending.id);
    await answer("Пользователь не найден.");
    await editCallbackMessage(
      bot,
      query,
      "Не удалось создать задачу: пользователь не найден.",
    );
    return;
  }

  const created = await createTelegramTask({
    creatorUserId: pending.creatorUserId,
    assigneeId: assignee.id,
    title: pending.title,
    description: pending.description,
  });

  deletePendingTelegramTask(pending.id);

  if (!created.ok) {
    await answer("Не удалось создать задачу.");
    await editCallbackMessage(bot, query, "Не удалось создать задачу.");
    return;
  }

  await answer();
  await editCallbackMessage(
    bot,
    query,
    `✅ Задача создана\nНазвание: ${pending.title}\nИсполнитель: ${assignee.login}`,
  );
}

const TASK_COMMAND_REGEXP = /^\/task(?:@\S+)?(?:\s+(.+))?$/;
const HEALTH_COMMAND_REGEXP = /^\/health(?:@\S+)?$/;
const TELEGRAM_LINK_CODE_REGEXP = /^(\d{6})$/;

/**
 * Re-bind /task + callback handlers on every module load.
 * Next.js HMR / long-lived globalThis bot otherwise keeps the OLD onText
 * closure that created tasks immediately.
 */
function bindTaskFlowHandlers(bot: TelegramBot): void {
  bot.removeTextListener(TASK_COMMAND_REGEXP);
  bot.onText(TASK_COMMAND_REGEXP, (msg, match) => {
    const payload = match?.[1]?.trim() ?? "";
    void handleTaskCommand(bot, msg, payload);
  });

  bot.removeAllListeners("callback_query");
  bot.on("callback_query", (query) => {
    void handleTaskAssigneeCallback(bot, query);
  });
}

function getOrCreateTelegramBot(): TelegramBot | null {
  if (!token) {
    return null;
  }

  const g = globalThis as TelegramGlobal;

  if (g.__quizheroesTelegramBot !== undefined) {
    if (g.__quizheroesTelegramBot) {
      bindTaskFlowHandlers(g.__quizheroesTelegramBot);
    }
    return g.__quizheroesTelegramBot;
  }

  try {
    const bot = new TelegramBot(token, { polling: false });
    const control = getPollingControl();

    bot.onText(/\/start/, (msg) => {
      void bot.sendMessage(msg.chat.id, "QuizHeroes Tasks Bot подключен.");
    });
    bot.onText(TELEGRAM_LINK_CODE_REGEXP, async (msg, match) => {
      const code = match?.[1];
      if (!code) return;
      const user = await prisma.user.findFirst({
        where: { telegramLinkCode: code },
      });
      if (!user) {
        void bot.sendMessage(msg.chat.id, "Код не найден.");
        return;
      }
      await prisma.user.update({
        where: { id: user.id },
        data: {
          telegramChatId: String(msg.chat.id),
          telegramLinkCode: null,
        },
      });
      void bot.sendMessage(msg.chat.id, "Telegram успешно привязан.");
    });
    bot.onText(HEALTH_COMMAND_REGEXP, (msg) => {
      void handleHealthCommand(bot, msg.chat.id);
    });

    bindTaskFlowHandlers(bot);

    if (process.env.TELEGRAM_POLLING_DISABLED === "true") {
      g.__quizheroesTelegramBot = bot;
      return bot;
    }

    attachPollingLifecycleHandlers(bot, control);

    void startPollingOnce(bot, control).catch((err) => {
      control.lastError =
        err instanceof Error ? err.message : String(err);
      console.error("TELEGRAM_POLLING_ERROR", "initial_start", err);
      schedulePollingRestart(bot, control, "initial_start_failed");
    });

    ensurePollingWatchdog(bot, control);

    g.__quizheroesTelegramBot = bot;
    return bot;
  } catch (err) {
    console.error("TELEGRAM_POLLING_ERROR", "init", err);
    g.__quizheroesTelegramBot = null;
    return null;
  }
}

export const telegramBot: TelegramBot | null = getOrCreateTelegramBot();

/** Telegram Bot API: сообщение не длиннее 4096 символов. */
const TELEGRAM_MESSAGE_MAX_LEN = 4096;

/** Отправка в чат; без токена / бота — no-op; ошибки API не пробрасываются. */
export async function sendTelegramChatMessage(
  chatId: string,
  text: string,
): Promise<void> {
  if (!telegramBot) return;
  const safe =
    text.length > TELEGRAM_MESSAGE_MAX_LEN
      ? `${text.slice(0, TELEGRAM_MESSAGE_MAX_LEN - 1)}…`
      : text;
  try {
    await telegramBot.sendMessage(chatId, safe);
  } catch {
    /* optional */
  }
}
