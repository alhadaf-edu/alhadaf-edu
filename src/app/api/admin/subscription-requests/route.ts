import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_EMAIL,
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';
import { generateActivationCodeString, getPlanById } from '@/lib/subscriptions';
import { SubscriptionPlanId } from '@/types';

export const dynamic = 'force-dynamic';

function decodeVal(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  return undefined;
}

export async function GET(req: NextRequest) {
  try {
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({ ok: false, requests: [] });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/subscription_requests?pageSize=200`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );

    if (!res.ok) {
      return NextResponse.json({ ok: true, requests: [] });
    }

    const data = await res.json();
    const docs = Array.isArray(data?.documents) ? data.documents : [];
    const requests = docs.map((d: any) => {
      const obj: Record<string, any> = {};
      for (const [k, v] of Object.entries(d.fields || {})) {
        const val = decodeVal(v);
        if (val !== undefined) obj[k] = val;
      }
      if (!obj.id && d.name) {
        obj.id = String(d.name).split('/').pop();
      }
      return obj;
    });

    requests.sort((a: any, b: any) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );

    return NextResponse.json({ ok: true, requests });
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
    const action = String(body?.action || 'approve') as 'approve' | 'reject';
    const planId = (body?.planId || 'term') as SubscriptionPlanId;
    const chatId = body?.chatId || body?.telegramId;

    if (!requestId) {
      return NextResponse.json({ ok: false, error: 'معرّف الطلب مفقود.' }, { status: 400 });
    }

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({ ok: false, error: 'مفتاح الخدمة غير مضبوط.' }, { status: 500 });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const botToken = process.env.TELEGRAM_BOT_TOKEN;

    if (action === 'reject') {
      await fetch(
        `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/subscription_requests/${encodeURIComponent(requestId)}?updateMask.fieldPaths=status`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            fields: { status: { stringValue: 'rejected' } },
          }),
        }
      );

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

    // Approve: generate activation code and save to Firestore
    const plan = getPlanById(planId);
    const code = generateActivationCodeString(planId);
    const nowIso = new Date().toISOString();

    await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/activation_codes?documentId=${encodeURIComponent(code)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            code: { stringValue: code },
            planId: { stringValue: plan.id },
            durationDays: { integerValue: String(plan.durationDays || 30) },
            maxUses: { integerValue: '1' },
            usedCount: { integerValue: '0' },
            isActive: { booleanValue: true },
            createdAt: { stringValue: nowIso },
            createdBy: { stringValue: 'المشرف العام' },
            note: { stringValue: `طلب ${requestId}` },
          },
        }),
      }
    );

    await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/subscription_requests/${encodeURIComponent(requestId)}?updateMask.fieldPaths=status&updateMask.fieldPaths=activationCode`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            status: { stringValue: 'approved' },
            activationCode: { stringValue: code },
          },
        }),
      }
    );

    // Send activation code directly to student on Telegram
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
