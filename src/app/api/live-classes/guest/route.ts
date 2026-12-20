import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { doc, getDoc } from 'firebase/firestore';
import { authenticateLiveClassRequest } from '@/lib/liveClassAuth';
import { createGuestInviteToken, hashGuestInviteToken, matchesGuestInviteToken } from '@/lib/liveClassGuest';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { db } from '@/lib/firebase';
import { createLiveKitToken } from '@/lib/livekit';
import {
  isLiveClassManager,
  isLiveClassMarkedDeleted,
  readLiveClassDeletionState,
} from '@/lib/liveClassRecipients';
import { LiveClass } from '@/types';

export const dynamic = 'force-dynamic';

const LIVE_CLASSES_STORE_KEY = 'live_classes_store';
const GUEST_REQUESTS_STORE_KEY = 'live_class_guest_requests';
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '');

interface GuestRequest {
  id: string;
  classId: string;
  name: string;
  proofHash: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  expiresAt: string;
}

async function findClass(classId: string): Promise<LiveClass | undefined> {
  const stored = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
  const fromStore = stored.find((item) => item.id === classId);
  if (fromStore) return fromStore;
  if (!db) return undefined;
  const snapshot = await getDoc(doc(db, 'live_classes', classId));
  return snapshot.exists() ? snapshot.data() as LiveClass : undefined;
}

async function isClassAvailable(liveClass: LiveClass): Promise<boolean> {
  const deletionState = await readLiveClassDeletionState();
  const status = String(liveClass.status || '').toLowerCase();
  const scheduledAt = new Date(liveClass.scheduledAt).getTime();
  return liveClass.studentAccessMode === 'guest' &&
    !isLiveClassMarkedDeleted(liveClass, deletionState) &&
    status !== 'ended' && status !== 'cancelled' &&
    !liveClass.endedAt &&
    Number.isFinite(scheduledAt) &&
    Date.now() + 60_000 < scheduledAt + 2 * 60 * 60 * 1000;
}

