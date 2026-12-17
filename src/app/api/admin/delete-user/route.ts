import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || process.env.NEXT_PUBLIC_ADMIN_EMAIL || 'alhadaafpro@gmail.com').toLowerCase();
const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'alhadaf-edu';

function getServiceAccountCredentials(): { clientEmail: string; privateKey: string; projectId: string } | null {
  const jsonStr = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.client_email && parsed.private_key) {
        return {
          clientEmail: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
          projectId: parsed.project_id || PROJECT_ID,
        };
      }
    } catch {}
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (clientEmail && privateKey) {
    return {
      clientEmail,
      privateKey: privateKey.replace(/\\n/g, '\n'),
      projectId: PROJECT_ID,
    };
  }

  return null;
}

async function getGoogleAccessToken(clientEmail: string, privateKey: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
  const claim = Buffer.from(
    JSON.stringify({
      iss: clientEmail,
      scope: 'https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/firebase',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  ).toString('base64url');

  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  const signature = signer.sign(privateKey, 'base64url');
  const jwt = `${signingInput}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(tokenData?.error_description || 'فشل الحصول على رمز صلاحيات Firebase Admin');
  }
  return tokenData.access_token;
}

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
      // USER_NOT_FOUND means already deleted from Auth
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
