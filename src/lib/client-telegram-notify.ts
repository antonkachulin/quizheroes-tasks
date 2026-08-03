import { prisma } from "@/lib/prisma";
import { sendTelegramChatMessage, telegramBot } from "@/lib/telegram";

/** Broadcast to all admins with a linked Telegram chat. */
export async function notifyAdminsTelegram(
  text: string,
): Promise<{ telegramRecipients: number }> {
  if (!telegramBot) {
    return { telegramRecipients: 0 };
  }

  const admins = await prisma.user.findMany({
    where: {
      role: "admin",
      telegramChatId: { not: null },
    },
    select: { id: true, telegramChatId: true },
  });

  let sent = 0;
  for (const admin of admins) {
    const chatId = admin.telegramChatId?.trim();
    if (!chatId) continue;
    await sendTelegramChatMessage(chatId, text);
    sent += 1;
  }

  return { telegramRecipients: sent };
}
