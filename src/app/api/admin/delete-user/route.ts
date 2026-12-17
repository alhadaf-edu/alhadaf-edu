import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_EMAIL,
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const uid = String(body?.uid || '').trim();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();

    if (!uid) {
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
        message: 'تم الحذف من قاعدة البيانات، لكن حذف الحساب من Firebase Authentication يتطلب إضافة FIREBASE_SERVICE_ACCOUNT_JSON في Vercel.',
      });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const deleteRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects/${creds.projectId}/accounts:delete`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ localId: uid }),
      }
    );

    const deleteData = await deleteRes.json();
    if (!deleteRes.ok) {
      const errMsg = String(deleteData?.error?.message || '');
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
      message: 'تم حذف المستخدم نهائياً من قاعدة البيانات ومن Firebase Authentication.',
    });
  } catch (err: any) {
    console.error('Admin delete user error:', err);
    return NextResponse.json(
      { ok: false, authDeleted: false, error: err?.message || 'حدث خطأ أثناء حذف المستخدم.' },
      { status: 500 }
    );
  }
}
