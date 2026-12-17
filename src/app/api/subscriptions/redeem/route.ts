import { NextRequest, NextResponse } from 'next/server';
import { getPlanById } from '@/lib/subscriptions';
import { SubscriptionInfo, SubscriptionPlanId } from '@/types';
import {
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';

function decodeVal(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  return undefined;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawCode = String(body?.code || '').trim().toUpperCase();
    const uid = String(body?.uid || '').trim();
    const telegramId = body?.telegramId;

    if (!rawCode || !uid) {
      return NextResponse.json(
        { ok: false, error: 'يرجى إدخال كود التفعيل والتأكد من تسجيل الدخول.' },
        { status: 400 }
      );
    }

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json(
        { ok: false, error: 'إعدادات الخادم غير مكتملة (مفتاح الخدمة).' },
        { status: 500 }
      );
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const codeDocUrl = `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/activation_codes/${encodeURIComponent(rawCode)}`;

    const codeRes = await fetch(codeDocUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });

    if (!codeRes.ok) {
      return NextResponse.json(
        { ok: false, error: 'كود التفعيل غير صحيح أو غير موجود.' },
        { status: 404 }
      );
    }

    const codeDoc = await codeRes.json();
    const fields = codeDoc?.fields || {};
    const isActive = decodeVal(fields.isActive) ?? true;
    const usedCount = Number(decodeVal(fields.usedCount) || 0);
    const maxUses = Number(decodeVal(fields.maxUses) || 1);
    const planId = (decodeVal(fields.planId) || 'term') as SubscriptionPlanId;
    const durationDaysField = Number(decodeVal(fields.durationDays) || 0);
    const targetUid = String(decodeVal(fields.targetUid) || '').trim();

    if (!isActive) {
      return NextResponse.json(
        { ok: false, error: 'هذا الكود معطّل حالياً.' },
        { status: 400 }
      );
    }

    if (targetUid && targetUid !== uid) {
      return NextResponse.json(
        { ok: false, error: 'هذا الكود مخصص لحساب طالب آخر ولا يمكن استخدامه على هذا الحساب.' },
        { status: 403 }
      );
    }

    if (usedCount >= maxUses) {
      return NextResponse.json(
        { ok: false, error: 'تم استخدام هذا الكود الحد الأقصى من المرات.' },
        { status: 400 }
      );
    }

    const plan = getPlanById(planId);
    const durationDays = durationDaysField || plan.durationDays || 30;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();

    const subscription: SubscriptionInfo = {
      planId,
      planName: plan.name,
      status: 'active',
      startedAt: now.toISOString(),
      expiresAt,
      activationCode: rawCode,
    };

    // Update code usage count in Firestore
    await fetch(
      `${codeDocUrl}?updateMask.fieldPaths=usedCount&updateMask.fieldPaths=lastUsedBy&updateMask.fieldPaths=lastUsedAt`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            usedCount: { integerValue: String(usedCount + 1) },
            lastUsedBy: { stringValue: uid },
            lastUsedAt: { stringValue: now.toISOString() },
          },
        }),
      }
    );

    // Update user profile subscription in Firestore
    await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}?updateMask.fieldPaths=subscription`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            subscription: {
              mapValue: {
                fields: {
                  planId: { stringValue: subscription.planId },
                  planName: { stringValue: subscription.planName },
                  status: { stringValue: subscription.status },
                  startedAt: { stringValue: subscription.startedAt! },
                  expiresAt: { stringValue: subscription.expiresAt! },
                  activationCode: { stringValue: rawCode },
                },
              },
            },
          },
        }),
      }
    );

    // Send confirmation via Telegram Bot if user has telegramId
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (botToken && telegramId) {
      try {
        const expDateStr = new Date(expiresAt).toLocaleDateString('ar-EG', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: telegramId,
            parse_mode: 'HTML',
            text: `🎉 <b>تم تفعيل اشتراكك في منصة الهَدَّاف التعليمية بنجاح!</b>\n\n📦 الباقة: <b>${plan.name}</b>\n📅 ساري حتى: <b>${expDateStr}</b>\n\nنتمنى لك كل التفوق والنجاح! 🎓`,
          }),
        });
      } catch {}
    }

    return NextResponse.json({
      ok: true,
      subscription,
    });
  } catch (err: any) {
    console.error('Redeem code error:', err);
    return NextResponse.json(
      { ok: false, error: 'حدث خطأ أثناء تفعيل الكود. حاول مرة أخرى.' },
      { status: 500 }
    );
  }
}
