import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_EMAIL,
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    let uid = String(body?.uid || '').trim();
    const targetEmail = String(body?.email || '').trim();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();

    if (!uid && !targetEmail) {
      return NextResponse.json({ ok: false, error: 'معرّف المستخدم مفقود.' }, { status: 400 });
    }

    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك بتنفيذ هذا الإجراء.' }, { status: 403 });
    }

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({
        ok: true,
        authDeleted: false,
        needsServiceAccount: true,
        message: 'تم الحذف من لوحة الإدارة، لكن حذف الحساب من Firebase Authentication يتطلب إضافة FIREBASE_SERVICE_ACCOUNT_JSON في Vercel.',
      });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);

    const deleteByUid = async (localId: string) => {
      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects/${creds.projectId}/accounts:delete`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ localId }),
        }
      );
      return { ok: res.ok, data: await res.json() };
    };

    let result = uid ? await deleteByUid(uid) : { ok: false, data: { error: { message: 'USER_NOT_FOUND' } } };

    // If UID wasn't found in Auth and we have an email, look up by email and delete
    if (!result.ok && String(result.data?.error?.message || '').includes('USER_NOT_FOUND') && targetEmail) {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects/${creds.projectId}/accounts:lookup`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ email: [targetEmail] }),
        }
      );
      if (lookupRes.ok) {
        const lookupData = await lookupRes.json();
        const foundUid = lookupData?.users?.[0]?.localId;
        if (foundUid) {
          uid = foundUid;
          result = await deleteByUid(foundUid);
        }
      }
    }

    if (!result.ok) {
      const errMsg = String(result.data?.error?.message || '');
      if (!errMsg.includes('USER_NOT_FOUND')) {
        return NextResponse.json(
          { ok: false, authDeleted: false, error: errMsg || 'تعذر حذف المستخدم من Firebase Auth' },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      ok: true,
      authDeleted: true,
      message: 'تم حذف المستخدم نهائياً من الموقع ومن Firebase Authentication.',
    });
  } catch (err: any) {
    console.error('Admin delete user error:', err);
    return NextResponse.json(
      { ok: false, authDeleted: false, error: err?.message || 'حدث خطأ أثناء حذف المستخدم.' },
      { status: 500 }
    );
  }
}
