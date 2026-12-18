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
    // Keep the latest notifications while allowing class-wide announcements.
    await writeJsonStore(NOTIFICATIONS_KEY, [item, ...existing].slice(0, 5000));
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

export async function sendPlatformAndTelegramNotifications(
  recipients: Array<{
    userId: string;
    telegramId?: number;
    title: string;
    body: string;
    link?: string;
  }>
): Promise<{ notificationCount: number; notificationFailureCount: number; telegramFailureCount: number }> {
  if (!recipients.length) {
    return { notificationCount: 0, notificationFailureCount: 0, telegramFailureCount: 0 };
  }

  const existing = await readJsonStore<PlatformNotification[]>(NOTIFICATIONS_KEY, []);
  const createdAt = new Date().toISOString();
  const notifications = recipients.map((recipient) => ({
    id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    userId: recipient.userId,
    title: recipient.title,
    body: recipient.body,
    link: recipient.link,
    read: false,
    createdAt,
  }));
  const saved = await writeJsonStore(
    NOTIFICATIONS_KEY,
    [...notifications, ...existing].slice(0, 5000)
  );
  if (!saved) throw new Error('تعذر حفظ إشعارات الحصة في صندوق الإشعارات.');

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const notificationCount = Math.min(notifications.length, 5000);
  const notificationFailureCount = notifications.length - notificationCount;
  if (!botToken) return { notificationCount, notificationFailureCount, telegramFailureCount: 0 };

  const telegramResults = await Promise.allSettled(
    recipients
      .filter((recipient) => recipient.telegramId)
      .map(async (recipient) => {
        const fullUrl = recipient.link
          ? (recipient.link.startsWith('http') ? recipient.link : `${SITE_URL}${recipient.link}`)
          : `${SITE_URL}/inbox`;
        const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: recipient.telegramId,
            text: `🔔 ${recipient.title}\n\n${recipient.body}`,
            reply_markup: {
              inline_keyboard: [[{ text: '📩 فتح البريد والإشعارات', url: fullUrl }]],
            },
          }),
          signal: AbortSignal.timeout(4000),
        });
        if (!response.ok) throw new Error(`Telegram notification failed with status ${response.status}`);
      })
  );

  const telegramFailureCount = telegramResults.filter((result) => result.status === 'rejected').length;
  if (telegramFailureCount) {
    console.error(`Telegram notifications failed for ${telegramFailureCount} of ${telegramResults.length} recipients.`);
  }
  return { notificationCount, notificationFailureCount, telegramFailureCount };
}
