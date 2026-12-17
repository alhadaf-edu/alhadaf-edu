import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { PlatformNotification } from '@/types';

const NOTIFICATIONS_KEY = 'platform_notifications';
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '');

export async function sendPlatformAndTelegramNotification(params: {
  userId: string;
  telegramId?: number;
  title: string;
  body: string;
  link?: string;
}) {
  const { userId, telegramId, title, body, link } = params;

  try {
    const existing = await readJsonStore<PlatformNotification[]>(NOTIFICATIONS_KEY, []);
    const item: PlatformNotification = {
      id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      userId,
      title,
      body,
      link,
      read: false,
      createdAt: new Date().toISOString(),
    };
    // Keep latest 300 notifications
    await writeJsonStore(NOTIFICATIONS_KEY, [item, ...existing].slice(0, 300));
  } catch (err) {
    console.warn('Notification store warning:', err);
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (botToken && telegramId) {
    try {
      const fullUrl = link ? (link.startsWith('http') ? link : `${SITE_URL}${link}`) : `${SITE_URL}/inbox`;
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: telegramId,
          parse_mode: 'HTML',
          text: `🔔 <b>${title}</b>\n\n${body}`,
          reply_markup: {
            inline_keyboard: [[{ text: '📩 فتح البريد والإشعارات', url: fullUrl }]],
          },
        }),
        signal: AbortSignal.timeout(4000),
      });
    } catch {}
  }
}
