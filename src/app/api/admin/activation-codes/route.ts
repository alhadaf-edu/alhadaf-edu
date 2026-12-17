import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_EMAIL,
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';
import { generateActivationCodeString, getPlanById } from '@/lib/subscriptions';
import { ActivationCode, SubscriptionPlanId } from '@/types';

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
      return NextResponse.json({ ok: false, codes: [], error: 'مفتاح الخدمة غير مضبوط.' }, { status: 500 });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/activation_codes?pageSize=200`,
      { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
    );

    if (!res.ok) {
      return NextResponse.json({ ok: true, codes: [] });
    }

    const data = await res.json();
    const docs = Array.isArray(data?.documents) ? data.documents : [];
    const codes: ActivationCode[] = docs.map((d: any) => {
      const obj: Record<string, any> = {};
      for (const [k, v] of Object.entries(d.fields || {})) {
        const val = decodeVal(v);
        if (val !== undefined) obj[k] = val;
      }
      if (!obj.code && d.name) {
        obj.code = String(d.name).split('/').pop();
      }
      return obj as ActivationCode;
    });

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

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({ ok: false, error: 'مفتاح الخدمة غير مضبوط.' }, { status: 500 });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const plan = getPlanById(planId);
    const codeStr = generateActivationCodeString(planId);
    const createdAt = new Date().toISOString();
    const durationDays = plan.durationDays || 30;

    const fields: Record<string, any> = {
      code: { stringValue: codeStr },
      planId: { stringValue: planId },
      durationDays: { integerValue: String(durationDays) },
      maxUses: { integerValue: String(maxUses) },
      usedCount: { integerValue: '0' },
      isActive: { booleanValue: true },
      createdAt: { stringValue: createdAt },
      createdBy: { stringValue: createdBy },
    };
    if (note) fields.note = { stringValue: note };
    if (targetUid) fields.targetUid = { stringValue: targetUid };
    if (targetName) fields.targetName = { stringValue: targetName };

    const saveRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/activation_codes?documentId=${encodeURIComponent(codeStr)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ fields }),
      }
    );

    if (!saveRes.ok) {
      const errText = await saveRes.text();
      return NextResponse.json(
        { ok: false, error: `تعذر حفظ الكود في قاعدة البيانات: ${errText}` },
        { status: 500 }
      );
    }

    const newCode: ActivationCode = {
      code: codeStr,
      planId,
      durationDays,
      maxUses,
      usedCount: 0,
      isActive: true,
      targetUid: targetUid || undefined,
      targetName: targetName || undefined,
      createdAt,
      createdBy,
      note: note || undefined,
    };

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

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({ ok: false, error: 'مفتاح الخدمة غير مضبوط.' }, { status: 500 });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    await fetch(
      `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/activation_codes/${encodeURIComponent(code)}?updateMask.fieldPaths=isActive`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: { isActive: { booleanValue: isActive } },
        }),
      }
    );

    return NextResponse.json({ ok: true, isActive });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'تعذر تحديث حالة الكود.' },
      { status: 500 }
    );
  }
}
