import { NextRequest } from 'next/server';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  ADMIN_EMAIL,
  FIREBASE_PROJECT_ID,
  getGoogleAccessToken,
  getServiceAccountCredentials,
} from '@/lib/firebaseAdmin';
import { normalizeRole, getUserCountry } from '@/lib/rbac';
import { readJsonStore } from '@/lib/cloudinaryStore';
import { CountryCode, StageType, TeacherProfileData, UserProfile } from '@/types';

export interface LiveClassCaller {
  uid: string;
  email: string;
  displayName: string;
  role: 'SUPER_ADMIN' | 'COUNTRY_SUPERVISOR' | 'TEACHER' | 'STUDENT';
  country: CountryCode;
  gradeNumber?: number;
  stage?: StageType;
  profile: Partial<UserProfile>;
}

function decodeFirestoreValue(value: any): any {
  if (!value || typeof value !== 'object') return value;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeFirestoreValue);
  if ('mapValue' in value) {
    return Object.fromEntries(
      Object.entries(value.mapValue.fields || {}).map(([key, item]) => [
        key,
        decodeFirestoreValue(item),
      ])
    );
  }
  return undefined;
}

function decodeFirestoreDocument(document: any): Partial<UserProfile> {
  const fields = document?.fields || {};
  return Object.fromEntries(
    Object.entries(fields)
      .map(([key, value]) => [key, decodeFirestoreValue(value)])
      .filter(([, value]) => value !== undefined)
  ) as Partial<UserProfile>;
}

async function getUserProfile(uid: string, idToken: string): Promise<Partial<UserProfile>> {
  const credentials = getServiceAccountCredentials();
  if (credentials) {
    try {
      const accessToken = await getGoogleAccessToken(
        credentials.clientEmail,
        credentials.privateKey,
        'https://www.googleapis.com/auth/datastore'
      );
      const response = await fetch(
        `https://firestore.googleapis.com/v1/projects/${credentials.projectId}/databases/(default)/documents/users/${encodeURIComponent(uid)}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(4000),
        }
      );
      if (response.ok) return decodeFirestoreDocument(await response.json());
    } catch (error) {
      console.warn('Admin profile lookup failed; retrying with the signed-in user token:', error);
    }
  }

  try {
    const response = await fetch(
      `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(uid)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(4000),
      }
    );
    if (response.ok) return decodeFirestoreDocument(await response.json());
    if (response.status !== 404) {
      console.warn('Authenticated Firestore profile lookup failed:', response.status);
    }
  } catch (error) {
    console.warn('Authenticated Firestore profile lookup failed:', error);
  }

  if (db) {
    try {
      const snapshot = await getDoc(doc(db, 'users', uid));
      if (snapshot.exists()) return snapshot.data() as UserProfile;
    } catch (error) {
      console.warn('Live class profile lookup failed:', error);
    }
  }

  return {};
}

export async function authenticateLiveClassRequest(
  request: NextRequest
): Promise<LiveClassCaller | null> {
  const authorization = request.headers.get('authorization') || '';
  const idToken = authorization.replace(/^Bearer\s+/i, '');
  if (!idToken) return null;

  const apiKey =
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
    'AIzaSyBXSQZOdkhcaEMYc1HTWWVYUM6YlxV4iXQ';
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!response.ok) return null;

  const authData = await response.json();
  const account = Array.isArray(authData?.users) ? authData.users[0] : null;
  const uid = String(account?.localId || '');
  if (!uid || account?.disabled) return null;

  const email = String(account.email || '').toLowerCase();
  const [profile, teachers] = await Promise.all([
    getUserProfile(uid, idToken),
    readJsonStore<TeacherProfileData[]>('teachers_profiles', [], { throwOnError: true }),
  ]);
  const registeredTeacher = teachers.some((teacher) => teacher.uid === uid);
  const profileIsTeacher =
    String(profile.accountType || '').toLowerCase() === 'teacher' ||
    normalizeRole(profile.role, email) === 'TEACHER';
  const role = email === ADMIN_EMAIL
    ? 'SUPER_ADMIN'
    : registeredTeacher || profileIsTeacher
      ? 'TEACHER'
      : normalizeRole(profile.role, email);

  if (String(profile.status || '').toLowerCase() === 'banned') return null;

  return {
    uid,
    email,
    displayName: String(profile.displayName || account.displayName || account.phoneNumber || email.split('@')[0] || 'مستخدم'),
    role,
    country: getUserCountry(profile),
    gradeNumber: Number(profile.gradeNumber ?? profile.gradeId) || undefined,
    stage: profile.stage,
    profile,
  };
}

export async function getLiveClassStudentProfiles(): Promise<Partial<UserProfile>[]> {
  const credentials = getServiceAccountCredentials();
  if (credentials) {
    const accessToken = await getGoogleAccessToken(
      credentials.clientEmail,
      credentials.privateKey,
      'https://www.googleapis.com/auth/datastore'
    );
    const profiles: Partial<UserProfile>[] = [];
    let pageToken = '';
    do {
      const query = new URLSearchParams({ pageSize: '1000' });
      if (pageToken) query.set('pageToken', pageToken);
      const response = await fetch(
        `https://firestore.googleapis.com/v1/projects/${credentials.projectId}/databases/(default)/documents/users?${query}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: 'no-store',
        }
      );
      if (!response.ok) break;
      const data = await response.json();
      profiles.push(...(data.documents || []).map(decodeFirestoreDocument));
      pageToken = data.nextPageToken || '';
    } while (pageToken);
    return profiles;
  }

  if (!db) return [];
  try {
    const snapshot = await getDocs(collection(db, 'users'));
    return snapshot.docs.map((item) => item.data() as UserProfile);
  } catch (error) {
    console.warn('Live class student lookup failed:', error);
    return [];
  }
}
