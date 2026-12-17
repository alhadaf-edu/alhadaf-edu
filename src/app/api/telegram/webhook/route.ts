import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { TelegramUser } from '@/types';
import { signTelegramLoginToken } from '@/lib/telegramAuth';
import { SUBSCRIPTION_PLANS } from '@/lib/subscriptions';
import { getServiceAccountCredentials, getGoogleAccessToken } from '@/lib/firebaseAdmin';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '');

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function sendTelegramMessage(
  botToken: string,
  chatId: number | string,
  text: string,
  replyMarkup?: Record<string, unknown>
) {
  const payload: Record<string, unknown> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
  };
  if (replyMarkup) {
    payload.reply_markup = replyMarkup;
  }

  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(4000),
  });

  if (!res.ok) {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: text.replace(/<[^>]+>/g, ''),
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
      signal: AbortSignal.timeout(4000),
    });
  }
}

async function fetchTelegramPhotoUrl(userId: number, botToken: string): Promise<string | undefined> {
  try {
    const photosRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getUserProfilePhotos?user_id=${userId}&limit=1`,
      { signal: AbortSignal.timeout(1500) }
    );
    const photosData = await photosRes.json();
    const fileId = photosData?.result?.photos?.[0]?.[0]?.file_id;
    if (!fileId) return undefined;

    const fileRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`,
      { signal: AbortSignal.timeout(1500) }
    );
    const fileData = await fileRes.json();
    const filePath = fileData?.result?.file_path;
    if (!filePath) return undefined;

    return `https://api.telegram.org/file/bot${botToken}/${filePath}`;
  } catch {
    return undefined;
  }
}

function buildPlansMessage(): string {
  const lines = [
    '👑 <b>باقات واشتراكات منصة الهَدَّاف التعليمية</b>',
    '',
    ...SUBSCRIPTION_PLANS.map((p) =>
      p.priceSAR === 0
        ? `• <b>${escapeHtml(p.name)}</b>: مجاناً`
        : `• <b>${escapeHtml(p.name)}</b>: ${p.priceSAR} ر.س / ${p.priceEGP} ج.م (${escapeHtml(p.periodLabel)})`
    ),
    '',
    '💳 <b>للاشتراك واستلام كود التفعيل:</b>',
    'حوّل قيمة الباقة عبر STC Pay / فودافون كاش / إنستاباي، ثم أرسل <b>صورة الإيصال</b> هنا مباشرة في البوت، وسنراجعها ونرسل لك كود التفعيل!',
  ];
  return lines.join('\n');
}