function publicClass(liveClass: LiveClass) {
  const { guestInviteTokenHash: _secret, recipientStudentIds: _recipients, ...safeClass } = liveClass;
  return safeClass;
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = String(body.action || '');

    if (action === 'validate') {
      const classId = String(body.classId || '');
      const inviteToken = String(body.inviteToken || '');
      const liveClass = await findClass(classId);
      if (
        !liveClass ||
        !await isClassAvailable(liveClass) ||
        !matchesGuestInviteToken(liveClass.guestInviteTokenHash, inviteToken)
      ) {
        return jsonError('انتهت صلاحية رابط الدعوة أو لم يعد متاحًا.', 404);
      }
      return NextResponse.json({ success: true, liveClass: publicClass(liveClass) });
    }

    if (action === 'request') {
      const classId = String(body.classId || '');
      const inviteToken = String(body.inviteToken || '');
      const name = String(body.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      if (!classId || !name || name.length < 2) return jsonError('أدخل اسمًا صحيحًا للمتابعة.', 400);

      const liveClass = await findClass(classId);
      if (
        !liveClass ||
        !await isClassAvailable(liveClass) ||
        !matchesGuestInviteToken(liveClass.guestInviteTokenHash, inviteToken)
      ) {
        return jsonError('انتهت صلاحية رابط الدعوة أو لم يعد متاحًا.', 404);
      }

      const now = Date.now();
      const expiresAt = Math.min(now + 2 * 60 * 60 * 1000, new Date(liveClass.scheduledAt).getTime() + 2 * 60 * 60 * 1000);
      const requests = await readJsonStore<GuestRequest[]>(GUEST_REQUESTS_STORE_KEY, []);
      const proof = createGuestInviteToken();
      const guestRequest: GuestRequest = {
        id: randomBytes(18).toString('hex'),
        classId,
        name,
        proofHash: hashGuestInviteToken(proof),
        status: 'pending',
        requestedAt: new Date(now).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
      };
      const retained = requests.filter((item) => new Date(item.expiresAt).getTime() > now);
      if (!await writeJsonStore(GUEST_REQUESTS_STORE_KEY, [...retained, guestRequest])) {
        return jsonError('تعذر إرسال طلب الدخول. يرجى المحاولة مرة أخرى.', 503);
      }
      return NextResponse.json({ success: true, requestId: guestRequest.id, proof });
    }

    if (action === 'status') {
      const requestId = String(body.requestId || '');
      const proof = String(body.proof || '');
      const requests = await readJsonStore<GuestRequest[]>(GUEST_REQUESTS_STORE_KEY, []);
      const guestRequest = requests.find((item) => item.id === requestId);
      if (!guestRequest || !matchesGuestInviteToken(guestRequest.proofHash, proof)) {
        return jsonError('طلب الدخول غير صالح.', 403);
      }
      if (new Date(guestRequest.expiresAt).getTime() <= Date.now()) {
        return jsonError('انتهت صلاحية طلب الدخول.', 410);
      }
      const liveClass = await findClass(guestRequest.classId);
      if (!liveClass || !await isClassAvailable(liveClass)) {
        return jsonError('انتهت الحصة أو لم تعد متاحة.', 410);
      }
      if (guestRequest.status !== 'approved') {
        return NextResponse.json({ success: true, status: guestRequest.status });
      }
      const token = await createLiveKitToken({
        roomName: liveClass.roomName,
        userId: `guest_${guestRequest.id}`,
        userName: guestRequest.name,
        userRole: 'STUDENT',
        userCountry: liveClass.countryId,
        classCountry: liveClass.countryId,
        ttlSeconds: Math.min(
          2 * 60 * 60,
          Math.floor((new Date(liveClass.scheduledAt).getTime() + 2 * 60 * 60 * 1000 - Date.now()) / 1000)
        ),
      });
      return NextResponse.json({ success: true, status: 'approved', token });
    }

    if (action === 'list' || action === 'approve' || action === 'reject') {
      const caller = await authenticateLiveClassRequest(request);
      if (!caller) return jsonError('يجب تسجيل الدخول لإدارة طلبات الضيوف.', 401);
      const classId = String(body.classId || '');
      const liveClass = await findClass(classId);
      if (!liveClass || !isLiveClassManager(liveClass, caller)) {
        return jsonError('ليس لديك صلاحية إدارة طلبات هذه الحصة.', 403);
      }
      if (!await isClassAvailable(liveClass)) {
        return jsonError('الحصة انتهت أو لم تعد متاحة.', 410);
      }

      const requests = await readJsonStore<GuestRequest[]>(GUEST_REQUESTS_STORE_KEY, []);
      if (action === 'list') {
        return NextResponse.json({
          success: true,
          requests: requests
            .filter((item) => item.classId === classId && item.status === 'pending' && new Date(item.expiresAt).getTime() > Date.now())
            .map(({ id, name, requestedAt }) => ({ id, name, requestedAt })),
        });
      }

      const requestId = String(body.requestId || '');
      const index = requests.findIndex((item) => item.id === requestId && item.classId === classId);
      if (index < 0 || requests[index].status !== 'pending' || new Date(requests[index].expiresAt).getTime() <= Date.now()) {
        return jsonError('طلب الدخول غير موجود أو لم يعد معلقًا.', 404);
      }
      requests[index] = { ...requests[index], status: action === 'approve' ? 'approved' : 'rejected' };
      if (!await writeJsonStore(GUEST_REQUESTS_STORE_KEY, requests)) {
        return jsonError('تعذر تحديث طلب الدخول.', 503);
      }
      return NextResponse.json({ success: true });
    }

    return jsonError('إجراء غير صالح.', 400);
  } catch {
    return jsonError('تعذر معالجة طلب دخول الضيف.', 500);
  }
}
