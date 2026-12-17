import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { SUBSCRIPTION_PLANS, SubscriptionPlan } from '@/lib/subscriptions';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';

export const dynamic = 'force-dynamic';

const PLANS_KEY = 'subscription_plans';

export async function GET() {
  try {
    const plans = await readJsonStore<SubscriptionPlan[]>(PLANS_KEY, SUBSCRIPTION_PLANS);
    return NextResponse.json({
      ok: true,
      plans: Array.isArray(plans) && plans.length > 0 ? plans : SUBSCRIPTION_PLANS,
    });
  } catch {
    return NextResponse.json({ ok: true, plans: SUBSCRIPTION_PLANS });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك بتعديل الباقات.' }, { status: 403 });
    }

    const plans = body?.plans as SubscriptionPlan[] | undefined;
    if (!Array.isArray(plans) || plans.length === 0) {
      return NextResponse.json({ ok: false, error: 'قائمة الباقات غير صالحة.' }, { status: 400 });
    }

    const saved = await writeJsonStore(PLANS_KEY, plans);
    if (!saved) {
      return NextResponse.json({ ok: false, error: 'تعذر حفظ الباقات.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, plans });
  } catch {
    return NextResponse.json({ ok: false, error: 'حدث خطأ أثناء حفظ الباقات.' }, { status: 500 });
  }
}
