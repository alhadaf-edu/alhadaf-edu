import { NextResponse } from 'next/server';
import {
  ADMIN_EMAIL,
  getGoogleAccessToken,
  getServiceAccountCredentials,
} from '@/lib/firebaseAdmin';
import { readJsonStore } from '@/lib/cloudinaryStore';
import { BookingRequest, SubscriptionInfo, TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [subsMap, bookings, teachers] = await Promise.all([
      readJsonStore<Record<string, SubscriptionInfo>>('user_subscriptions', {}),
      readJsonStore<BookingRequest[]>('bookings_requests', []),
      readJsonStore<TeacherProfileData[]>('teachers_profiles', []),
    ]);

    const teacherUids = new Set(teachers.map((t) => t.uid));
    let registeredUsersCount = 0;
    let registeredStudentsCount = 0;

    const creds = getServiceAccountCredentials();
    if (creds) {
      try {
        const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
        const authRes = await fetch(
          `https://identitytoolkit.googleapis.com/v1/projects/${creds.projectId}/accounts:batchGet?maxResults=1000`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: 'no-store',
            signal: AbortSignal.timeout(5000),
          }
        );
        if (authRes.ok) {
          const authData = await authRes.json();
          const accounts = Array.isArray(authData?.users) ? authData.users : [];
          registeredUsersCount = accounts.length;
          registeredStudentsCount = accounts.filter((acc: any) => {
            const uid = String(acc?.localId || '');
            const email = String(acc?.email || '').toLowerCase();
            if (!uid || email === ADMIN_EMAIL) return false;
            if (teacherUids.has(uid)) return false;
            return true;
          }).length;
        }
      } catch {}
    }

    const now = Date.now();
    const activeSubscriberUids = new Set<string>();
    for (const [uid, sub] of Object.entries(subsMap || {})) {
      if (sub?.status === 'active' && (!sub.expiresAt || new Date(sub.expiresAt).getTime() > now)) {
        activeSubscriberUids.add(uid);
      }
    }
    for (const booking of bookings) {
      if (booking.status === 'active_paid' && booking.studentUid) {
        activeSubscriberUids.add(booking.studentUid);
      }
    }

    return NextResponse.json({
      ok: true,
      registeredUsersCount,
      registeredStudentsCount,
      activeSubscribersCount: activeSubscriberUids.size,
      teachersCount: teachers.length,
    });
  } catch {
    return NextResponse.json({
      ok: false,
      registeredUsersCount: 0,
      registeredStudentsCount: 0,
      activeSubscribersCount: 0,
      teachersCount: 0,
    });
  }
}
