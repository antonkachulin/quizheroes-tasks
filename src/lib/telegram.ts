import TelegramBot from "node-telegram-bot-api";
import { prisma } from "@/lib/prisma";
import { nextSortOrderForStatus } from "@/lib/task-sort-order";
import { mondayDateFromKey, utcMondayKeyContaining } from "@/lib/week";

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();

const TASK_COMMAND_EMPTY_HINT =
  "Напишите задачу. Например: /task @Наташа Купить призы";
const TASK_COMMAND_NOT_LINKED =
  "Сначала привяжите Telegram к аккаунту.";

const WATCHDOG_INTERVAL_MS = 60_000;
/** Healthy getUpdates completes within ~timeout(10s)+interval; longer means hung. */
const POLLING_HANG_MS = 2 * 60_000;
const RESTART_DELAY_MS = 3_000;
const ERROR_RETRY_DELAY_MS = 5_000;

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

type TelegramGlobal = typeof globalThis & {
  __quizheroesTelegramBot?: TelegramBot | null;
  __quizheroesTelegramPolling?: PollingControl;
  __quizheroesTelegramWatchdogStarted?: boolean;
};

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
  assigneeLogin: string | null;
} {
  const trimmed = payload.trim();
  if (!trimmed.startsWith("@")) {
    return { title: trimmed, assigneeLogin: null };
  }

  const mentionMatch = trimmed.match(/^@(\S+)(?:\s+(.*))?$/);
  if (!mentionMatch) {
    return { title: "", assigneeLogin: null };
  }

  return {
    assigneeLogin: mentionMatch[1],
    title: (mentionMatch[2] ?? "").trim(),
  };
}

async function handleTaskCommand(
  bot: TelegramBot,
  chatId: number,
  payload: string,
): Promise<void> {
  const author = await prisma.user.findFirst({
    where: { telegramChatId: String(chatId) },
  });

  if (!author) {
    void bot.sendMessage(chatId, TASK_COMMAND_NOT_LINKED);
    return;
  }

  const { title, assigneeLogin } = parseTaskCommandPayload(payload);

  let assigneeId = author.id;
  let assigneeDisplayLogin = author.login;

  if (assigneeLogin !== null) {
    const assignee = await prisma.user.findUnique({
      where: { login: assigneeLogin },
    });
    if (!assignee) {
      void bot.sendMessage(chatId, `Пользователь не найден: ${assigneeLogin}`);
      return;
    }
    assigneeId = assignee.id;
    assigneeDisplayLogin = assignee.login;
  }

  if (!title) {
    void bot.sendMessage(chatId, TASK_COMMAND_EMPTY_HINT);
    return;
  }

  const weekStart = mondayDateFromKey(utcMondayKeyContaining(new Date()));
  const sortOrder = await nextSortOrderForStatus("week");

  try {
    await prisma.task.create({
      data: {
        title,
        description: "",
        status: "week",
        sortOrder,
        isPrivate: false,
        priority: 3,
        effort: 3,
        weekStart,
        userId: author.id,
        createdById: author.id,
        assigneeId,
      },
    });
  } catch {
    void bot.sendMessage(chatId, "Не удалось создать задачу.");
    return;
  }

  try {
    const { notifyTaskCreatedTelegram } = await import("@/lib/task-telegram-notify");
    await notifyTaskCreatedTelegram({
      assigneeId,
      creatorId: author.id,
      title,
      description: "",
      isPrivate: false,
    });
  } catch {
    /* notification optional */
  }

  void bot.sendMessage(
    chatId,
    `✅ Задача создана: ${title}\nИсполнитель: ${assigneeDisplayLogin}`,
  );
}

function getOrCreateTelegramBot(): TelegramBot | null {
  if (!token) {
    return null;
  }

  const g = globalThis as TelegramGlobal;

  if (g.__quizheroesTelegramBot !== undefined) {
    return g.__quizheroesTelegramBot;
  }

  try {
    const bot = new TelegramBot(token, { polling: false });
    const control = getPollingControl();

    bot.onText(/\/start/, (msg) => {
      void bot.sendMessage(msg.chat.id, "QuizHeroes Tasks Bot подключен.");
    });
    bot.onText(/^(\d{6})$/, async (msg, match) => {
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
    bot.onText(/^\/task(?:@\S+)?(?:\s+(.+))?$/, (msg, match) => {
      const payload = match?.[1]?.trim() ?? "";
      void handleTaskCommand(bot, msg.chat.id, payload);
    });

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
