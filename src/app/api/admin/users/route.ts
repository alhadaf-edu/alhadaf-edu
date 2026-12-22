import { NextRequest, NextResponse } from 'next/server';
import {
  getServiceAccountCredentials,
  getGoogleAccessToken,
} from '@/lib/firebaseAdmin';
import { readJsonStore } from '@/lib/cloudinaryStore';
import { authenticateLiveClassRequest } from '@/lib/liveClassAuth';
import { TeacherProfileData, UserProfile } from '@/types';

export const dynamic = 'force-dynamic';

function decodeFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return val;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return undefined;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(decodeFirestoreValue);
  }
  if ('mapValue' in val) {
    const obj: Record<string, any> = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      obj[k] = decodeFirestoreValue(v);
    }
    return obj;
  }
  return undefined;
}

function decodeFirestoreDoc(docItem: any): Record<string, any> {
  const obj: Record<string, any> = {};
  const fields = docItem?.fields || {};
  for (const [k, v] of Object.entries(fields)) {
    const decoded = decodeFirestoreValue(v);
    if (decoded !== undefined) obj[k] = decoded;
  }
  if (docItem?.name) {
    const parts = String(docItem.name).split('/');
    obj.uid = parts[parts.length - 1];
  }
  return obj;
}

export async function GET(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req);
    if (!caller || caller.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك بالوصول.' }, { status: 403 });
    }

    const creds = getServiceAccountCredentials();
    if (!creds) {
      return NextResponse.json({
        ok: false,
        needsServiceAccount: true,
        error: 'لم يتم العثور على FIREBASE_SERVICE_ACCOUNT_JSON في إعدادات الخادم.',
      }, { status: 503 });
    }

    const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
    const mergedMap = new Map<string, UserProfile>();

    // 1. Fetch users from Firestore `users` collection via Admin REST API
    try {
      let pageToken = '';
      do {
        const query = new URLSearchParams({ pageSize: '1000' });
        if (pageToken) query.set('pageToken', pageToken);
        const fsRes = await fetch(
          `https://firestore.googleapis.com/v1/projects/${creds.projectId}/databases/(default)/documents/users?${query}`,
          {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
          }
        );
        if (!fsRes.ok) {
          throw new Error(`Firestore users lookup failed with status ${fsRes.status}.`);
        }
        const fsData = await fsRes.json();
        const docs = Array.isArray(fsData?.documents) ? fsData.documents : [];
        for (const d of docs) {
          const decoded = decodeFirestoreDoc(d) as UserProfile;
          if (decoded.uid) {
            mergedMap.set(decoded.uid, decoded);
          }
        }
        pageToken = fsData.nextPageToken || '';
      } while (pageToken);
    } catch (err) {
      console.warn('Admin Firestore users fetch warning:', err);
    }

    // 2. Fetch all users from Firebase Authentication (`accounts:batchGet`)
    let nextPageToken = '';
    do {
      const query = new URLSearchParams({ maxResults: '1000' });
      if (nextPageToken) query.set('nextPageToken', nextPageToken);
      const authRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects/${creds.projectId}/accounts:batchGet?${query}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        }
      );
      if (!authRes.ok) {
        throw new Error(`Firebase Auth users lookup failed with status ${authRes.status}.`);
      }
      const authData = await authRes.json();
      const accounts = Array.isArray(authData?.users) ? authData.users : [];
      for (const acc of accounts) {
        const uid = String(acc.localId || '');
        if (!uid) continue;

        const existing = mergedMap.get(uid);
        const accEmail = acc.email || '';
        const isAdm = accEmail.toLowerCase() === caller.email.toLowerCase();
        const createdIso = acc.createdAt
          ? new Date(Number(acc.createdAt)).toISOString()
          : new Date().toISOString();

        if (existing) {
          if (!existing.email && accEmail) existing.email = accEmail;
          if (!existing.displayName && acc.displayName) existing.displayName = acc.displayName;
          if (!existing.phoneNumber && acc.phoneNumber) existing.phoneNumber = acc.phoneNumber;
          if (!existing.photoURL && acc.photoUrl) existing.photoURL = acc.photoUrl;
        } else {
          mergedMap.set(uid, {
            uid,
            email: accEmail,
            displayName: acc.displayName || acc.phoneNumber || accEmail.split('@')[0] || 'مستخدم',
            phoneNumber: acc.phoneNumber || undefined,
            photoURL: acc.photoUrl || undefined,
            role: isAdm ? 'superadmin' : 'student',
            status: acc.disabled ? 'banned' : 'active',
            savedLessons: [],
            quizHistory: [],
            createdAt: createdIso,
          });
        }
      }
      nextPageToken = authData.nextPageToken || '';
    } while (nextPageToken);

    const teachers = await readJsonStore<TeacherProfileData[]>('teachers_profiles', [], { throwOnError: true });
    const teacherUids = new Set(teachers.map((teacher) => teacher.uid));
    for (const user of Array.from(mergedMap.values())) {
      if (
        teacherUids.has(user.uid) ||
        String(user.accountType || '').toLowerCase() === 'teacher' ||
        String(user.role || '').toLowerCase() === 'teacher'
      ) {
        user.role = 'teacher';
        user.accountType = 'teacher';
      }
    }

    const users = Array.from(mergedMap.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );

    return NextResponse.json({ ok: true, count: users.length, users });
  } catch (err: any) {
    console.error('Admin users endpoint error:', err);
    return NextResponse.json(
      { ok: false, users: [], error: err?.message || 'تعذر جلب المستخدمين من Firebase.' },
      { status: 500 }
    );
  }
}
