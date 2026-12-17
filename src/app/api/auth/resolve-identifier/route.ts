import { NextRequest, NextResponse } from 'next/server';
import {
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const raw = String(body?.identifier || '').trim();
    if (!raw) {
      return NextResponse.json({ found: false }, { status: 400 });
    }

    if (raw.includes('@')) {
      return NextResponse.json({ found: true, authEmail: raw });
    }

    const digits = raw.replace(/\D/g, '').replace(/^00/, '');
    if (digits.length < 6) {
      return NextResponse.json({ found: false }, { status: 400 });
    }

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({ found: false, authEmail: `tgphone_${digits}@alhadaf.edu` });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const localNoZero = digits.replace(/^0+/, '');

    // Query Firestore `users` via REST runQuery on `phoneDigits`
    const runQuery = async (field: string, value: string) => {
      const res = await fetch(
        `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents:runQuery`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'users' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: field },
                  op: 'EQUAL',
                  value: { stringValue: value },
                },
              },
              limit: 1,
            },
          }),
          signal: AbortSignal.timeout(3000),
        }
      );
      if (!res.ok) return null;
      const rows = await res.json();
      const docFields = rows?.[0]?.document?.fields;
      if (!docFields) return null;
      return (
        docFields.authEmail?.stringValue ||
        docFields.email?.stringValue ||
        null
      );
    };

    let authEmail = await runQuery('phoneDigits', digits);
    if (!authEmail) {
      authEmail = await runQuery('phoneNumber', `+${digits}`);
    }

    // Fallback: if user typed local number without country code (e.g. 050... or 010...), check common prefixes
    if (!authEmail && localNoZero.length >= 8 && localNoZero.length <= 10) {
      for (const prefix of ['966', '20', '971', '965', '962', '974', '968', '973']) {
        authEmail = await runQuery('phoneDigits', `${prefix}${localNoZero}`);
        if (authEmail) break;
      }
    }

    return NextResponse.json({
      found: Boolean(authEmail),
      authEmail: authEmail || `tgphone_${digits}@alhadaf.edu`,
    });
  } catch {
    return NextResponse.json({ found: false }, { status: 500 });
  }
}
