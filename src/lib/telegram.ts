import TelegramBot from "node-telegram-bot-api";
import { prisma } from "@/lib/prisma";
import { nextSortOrderForStatus } from "@/lib/task-sort-order";
import { mondayDateFromKey, utcMondayKeyContaining } from "@/lib/week";

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();

const TASK_COMMAND_EMPTY_HINT =
  "Напишите задачу. Например: /task @Наташа Купить призы";
const TASK_COMMAND_NOT_LINKED =
  "Сначала привяжите Telegram к аккаунту.";

type TelegramGlobal = typeof globalThis & {
  __quizheroesTelegramBot?: TelegramBot | null;
};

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
    const bot = new TelegramBot(token, { polling: true });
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
    g.__quizheroesTelegramBot = bot;
    return bot;
  } catch {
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
