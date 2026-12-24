import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { TelegramUser } from '@/types';
import { signTelegramLoginToken } from '@/lib/telegramAuth';
import { SUBSCRIPTION_PLANS } from '@/lib/subscriptions';
import { readJsonStore, writeJsonStore, uploadRemoteFileToCloudinary } from '@/lib/cloudinaryStore';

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
      { signal: AbortSignal.timeout(4000) }
    );
    const photosData = await photosRes.json();
    const photoSizes = photosData?.result?.photos?.[0];
    const fileId = Array.isArray(photoSizes) && photoSizes.length > 0
      ? photoSizes[photoSizes.length - 1]?.file_id || photoSizes[0]?.file_id
      : undefined;
    if (!fileId) return undefined;

    const fileRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getFile?file_id=${fileId}`,
      { signal: AbortSignal.timeout(4000) }
    );
    const fileData = await fileRes.json();
    const filePath = fileData?.result?.file_path;
    if (!filePath) return undefined;

    const tgFileUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`;
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (cloudName && apiKey && apiSecret) {
      try {
        const imgRes = await fetch(tgFileUrl, { signal: AbortSignal.timeout(5000) });
        if (imgRes.ok) {
          const arrayBuffer = await imgRes.arrayBuffer();
          const timestamp = Math.floor(Date.now() / 1000);
          const publicId = `tg_${userId}`;
          const folder = 'alhadaf_avatars';
          const paramsToSign = `folder=${folder}&overwrite=true&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`;
          const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

          const formData = new FormData();
          formData.append('file', new Blob([arrayBuffer], { type: 'image/jpeg' }), `tg_${userId}.jpg`);
          formData.append('api_key', apiKey);
          formData.append('timestamp', String(timestamp));
          formData.append('public_id', publicId);
          formData.append('folder', folder);
          formData.append('overwrite', 'true');
          formData.append('signature', signature);

          const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
            method: 'POST',
            body: formData,
            signal: AbortSignal.timeout(6000),
          });
          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            if (uploadData?.secure_url) return String(uploadData.secure_url);
          }
        }
      } catch {}
    }

    return tgFileUrl;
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

      const saveReceiptToCloudinary = async (): Promise<boolean> => {
        try {
          let receiptUrl = '';
          if (fileId) {
            const fileRes = await fetch(
              `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`,
              { signal: AbortSignal.timeout(3000) }
            );
            const fileData = await fileRes.json();
            const filePath = fileData?.result?.file_path;
            if (filePath) {
              const tgUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`;
              const uploadedUrl = await uploadRemoteFileToCloudinary(
                tgUrl,
                'alhadaf_receipts',
                fileType === 'photo' ? 'image' : 'raw'
              );
              if (uploadedUrl) receiptUrl = uploadedUrl;
            }
          }

          const existing = await readJsonStore<any[]>('subscription_requests', []);
          const pendingBookingPaymentIndex = existing.findIndex(
            (request) =>
              request.requestType === 'booking_payment' &&
              String(request.chatId) === String(chatId) &&
              request.status === 'awaiting_receipt'
          );
          if (pendingBookingPaymentIndex >= 0) {
            existing[pendingBookingPaymentIndex] = {
              ...existing[pendingBookingPaymentIndex],
              telegramId: from.id,
              telegramUsername: from.username || '',
              fileId,
              fileType,
              receiptUrl: receiptUrl || undefined,
              caption: message.caption || '',
              status: 'pending_review',
              receiptReceivedAt: new Date().toISOString(),
            };
            return await writeJsonStore('subscription_requests', existing);
          }

          const newReq = {
            id: receiptId,
            telegramId: from.id,
            telegramUsername: from.username || '',
            userName,
            chatId,
            fileId,
            fileType,
            receiptUrl: receiptUrl || undefined,
            caption: message.caption || '',
            status: 'pending_review',
            createdAt: new Date().toISOString(),
          };
          return await writeJsonStore('subscription_requests', [newReq, ...existing]);
        } catch (e) {
          console.error('Receipt Cloudinary save failed:', e);
          return false;
        }
      };

      const receiptSaved = await saveReceiptToCloudinary();
      await sendTelegramMessage(
        botToken,
        chatId,
        receiptSaved
          ? '✅ <b>تم استلام إيصال الدفع بنجاح!</b>\n\n⏳ <b>جارٍ الآن مراجعة الدفع من قِبل المشرفين وتفعيل حسابك.</b>\n📩 سيصلك إشعار هنا على تيليجرام وداخل بريد المنصة فور التفعيل بالتفاصيل الكاملة ومواعيد الحصة.'
          : '⚠️ تعذر تسجيل الإيصال حالياً. لم يصل الإيصال إلى الإدارة، يرجى المحاولة مرة أخرى بعد قليل.'
      );

      return NextResponse.json({ ok: true });
    }

    // 4. Associate the next receipt with the approved lesson booking payment.
    const bookingPaymentMatch = text.match(/^\/start\s+booking_([A-Za-z0-9_-]+)$/);
    if (bookingPaymentMatch) {
      const requestId = bookingPaymentMatch[1];
      const requests = await readJsonStore<any[]>('subscription_requests', []);
      const paymentRequestIndex = requests.findIndex(
        (request) =>
          request.id === requestId &&
          request.requestType === 'booking_payment' &&
          request.status === 'awaiting_receipt'
      );
      if (paymentRequestIndex < 0) {
        await sendTelegramMessage(
          botToken,
          chatId,
          '⚠️ لم أجد طلب دفع حصة صالحاً لهذا الرابط. ارجع إلى صفحة الحجز وابدأ الدفع من جديد.'
        );
        return NextResponse.json({ ok: true });
      }

      const paymentRequest = {
        ...requests[paymentRequestIndex],
        chatId,
        telegramId: from.id,
        telegramUsername: from.username || '',
      };
      requests[paymentRequestIndex] = paymentRequest;
      const saved = await writeJsonStore('subscription_requests', requests);
      if (!saved) {
        await sendTelegramMessage(botToken, chatId, '⚠️ تعذر ربط طلب الدفع. حاول مرة أخرى من صفحة الحجز.');
        return NextResponse.json({ ok: true });
      }

      await sendTelegramMessage(
        botToken,
        chatId,
        `💳 <b>دفع الحصة الخاصة — ${escapeHtml(paymentRequest.planName)}</b>\n\nالمبلغ: <b>${paymentRequest.amountSAR} ر.س / ${paymentRequest.amountEGP} ج.م</b>\nوسيلة الدفع: <b>${escapeHtml(paymentRequest.paymentMethod || 'حسب الوسيلة المختارة')}</b>\n\nحوّل المبلغ ثم أرسل صورة الإيصال أو ملفه هنا.`
      );
      return NextResponse.json({ ok: true });
    }

    // 5. Handle /plans or "باقات الاشتراك"
    if (text === '/plans' || text.includes('الباقات') || text.startsWith('/start sub_')) {
      await sendTelegramMessage(botToken, chatId, buildPlansMessage(), {
        inline_keyboard: [
          [{ text: '🌐 فتح صفحة الباقات وتفعيل الكود', url: `${SITE_URL}/pricing` }],
        ],
      });
      return NextResponse.json({ ok: true });
    }

    // 6. Handle /help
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
