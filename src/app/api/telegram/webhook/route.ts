import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, setDoc } from 'firebase/firestore';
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

    // 1. Handle shared contact (phone verification)
    if (message.contact) {
      const contact = message.contact;

      // Ensure the user shared their own Telegram phone number
      if (contact.user_id && contact.user_id !== from.id) {
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: '⚠️ يرجى مشاركة رقم هاتفك الشخصي المسجل على هذا الحساب باستخدام الزر أدناه.',
          }),
        });
        return NextResponse.json({ ok: true });
      }

      const rawPhone = String(contact.phone_number || '').trim();
      const normalizedPhone = rawPhone.startsWith('+') ? rawPhone : `+${rawPhone}`;
      const photoUrl = await fetchTelegramPhotoUrl(from.id, botToken);

      const tgUser: TelegramUser = {
        id: from.id,
        first_name: from.first_name || contact.first_name || 'مستخدم',
        last_name: from.last_name || contact.last_name || undefined,
        username: from.username || undefined,
        photo_url: photoUrl,
        phone_number: normalizedPhone,
        auth_date: Math.floor(Date.now() / 1000),
      };

      // Lookup active registration session for this chat
      let sessionId: string | null = null;
      if (db) {
        try {
          const chatSnap = await getDoc(doc(db, 'telegram_chat_sessions', String(chatId)));
          if (chatSnap.exists()) {
            sessionId = chatSnap.data()?.sessionId || null;
          }
          if (sessionId) {
            await setDoc(doc(db, 'telegram_login_sessions', sessionId), {
              status: 'verified',
              user: tgUser,
              updatedAt: Date.now(),
            });
          }
        } catch (err) {
          console.warn('Firestore session update skipped:', err);
        }
      }

      const token = signTelegramLoginToken(tgUser, botToken);
      const registerUrl = `${SITE_URL}/auth/register?tg_token=${encodeURIComponent(token)}`;
      const fullName = `${tgUser.first_name} ${tgUser.last_name || ''}`.trim();

      // Remove custom keyboard first
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: `✅ تم التحقق من رقم هاتفك (${normalizedPhone}) وحسابك (${fullName}) بنجاح!\n\nيمكنك الآن العودة لصفحة التسجيل لإدخال كلمة المرور وإكمال إنشاء حسابك، أو اضغط الزر بالأسفل:`,
          reply_markup: {
            remove_keyboard: true,
          },
        }),
      });

      // Send inline URL button to return to registration page
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: 'اضغط هنا للانتقال مباشرة إلى صفحة إكمال التسجيل 👇',
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: '✅ إكمال إنشاء الحساب في الموقع',
                  url: registerUrl,
                },
              ],
            ],
          },
        }),
      });

      return NextResponse.json({ ok: true });
    }

    // 2. Handle /start (with optional verify_<sessionId> or login_<sessionId>)
    let sessionId: string | null = null;
    if (text.startsWith('/start')) {
      const parts = text.split(/\s+/);
      const arg = parts[1] || '';
      if (arg.startsWith('verify_')) {
        sessionId = arg.slice('verify_'.length).trim();
      } else if (arg.startsWith('login_')) {
        sessionId = arg.slice('login_'.length).trim();
      }
    }

    if (sessionId && db) {
      try {
        await setDoc(doc(db, 'telegram_chat_sessions', String(chatId)), {
          sessionId,
          updatedAt: Date.now(),
        });
      } catch {}
    }

    const firstName = (from.first_name || 'بك').replace(/[*_`[\]]/g, '');
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: `أهلاً يا *${firstName}* في بوت *منصة الهَدَّاف التعليمية* 🎓\n\nلإتمام التحقق من رقم هاتفك وحسابك على تيليجرام، اضغط على زر *«📱 مشاركة رقم هاتفي للتحقق»* بالأسفل:`,
        parse_mode: 'Markdown',
        reply_markup: {
          keyboard: [
            [
              {
                text: '📱 مشاركة رقم هاتفي للتحقق',
                request_contact: true,
              },
            ],
          ],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      }),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    return NextResponse.json({ ok: true });
  }
}
