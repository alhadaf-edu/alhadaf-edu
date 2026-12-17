import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_EMAIL,
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';
import { SUBSCRIPTION_PLANS, SubscriptionPlan } from '@/lib/subscriptions';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({ ok: true, plans: SUBSCRIPTION_PLANS });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/settings/subscription_plans`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );

    if (!res.ok) {
      return NextResponse.json({ ok: true, plans: SUBSCRIPTION_PLANS });
    }

    const docData = await res.json();
    const jsonStr = docData?.fields?.plansJson?.stringValue;
    if (!jsonStr) {
      return NextResponse.json({ ok: true, plans: SUBSCRIPTION_PLANS });
    }

    const parsed = JSON.parse(jsonStr) as SubscriptionPlan[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return NextResponse.json({ ok: true, plans: SUBSCRIPTION_PLANS });
    }

    return NextResponse.json({ ok: true, plans: parsed });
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

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({ ok: false, error: 'مفتاح الخدمة غير مضبوط.' }, { status: 500 });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const saveRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/settings/subscription_plans?updateMask.fieldPaths=plansJson&updateMask.fieldPaths=updatedAt`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            plansJson: { stringValue: JSON.stringify(plans) },
            updatedAt: { stringValue: new Date().toISOString() },
          },
        }),
      }
    );

    if (!saveRes.ok) {
      return NextResponse.json({ ok: false, error: 'تعذر حفظ الباقات في قاعدة البيانات.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, plans });
  } catch {
    return NextResponse.json({ ok: false, error: 'حدث خطأ أثناء حفظ الباقات.' }, { status: 500 });
  }
}
