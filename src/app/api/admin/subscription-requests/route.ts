import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_EMAIL,
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';
import { generateActivationCodeString, getPlanById } from '@/lib/subscriptions';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { sendPlatformAndTelegramNotification } from '@/lib/notify';
import { ActivationCode, BookingRequest, SubscriptionInfo, SubscriptionPlanId, TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

const REQUESTS_KEY = 'subscription_requests';
const CODES_KEY = 'activation_codes';
const USER_SUBS_KEY = 'user_subscriptions';

export async function GET(req: NextRequest) {
  try {
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    const requests = await readJsonStore<any[]>(REQUESTS_KEY, []);
    requests.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return NextResponse.json({
      ok: true,
      requests: requests.filter((request) => request.status !== 'awaiting_receipt'),
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, requests: [], error: err?.message || 'تعذر جلب الطلبات.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    const requestId = String(body?.requestId || '').trim();
    const action = String(body?.action || 'approve') as 'approve' | 'activate_direct' | 'reject';
    const planId = (body?.planId || 'term') as SubscriptionPlanId;
    const chatId = body?.chatId || body?.telegramId;
    let targetUid = String(body?.uid || '').trim();
    const telegramId = body?.telegramId;

    if (!requestId) {
      return NextResponse.json({ ok: false, error: 'معرّف الطلب مفقود.' }, { status: 400 });
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const requests = await readJsonStore<any[]>(REQUESTS_KEY, []);
    const requestItem = requests.find((item) => item.id === requestId);

    if (action === 'reject') {
      const updatedReqs = requests.map((r) =>
        r.id === requestId ? { ...r, status: 'rejected' } : r
      );
      if (!await writeJsonStore(REQUESTS_KEY, updatedReqs)) {
        return NextResponse.json({ ok: false, error: 'تعذر حفظ قرار الرفض.' }, { status: 500 });
      }

      if (requestItem?.requestType === 'booking_payment') {
        await sendPlatformAndTelegramNotification({
          userId: requestItem.uid,
          telegramId: requestItem.telegramId,
          title: 'إيصال دفع الحصة يحتاج إلى مراجعة',
          body: 'تعذر اعتماد إيصال الحصة. يرجى التواصل مع الإدارة أو إرسال إيصال واضح جديد من صفحة الحجز.',
          link: '/inbox?tab=bookings',
        });
      }

      if (botToken && chatId) {
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: '⚠️ عذراً، لم يتم قبول إيصال الدفع المرسل. يرجى التأكد من وضوح الإيصال وإعادة الإرسال أو التواصل مع الدعم.',
          }),
        }).catch(() => {});
      }

      return NextResponse.json({ ok: true, status: 'rejected' });
    }

    const plan = getPlanById(planId);
    const now = new Date();

    // ── Direct Activation (no activation code required) ──────────────────
    if (action === 'activate_direct') {
      if (requestItem?.requestType === 'booking_payment') {
        if (requestItem.status !== 'pending_review') {
          return NextResponse.json(
            { ok: false, error: 'لا يوجد إيصال حصة بانتظار المراجعة.' },
            { status: 409 }
          );
        }

        const bookings = await readJsonStore<BookingRequest[]>('bookings_requests', []);
        const bookingIndex = bookings.findIndex(
          (booking) =>
            booking.id === requestItem.bookingId &&
            booking.studentUid === requestItem.uid &&
            booking.status === 'approved_awaiting_payment'
        );
        if (bookingIndex < 0) {
          return NextResponse.json(
            { ok: false, error: 'الحجز المرتبط بإيصال الدفع غير موجود أو لم يعد بانتظار الدفع.' },
            { status: 404 }
          );
        }

        const booking = bookings[bookingIndex];
        const activatedBooking: BookingRequest = {
          ...booking,
          status: 'active_paid',
          updatedAt: now.toISOString(),
        };
        bookings[bookingIndex] = activatedBooking;
        if (!await writeJsonStore('bookings_requests', bookings)) {
          return NextResponse.json({ ok: false, error: 'تعذر تفعيل الحصة بعد الدفع.' }, { status: 500 });
        }

        const updatedRequests = requests.map((item) =>
          item.id === requestId ? { ...item, status: 'approved', activatedDirectly: true } : item
        );
        if (!await writeJsonStore(REQUESTS_KEY, updatedRequests)) {
          return NextResponse.json({
            ok: false,
            error: 'تم تفعيل الحصة، لكن تعذر تحديث حالة الإيصال. حدّث الصفحة للتحقق.',
          }, { status: 500 });
        }

        const teachers = await readJsonStore<TeacherProfileData[]>('teachers_profiles', []);
        const teacher = teachers.find((item) => item.uid === activatedBooking.teacherUid);
        const formattedDate = activatedBooking.scheduledAt
          ? new Date(activatedBooking.scheduledAt).toLocaleString('ar-EG', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })
          : 'تم التنسيق مع المعلم';
        const meetingLine = activatedBooking.meetingUrl
          ? `\n🔗 رابط الحصة: ${activatedBooking.meetingUrl}`
          : '';
        const priceLine = `${activatedBooking.priceSAR} ر.س / ${activatedBooking.priceEGP} ج.م`;

        await Promise.all([
          sendPlatformAndTelegramNotification({
            userId: activatedBooking.studentUid,
            telegramId: activatedBooking.studentTelegramId || requestItem.telegramId,
            title: 'تم تأكيد دفعك وتفعيل الحصة بنجاح 🎉',
            body: `تم تفعيل حصتك مع المعلم <b>${activatedBooking.teacherName}</b>.\n📚 المادة: <b>${activatedBooking.subject}</b>\n💰 قيمة الحصة: ${priceLine}\n📅 الموعد: <b>${formattedDate}</b>${meetingLine}\nيمكنك الآن التواصل مع المعلم.`,
            link: `/teachers/${activatedBooking.teacherUid}`,
          }),
          sendPlatformAndTelegramNotification({
            userId: activatedBooking.teacherUid,
            telegramId: teacher?.telegramId,
            title: 'تم تأكيد دفع الطالب وتفعيل الحصة 💳',
            body: `تم اعتماد دفع الطالب <b>${activatedBooking.studentName}</b> لحصة <b>${activatedBooking.subject}</b>.\n💰 مستحقك: ${activatedBooking.teacherPayoutSAR ?? activatedBooking.priceSAR} ر.س / ${activatedBooking.teacherPayoutEGP ?? activatedBooking.priceEGP} ج.م\n📅 الموعد: <b>${formattedDate}</b>${meetingLine}\nيمكنك الآن التواصل مع الطالب من لوحة المعلم.`,
            link: '/teacher?tab=bookings',
          }),
        ]);

        return NextResponse.json({ ok: true, bookingActivated: true });
      }

      // Auto-resolve UID by telegramId from Firebase Auth email (`tg_<id>@...`) if not selected
      if (!targetUid && telegramId) {
        const creds = getServiceAccountCredentials();
        if (creds) {
          try {
            const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
            const authRes = await fetch(
              `https://identitytoolkit.googleapis.com/v1/projects/${creds.projectId}/accounts:batchGet?maxResults=500`,
              { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
            );
            if (authRes.ok) {
              const authData = await authRes.json();
              const accounts = Array.isArray(authData?.users) ? authData.users : [];
              const matched = accounts.find((acc: any) =>
                String(acc.email || '').startsWith(`tg_${telegramId}@`)
              );
              if (matched?.localId) {
                targetUid = String(matched.localId);
              }
            }
          } catch {}
        }
      }

      if (!targetUid) {
        return NextResponse.json(
          { ok: false, error: 'يرجى اختيار حساب الطالب من القائمة بجانب الطلب لتفعيل الاشتراك له مباشرة.' },
          { status: 400 }
        );
      }

      const durationDays = plan.durationDays || 30;
      const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();
      const subscription: SubscriptionInfo = {
        planId: plan.id,
        planName: plan.name,
        status: 'active',
        startedAt: now.toISOString(),
        expiresAt,
      };

      const subsMap = await readJsonStore<Record<string, SubscriptionInfo>>(USER_SUBS_KEY, {});
      subsMap[targetUid] = subscription;
      await writeJsonStore(USER_SUBS_KEY, subsMap);

      const updatedReqs = requests.map((r) =>
        r.id === requestId
          ? { ...r, status: 'approved', activatedDirectly: true, uid: targetUid }
          : r
      );
      await writeJsonStore(REQUESTS_KEY, updatedReqs);

      const expDateStr = new Date(expiresAt).toLocaleDateString('ar-EG', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });

      // Notify student on platform & Telegram
      await sendPlatformAndTelegramNotification({
        userId: targetUid,
        telegramId: telegramId ? Number(telegramId) : undefined,
        title: 'تم تفعيل اشتراكك في منصة الهَدَّاف بنجاح 🎉',
        body: `📦 الباقة: <b>${plan.name}</b>\n📅 ساري حتى: <b>${expDateStr}</b>\nيمكنك الآن الاستمتاع بجميع الدروس والمذكرات والاختبارات فوراً.`,
        link: '/inbox',
      });

      return NextResponse.json({
        ok: true,
        status: 'approved',
        activatedDirectly: true,
        sentToTelegram: Boolean(botToken && chatId),
      });
    }

    // ── Approve with Activation Code ──────────────────────────────────────
    const code = generateActivationCodeString(planId);
    const newCode: ActivationCode = {
      code,
      planId: plan.id,
      durationDays: plan.durationDays || 30,
      maxUses: 1,
      usedCount: 0,
      isActive: true,
      targetUid: targetUid || undefined,
      createdAt: now.toISOString(),
      createdBy: 'المشرف العام',
      note: `طلب ${requestId}`,
    };

    const existingCodes = await readJsonStore<ActivationCode[]>(CODES_KEY, []);
    await writeJsonStore(CODES_KEY, [newCode, ...existingCodes]);

    const updatedReqs = requests.map((r) =>
      r.id === requestId ? { ...r, status: 'approved', activationCode: code } : r
    );
    await writeJsonStore(REQUESTS_KEY, updatedReqs);

    let sentToTelegram = false;
    if (botToken && chatId) {
      const tgRes = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          parse_mode: 'HTML',
          text: `🎉 <b>تمت الموافقة على اشتراكك في منصة الهَدَّاف التعليمية!</b>\n\n📦 الباقة: <b>${plan.name}</b>\n🔑 كود التفعيل الخاص بك:\n<code>${code}</code>\n\nانسخ الكود وأدخله في صفحة الاشتراكات لتفعيل حسابك فوراً:`,
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: '✨ تفعيل الاشتراك الآن',
                  url: `${(process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '')}/pricing`,
                },
              ],
            ],
          },
        }),
      }).catch(() => null);
      sentToTelegram = Boolean(tgRes && tgRes.ok);
    }

    return NextResponse.json({
      ok: true,
      status: 'approved',
      code,
      sentToTelegram,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'حدث خطأ أثناء معالجة الطلب.' },
      { status: 500 }
    );
  }
}
