import { NextRequest, NextResponse } from 'next/server';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { getPlanById } from '@/lib/subscriptions';
import { SubscriptionPlanId } from '@/types';

const BOT_USERNAME = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || 'AlhadaafEduBot').replace(/^@/, '');

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const uid = String(body?.uid || '').trim();
    const userName = String(body?.userName || 'مستخدم').trim();
    const phoneNumber = String(body?.phoneNumber || '').trim();
    const planId = (body?.planId || 'term') as SubscriptionPlanId;
    const paymentMethod = String(body?.paymentMethod || 'تحويل بنكي / محفظة إلكترونية').trim();

    if (!uid) {
      return NextResponse.json(
        { ok: false, error: 'يرجى تسجيل الدخول أولاً.' },
        { status: 400 }
      );
    }

    const plan = getPlanById(planId);
    const requestId = `subreq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (db) {
      try {
        await setDoc(doc(db, 'subscription_requests', requestId), {
          id: requestId,
          uid,
          userName,
          phoneNumber,
          planId: plan.id,
          planName: plan.name,
          paymentMethod,
          status: 'pending',
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        console.warn('Could not save subscription request to Firestore:', err);
      }
    }

    return NextResponse.json({
      ok: true,
      requestId,
      botUrl: `https://t.me/${BOT_USERNAME}?start=sub_${plan.id}`,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'تعذر تسجيل طلب الاشتراك.' },
      { status: 500 }
    );
  }
}
