import { NextRequest, NextResponse } from 'next/server';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { TelegramUser } from '@/types';
import { signTelegramLoginToken } from '@/lib/telegramAuth';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '');

async function fetchTelegramPhotoUrl(userId: number, botToken: string): Promise<string | undefined> {
  try {
    const photosRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getUserProfilePhotos?user_id=${userId}&limit=1`,
      { signal: AbortSignal.timeout(2500) }
    );
    const photosData = await photosRes.json();
    const fileId = photosData?.result?.photos?.[0]?.[0]?.file_id;
    if (!fileId) return undefined;

    const fileRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`,
      { signal: AbortSignal.timeout(2500) }
    );
    const fileData = await fileRes.json();
    const filePath = fileData?.result?.file_path;
    if (!filePath) return undefined;

    return `https://api.telegram.org/file/bot${botToken}/${filePath}`;
  } catch {
    return undefined;
  }
}

export async function POST(req: NextRequest) {
  try {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ ok: false, error: 'TELEGRAM_BOT_TOKEN not configured' }, { status: 200 });
    }

    const update = await req.json();
    const message = update?.message;
    if (!message || !message.from || !message.chat) {
      return NextResponse.json({ ok: true });
    }

    const from = message.from;
    const chatId = message.chat.id;
    const text: string = (message.text || '').trim();

    // Extract optional login session ID from `/start login_<sessionId>`
    let sessionId: string | null = null;
    if (text.startsWith('/start')) {
      const parts = text.split(/\s+/);
      if (parts[1] && parts[1].startsWith('login_')) {
        sessionId = parts[1].slice('login_'.length).trim();
      }
    }

    const photoUrl = await fetchTelegramPhotoUrl(from.id, botToken);

    const tgUser: TelegramUser = {
      id: from.id,
      first_name: from.first_name || 'طالب',
      last_name: from.last_name || undefined,
      username: from.username || undefined,
      photo_url: photoUrl,
      auth_date: Math.floor(Date.now() / 1000),
    };

    const fullName = `${tgUser.first_name} ${tgUser.last_name || ''}`.trim();
    const token = signTelegramLoginToken(tgUser, botToken);
    const callbackUrl = `${SITE_URL}/auth/telegram-callback?token=${encodeURIComponent(token)}`;

    // Save verified user into Firestore session so original browser tab auto-logs in
    if (sessionId && db) {
      try {
        await setDoc(doc(db, 'telegram_login_sessions', sessionId), {
          status: 'verified',
          user: tgUser,
          updatedAt: Date.now(),
        });
      } catch (err) {
        console.warn('Firestore session update skipped:', err);
      }
    }

    // Send instant confirmation + magic login button directly in Telegram chat
    const replyText = [
      `أهلاً بك يا *${fullName.replace(/[*_`[\]]/g, '')}* في *منصة الهَدَّاف التعليمية* 🎓`,
      '',
      '✅ تم التحقق من حسابك على تيليجرام بنجاح.',
      'اضغط على الزر بالأسفل للدخول الفوري إلى حسابك على المنصة:',
    ].join('\n');

    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: replyText,
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: '✅ تأكيد الدخول للمنصة الآن',
                url: callbackUrl,
              },
            ],
          ],
        },
      }),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    return NextResponse.json({ ok: true });
  }
}