export async function POST(req: NextRequest) {
  try {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ ok: false, error: 'TELEGRAM_BOT_TOKEN not configured' }, { status: 200 });
    }

    const update = await req.json();

    // 1. Handle inline button callbacks
    if (update?.callback_query) {
      const cb = update.callback_query;
      const chatId = cb.message?.chat?.id;
      const data = String(cb.data || '');

      await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callback_query_id: cb.id }),
      }).catch(() => {});

      if (chatId && data === 'plans') {
        await sendTelegramMessage(botToken, chatId, buildPlansMessage(), {
          inline_keyboard: [
            [{ text: '🌐 فتح صفحة الباقات وتفعيل الكود', url: `${SITE_URL}/pricing` }],
          ],
        });
      } else if (chatId && data === 'support') {
        await sendTelegramMessage(
          botToken,
          chatId,
          '💬 <b>الدعم الفني لمنصة الهَدَّاف</b>\n\nيمكنك إرسال استفسارك أو صورة إيصال الدفع هنا مباشرة، أو التواصل عبر البريد: alhadaafpro@gmail.com'
        );
      }

      return NextResponse.json({ ok: true });
    }

    const message = update?.message;
    if (!message || !message.from || !message.chat) {
      return NextResponse.json({ ok: true });
    }

    const from = message.from;
    const chatId = message.chat.id;
    const text: string = (message.text || '').trim();

    // 2. Handle shared contact (phone verification)
    if (message.contact) {
      const contact = message.contact;

      if (contact.user_id && contact.user_id !== from.id) {
        await sendTelegramMessage(
          botToken,
          chatId,
          '⚠️ يرجى مشاركة رقم هاتفك الشخصي المسجل على هذا الحساب باستخدام الزر بالأسفل.'
        );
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

      const token = signTelegramLoginToken(tgUser, botToken);
      const registerUrl = `${SITE_URL}/auth/register?tg_token=${encodeURIComponent(token)}`;
      const fullName = escapeHtml(`${tgUser.first_name} ${tgUser.last_name || ''}`.trim());

      // Send Telegram confirmation immediately (never wait on Firestore!)
      await sendTelegramMessage(
        botToken,
        chatId,
        `✅ <b>تم التحقق من رقم هاتفك وحسابك بنجاح!</b>\n\n👤 الاسم: <b>${fullName}</b>\n📱 الهاتف: <code>${escapeHtml(normalizedPhone)}</code>\n\nاضغط على الزر بالأسفل للعودة وإكمال كلمة المرور وإنشاء حسابك:`,
        { remove_keyboard: true }
      );

      await sendTelegramMessage(
        botToken,
        chatId,
        'اضغط هنا لإكمال إنشاء الحساب في الموقع 👇',
        {
          inline_keyboard: [
            [{ text: '✅ إكمال إنشاء الحساب في الموقع', url: registerUrl }],
            [{ text: '👑 عرض باقات الاشتراك', callback_data: 'plans' }],
          ],
        }
      );

      // Best-effort Firestore session update with strict 1.2s timeout
      if (db) {
        await withTimeout(
          (async () => {
            try {
              const chatSnap = await getDoc(doc(db, 'telegram_chat_sessions', String(chatId)));
              const sessionId = chatSnap.exists() ? chatSnap.data()?.sessionId : null;
              if (sessionId) {
                await setDoc(doc(db, 'telegram_login_sessions', sessionId), {
                  status: 'verified',
                  user: tgUser,
                  updatedAt: Date.now(),
                });
              }
            } catch {}
          })(),
          1200,
          undefined
        );
      }

      return NextResponse.json({ ok: true });
    }

    // 3. Handle payment receipt photo / document
    if (message.photo || message.document) {
      const largestPhoto = Array.isArray(message.photo) && message.photo.length > 0
        ? message.photo[message.photo.length - 1]
        : null;
      const fileId = largestPhoto?.file_id || message.document?.file_id || '';
      const fileType = largestPhoto ? 'photo' : 'document';
      const receiptId = `receipt_${from.id}_${Date.now()}`;
      const userName = `${from.first_name || ''} ${from.last_name || ''}`.trim() || 'طالب';

      const creds = getServiceAccountCredentials();
      const saveReceiptPromise = creds
        ? withTimeout(
            (async () => {
              try {
                const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
                await fetch(
                  `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/subscription_requests?documentId=${encodeURIComponent(receiptId)}`,
                  {
                    method: 'POST',
                    headers: {
                      Authorization: `Bearer ${accessToken}`,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                      fields: {
                        id: { stringValue: receiptId },
                        telegramId: { integerValue: String(from.id) },
                        telegramUsername: { stringValue: from.username || '' },
                        userName: { stringValue: userName },
                        chatId: { integerValue: String(chatId) },
                        fileId: { stringValue: fileId },
                        fileType: { stringValue: fileType },
                        caption: { stringValue: message.caption || '' },
                        status: { stringValue: 'pending_review' },
                        createdAt: { stringValue: new Date().toISOString() },
                      },
                    }),
                  }
                );
              } catch (e) {
                console.error('Receipt Firestore REST save failed:', e);
              }
            })(),
            4500,
            undefined
          )
        : db
          ? withTimeout(
              setDoc(doc(db, 'subscription_requests', receiptId), {
                id: receiptId,
                telegramId: from.id,
                telegramUsername: from.username || null,
                userName,
                chatId,
                fileId,
                fileType,
                caption: message.caption || '',
                status: 'pending_review',
                createdAt: new Date().toISOString(),
              }).catch(() => {}),
              2000,
              undefined
            )
          : Promise.resolve();

      await Promise.all([
        sendTelegramMessage(
          botToken,
          chatId,
          '✅ <b>تم استلام الإيصال بنجاح!</b>\nسيتم مراجعته من قِبل الإدارة وتفعيل اشتراكك أو إرسال الكود لك هنا في أقرب وقت.',
          {
            inline_keyboard: [
              [{ text: '🌐 صفحة الباقات والاشتراك', url: `${SITE_URL}/pricing` }],
            ],
          }
        ),
        saveReceiptPromise,
      ]);

      return NextResponse.json({ ok: true });
    }

    // 4. Handle /plans or "باقات الاشتراك"
    if (text === '/plans' || text.includes('الباقات') || text.startsWith('/start sub_')) {
      await sendTelegramMessage(botToken, chatId, buildPlansMessage(), {
        inline_keyboard: [
          [{ text: '🌐 فتح صفحة الباقات وتفعيل الكود', url: `${SITE_URL}/pricing` }],
        ],
      });
      return NextResponse.json({ ok: true });
    }

    // 5. Handle /help
    if (text === '/help' || text.includes('مساعدة')) {
      await sendTelegramMessage(
        botToken,
        chatId,
        [
          'ℹ️ <b>دليل استخدام بوت منصة الهَدَّاف</b>',
          '',
          '• /verify — التحقق من رقم هاتفك لإنشاء حساب على المنصة',
          '• /plans — عرض باقات الاشتراك وأسعارها',
          '• أرسل صورة إيصال الدفع هنا لطلب كود التفعيل',
        ].join('\n'),
        {
          inline_keyboard: [
            [{ text: '🌐 زيارة منصة الهَدَّاف', url: SITE_URL }],
          ],
        }
      );
      return NextResponse.json({ ok: true });
    }

    // 6. Handle /start (with optional verify_<sessionId> or login_<sessionId>) or /verify or any text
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

    const firstName = escapeHtml(from.first_name || 'بك');

    // Reply IMMEDIATELY so Telegram never times out waiting for Firestore
    await sendTelegramMessage(
      botToken,
      chatId,
      `أهلاً بك يا <b>${firstName}</b> في بوت <b>منصة الهَدَّاف التعليمية</b> 🎓\n\nلإتمام التحقق من رقم هاتفك وإنشاء حسابك، اضغط على زر <b>«📱 مشاركة رقم هاتفي للتحقق»</b> بالأسفل:`,
      {
        keyboard: [
          [
            {
              text: '📱 مشاركة رقم هاتفي للتحقق',
              request_contact: true,
            },
          ],
          [
            { text: '👑 باقات الاشتراك' },
            { text: 'ℹ️ مساعدة' },
          ],
        ],
        resize_keyboard: true,
        one_time_keyboard: false,
      }
    );

    if (sessionId && db) {
      await withTimeout(
        setDoc(doc(db, 'telegram_chat_sessions', String(chatId)), {
          sessionId,
          updatedAt: Date.now(),
        }).catch(() => {}),
        1200,
        undefined
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    return NextResponse.json({ ok: true });
  }
}
