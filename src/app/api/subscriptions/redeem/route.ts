import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc, updateDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { ActivationCode, SubscriptionInfo } from '@/types';
import { getPlanById } from '@/lib/subscriptions';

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

    if (!db) {
      return NextResponse.json(
        { ok: false, error: 'قاعدة البيانات غير متاحة حالياً.' },
        { status: 500 }
      );
    }

    const codeRef = doc(db, 'activation_codes', rawCode);
    const codeSnap = await getDoc(codeRef);

    if (!codeSnap.exists()) {
      return NextResponse.json(
        { ok: false, error: 'كود التفعيل غير صحيح أو غير موجود.' },
        { status: 404 }
      );
    }

    const codeData = codeSnap.data() as ActivationCode;
    if (!codeData.isActive) {
      return NextResponse.json(
        { ok: false, error: 'هذا الكود معطّل حالياً.' },
        { status: 400 }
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
    await updateDoc(codeRef, {
      usedCount: (codeData.usedCount || 0) + 1,
      lastUsedBy: uid,
      lastUsedAt: now.toISOString(),
    });

    // Update user profile in Firestore
    const userRef = doc(db, 'users', uid);
    await setDoc(userRef, { subscription }, { merge: true });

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
            text: `🎉 تم تفعيل اشتراكك في *منصة الهَدَّاف التعليمية* بنجاح!\n\n📦 الباقة: *${plan.name}*\n📅 ساري حتى: *${expDateStr}*\n\nنتمنى لك كل التفوق والنجاح! 🎓`,
            parse_mode: 'Markdown',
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
