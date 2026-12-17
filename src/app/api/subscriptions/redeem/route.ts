import { NextRequest, NextResponse } from 'next/server';
import { getPlanById } from '@/lib/subscriptions';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { ActivationCode, SubscriptionInfo } from '@/types';

export const dynamic = 'force-dynamic';

const CODES_KEY = 'activation_codes';
const USER_SUBS_KEY = 'user_subscriptions';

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

    const codes = await readJsonStore<ActivationCode[]>(CODES_KEY, []);
    const idx = codes.findIndex((c) => c.code === rawCode);

    if (idx === -1) {
      return NextResponse.json(
        { ok: false, error: 'كود التفعيل غير صحيح أو غير موجود.' },
        { status: 404 }
      );
    }

    const codeData = codes[idx];

    if (!codeData.isActive) {
      return NextResponse.json(
        { ok: false, error: 'هذا الكود معطّل حالياً.' },
        { status: 400 }
      );
    }

    if (codeData.targetUid && codeData.targetUid !== uid) {
      return NextResponse.json(
        { ok: false, error: 'هذا الكود مخصص لحساب طالب آخر ولا يمكن استخدامه على هذا الحساب.' },
        { status: 403 }
      );
    }

    if ((codeData.usedCount || 0) >= (codeData.maxUses || 1)) {
      return NextResponse.json(
        { ok: false, error: 'تم استخدام هذا الكود الحد الأقصى من المرات.' },
        { status: 400 }
      );
    }

    const plan = getPlanById(codeData.planId);
    const durationDays = codeData.durationDays || plan.durationDays || 30;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString();

    const subscription: SubscriptionInfo = {
      planId: codeData.planId,
      planName: plan.name,
      status: 'active',
      startedAt: now.toISOString(),
      expiresAt,
      activationCode: rawCode,
    };

    // Update code usage count
    codes[idx] = {
      ...codeData,
      usedCount: (codeData.usedCount || 0) + 1,
    };
    await writeJsonStore(CODES_KEY, codes);

    // Save user subscription
    const subsMap = await readJsonStore<Record<string, SubscriptionInfo>>(USER_SUBS_KEY, {});
    subsMap[uid] = subscription;
    await writeJsonStore(USER_SUBS_KEY, subsMap);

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
