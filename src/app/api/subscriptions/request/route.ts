import { NextRequest, NextResponse } from 'next/server';
import { getPlanById } from '@/lib/subscriptions';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { BookingRequest, SubscriptionPlanId } from '@/types';

const BOT_USERNAME = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || 'AlhadaafEduBot').replace(/^@/, '');
const REQUESTS_KEY = 'subscription_requests';
const BOOKINGS_KEY = 'bookings_requests';

type PaymentMethodKey = 'stcpay' | 'bank_sa' | 'vodafone_cash' | 'wepay' | 'instapay';

function getProtectedPaymentDetails(method: PaymentMethodKey) {
  switch (method) {
    case 'stcpay':
      return {
        methodLabel: 'STC Pay (السعودية)',
        accountLabel: 'رقم STC Pay للاستلام',
        accountValue: process.env.STCPAY_NUMBER || '',
        accountHolder: process.env.PAYMENT_ACCOUNT_NAME || 'منصة الهَدَّاف التعليمية',
      };
    case 'bank_sa':
      return {
        methodLabel: 'تحويل بنكي (السعودية)',
        accountLabel: 'رقم الآيبان (IBAN)',
        accountValue: process.env.BANK_IBAN || '',
        accountHolder: process.env.BANK_ACCOUNT_NAME || process.env.PAYMENT_ACCOUNT_NAME || 'منصة الهَدَّاف التعليمية',
      };
    case 'vodafone_cash':
      return {
        methodLabel: 'فودافون كاش (مصر)',
        accountLabel: 'رقم فودافون كاش',
        accountValue: process.env.VODAFONE_CASH_NUMBER || '',
        accountHolder: process.env.PAYMENT_ACCOUNT_NAME || 'منصة الهَدَّاف التعليمية',
      };
    case 'wepay':
      return {
        methodLabel: 'WE Pay — وي باي (مصر)',
        accountLabel: 'رقم محفظة WE Pay',
        accountValue: process.env.WEPAY_NUMBER || '',
        accountHolder: process.env.PAYMENT_ACCOUNT_NAME || 'منصة الهَدَّاف التعليمية',
      };
    case 'instapay':
      return {
        methodLabel: 'إنستاباي InstaPay (مصر)',
        accountLabel: 'عنوان إنستاباي (IPA)',
        accountValue: process.env.INSTAPAY_HANDLE || '',
        accountHolder: process.env.PAYMENT_ACCOUNT_NAME || 'منصة الهَدَّاف التعليمية',
      };
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const uid = String(body?.uid || '').trim();
    const userName = String(body?.userName || 'طالب').trim();
    const phoneNumber = String(body?.phoneNumber || '').trim();
    const planId = (body?.planId || 'term') as SubscriptionPlanId;
    const methodKey = String(body?.paymentMethod || 'stcpay') as PaymentMethodKey;

    if (!uid) {
      return NextResponse.json(
        { ok: false, error: 'يرجى تسجيل الدخول أولاً.' },
        { status: 400 }
      );
    }

    const bookingId = String(body?.bookingId || '').trim();
    if (bookingId) {
      const validMethods: PaymentMethodKey[] = [
        'stcpay',
        'bank_sa',
        'vodafone_cash',
        'wepay',
        'instapay',
      ];
      if (!validMethods.includes(methodKey)) {
        return NextResponse.json({ ok: false, error: 'وسيلة الدفع المحددة غير صالحة.' }, { status: 400 });
      }

      const [bookings, requests] = await Promise.all([
        readJsonStore<BookingRequest[]>(BOOKINGS_KEY, []),
        readJsonStore<any[]>(REQUESTS_KEY, []),
      ]);
      const booking = bookings.find((item) => item.id === bookingId && item.studentUid === uid);
      if (!booking || booking.status !== 'approved_awaiting_payment') {
        return NextResponse.json(
          { ok: false, error: 'لا يوجد حجز موافق عليه بانتظار الدفع لهذا الحساب.' },
          { status: 404 }
        );
      }

      const existingRequest = requests.find(
        (item) =>
          item.requestType === 'booking_payment' &&
          item.bookingId === bookingId &&
          item.status === 'awaiting_receipt'
      );
      const requestUnderReview = requests.find(
        (item) =>
          item.requestType === 'booking_payment' &&
          item.bookingId === bookingId &&
          item.status === 'pending_review'
      );
      if (requestUnderReview) {
        return NextResponse.json(
          { ok: false, error: 'تم استلام الإيصال وهو قيد مراجعة الإدارة حالياً.' },
          { status: 409 }
        );
      }
      const requestId = existingRequest?.id ||
        `BKP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
      const paymentDetails = getProtectedPaymentDetails(methodKey);

      if (!existingRequest) {
        const paymentRequest = {
          id: requestId,
          uid,
          bookingId,
          requestType: 'booking_payment',
          userName: booking.studentName,
          planName: `حصة خاصة — ${booking.subject}`,
          paymentMethod: paymentDetails.methodLabel,
          amountSAR: booking.priceSAR,
          amountEGP: booking.priceEGP,
          status: 'awaiting_receipt',
          createdAt: new Date().toISOString(),
        };
        const saved = await writeJsonStore(REQUESTS_KEY, [paymentRequest, ...requests]);
        if (!saved) {
          return NextResponse.json(
            { ok: false, error: 'تعذر بدء طلب الدفع. حاول مرة أخرى.' },
            { status: 500 }
          );
        }
      }

      return NextResponse.json({
        ok: true,
        requestId,
        planName: `حصة خاصة — ${booking.subject}`,
        priceSAR: booking.priceSAR,
        priceEGP: booking.priceEGP,
        paymentDetails,
        botUrl: `https://t.me/${BOT_USERNAME}?start=booking_${requestId}`,
      });
    }

    const plan = getPlanById(planId);
    const requestId = `ALH-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const paymentDetails = getProtectedPaymentDetails(methodKey);

    try {
      const existing = await readJsonStore<any[]>(REQUESTS_KEY, []);
      const newReq = {
        id: requestId,
        uid,
        userName,
        phoneNumber,
        planId: plan.id,
        planName: plan.name,
        paymentMethod: paymentDetails.methodLabel,
        amountSAR: plan.priceSAR,
        amountEGP: plan.priceEGP,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      await writeJsonStore(REQUESTS_KEY, [newReq, ...existing]);
    } catch (err) {
      console.warn('Save request warning:', err);
    }

    return NextResponse.json({
      ok: true,
      requestId,
      planName: plan.name,
      priceSAR: plan.priceSAR,
      priceEGP: plan.priceEGP,
      paymentDetails,
      botUrl: `https://t.me/${BOT_USERNAME}?start=sub_${plan.id}`,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'تعذر تسجيل طلب الاشتراك. حاول مرة أخرى.' },
      { status: 500 }
    );
  }
}
