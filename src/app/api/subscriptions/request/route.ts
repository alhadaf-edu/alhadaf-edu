import { NextRequest, NextResponse } from 'next/server';
import { getPlanById } from '@/lib/subscriptions';
import { SubscriptionPlanId } from '@/types';
import {
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';

const BOT_USERNAME = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || 'AlhadaafEduBot').replace(/^@/, '');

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
    const methodKey = (body?.paymentMethod || 'stcpay') as PaymentMethodKey;

    if (!uid) {
      return NextResponse.json(
        { ok: false, error: 'يرجى تسجيل الدخول أولاً.' },
        { status: 400 }
      );
    }

    const plan = getPlanById(planId);
    const requestId = `ALH-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const paymentDetails = getProtectedPaymentDetails(methodKey);

    // Save request via Firestore REST API using Service Account (non-blocking with 2.5s timeout)
    const creds = getServiceAccountCredentials();
    if (creds) {
      try {
        const accessToken = await Promise.race([
          getGoogleAccessToken(creds.clientEmail, creds.privateKey),
          new Promise<string>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
        ]);

        await fetch(
          `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/subscription_requests?documentId=${encodeURIComponent(requestId)}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              fields: {
                id: { stringValue: requestId },
                uid: { stringValue: uid },
                userName: { stringValue: userName },
                phoneNumber: { stringValue: phoneNumber },
                planId: { stringValue: plan.id },
                planName: { stringValue: plan.name },
                paymentMethod: { stringValue: paymentDetails.methodLabel },
                amountSAR: { integerValue: String(plan.priceSAR) },
                amountEGP: { integerValue: String(plan.priceEGP) },
                status: { stringValue: 'pending' },
                createdAt: { stringValue: new Date().toISOString() },
              },
            }),
            signal: AbortSignal.timeout(2500),
          }
        );
      } catch (err) {
        console.warn('Firestore REST save request skipped:', err);
      }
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
