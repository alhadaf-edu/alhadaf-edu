import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { generateActivationCodeString, getPlanById } from '@/lib/subscriptions';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { ActivationCode, SubscriptionPlanId } from '@/types';

export const dynamic = 'force-dynamic';

const CODES_KEY = 'activation_codes';

export async function GET(req: NextRequest) {
  try {
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    const codes = await readJsonStore<ActivationCode[]>(CODES_KEY, []);
    codes.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return NextResponse.json({ ok: true, codes });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, codes: [], error: err?.message || 'تعذر جلب أكواد التفعيل.' },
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

    const planId = (body?.planId || 'term') as SubscriptionPlanId;
    const maxUses = Math.max(1, Number(body?.maxUses) || 1);
    const note = String(body?.note || '').trim();
    const targetUid = String(body?.targetUid || '').trim();
    const targetName = String(body?.targetName || '').trim();
    const createdBy = String(body?.createdBy || 'المشرف العام').trim();

    const plan = getPlanById(planId);
    const codeStr = generateActivationCodeString(planId);

    const newCode: ActivationCode = {
      code: codeStr,
      planId,
      durationDays: plan.durationDays || 30,
      maxUses,
      usedCount: 0,
      isActive: true,
      targetUid: targetUid || undefined,
      targetName: targetName || undefined,
      createdAt: new Date().toISOString(),
      createdBy,
      note: note || undefined,
    };

    const existing = await readJsonStore<ActivationCode[]>(CODES_KEY, []);
    const updated = [newCode, ...existing];
    const saved = await writeJsonStore(CODES_KEY, updated);

    if (!saved) {
      return NextResponse.json(
        { ok: false, error: 'تعذر حفظ الكود في التخزين السحابي.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, code: newCode });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'حدث خطأ أثناء توليد الكود.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    const code = String(body?.code || '').trim();
    const isActive = Boolean(body?.isActive);
    if (!code) {
      return NextResponse.json({ ok: false, error: 'الكود مفقود.' }, { status: 400 });
    }

    const existing = await readJsonStore<ActivationCode[]>(CODES_KEY, []);
    const updated = existing.map((c) => (c.code === code ? { ...c, isActive } : c));
    await writeJsonStore(CODES_KEY, updated);

    return NextResponse.json({ ok: true, isActive });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'تعذر تحديث حالة الكود.' },
      { status: 500 }
    );
  }
}
