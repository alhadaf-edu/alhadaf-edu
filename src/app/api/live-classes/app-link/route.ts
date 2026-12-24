import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { doc, getDoc } from 'firebase/firestore';
import { authenticateLiveClassRequest } from '@/lib/liveClassAuth';
import { hashGuestInviteToken, matchesGuestInviteToken } from '@/lib/liveClassGuest';
import { createLiveKitToken } from '@/lib/livekit';
import {
  canJoinLiveClass,
  isLiveClassMarkedDeleted,
  readLiveClassDeletionState,
  LiveClassDeletionState,
} from '@/lib/liveClassRecipients';
import { db } from '@/lib/firebase';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { LiveClass } from '@/types';

export const dynamic = 'force-dynamic';

const LIVE_CLASSES_STORE_KEY = 'live_classes_store';
const APP_LINKS_STORE_KEY = 'live_class_app_links';
const APP_LINK_LIFETIME_MS = 15 * 60_000;

interface AppLinkGrant {
  codeHash: string;
  classId: string;
  userId: string;
  userName: string;
  userRole: string;
  userEmail: string;
  userCountry: string;
  expiresAt: number;
}

async function findClass(classId: string): Promise<LiveClass | undefined> {
  const classes = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
  const existing = classes.find((item) => item.id === classId);
  if (existing) return existing;
  if (!db) return undefined;
  const snapshot = await getDoc(doc(db, 'live_classes', classId));
  return snapshot.exists() ? snapshot.data() as LiveClass : undefined;
}

function classIsAvailable(liveClass: LiveClass, deleted: LiveClassDeletionState): boolean {
  const status = String(liveClass.status || '').toLowerCase();
  const scheduledAt = new Date(liveClass.scheduledAt).getTime();
  if (isLiveClassMarkedDeleted(liveClass, deleted)) return false;
  if (status === 'ended' || status === 'cancelled' || liveClass.endedAt) return false;
  if (status === 'live') return true;
  return !Number.isFinite(scheduledAt) || Date.now() < scheduledAt + 6 * 60 * 60 * 1000;
}

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const action = String(body?.action || '');

    if (action === 'issue') {
      const caller = await authenticateLiveClassRequest(request);
      if (!caller) return errorResponse('يجب تسجيل الدخول للانضمام من ZaiNote.', 401);

      const classId = String(body.classId || '');
      if (!classId) return errorResponse('معرف الحصة مطلوب.', 400);

      const [liveClass, deletionState] = await Promise.all([
        findClass(classId),
        readLiveClassDeletionState(),
      ]);
      if (
        !liveClass ||
        !classIsAvailable(liveClass, deletionState) ||
        !canJoinLiveClass(liveClass, caller)
      ) {
        return errorResponse('الحصة غير متاحة أو ليس لديك صلاحية دخولها.', 403);
      }
      if (liveClass.studentAccessMode === 'guest' && caller.role === 'STUDENT') {
        return errorResponse('هذه الحصة مخصصة لدخول الضيوف بموافقة المدرّس.', 403);
      }

      const code = randomBytes(32).toString('base64url');
      const now = Date.now();
      const grants = await readJsonStore<AppLinkGrant[]>(APP_LINKS_STORE_KEY, []);
      const retained = grants.filter((grant) => grant.expiresAt > now);
      retained.push({
        codeHash: hashGuestInviteToken(code),
        classId,
        userId: caller.uid,
        userName: caller.displayName,
        userRole: caller.role,
        userEmail: caller.email,
        userCountry: caller.country,
        expiresAt: now + APP_LINK_LIFETIME_MS,
      });

      if (!await writeJsonStore(APP_LINKS_STORE_KEY, retained)) {
        return errorResponse('تعذر تجهيز رابط ZaiNote. حاول مرة أخرى.', 503);
      }

      return NextResponse.json({ success: true, code, expiresInSeconds: APP_LINK_LIFETIME_MS / 1000 });
    }

    if (action === 'exchange') {
      const code = String(body.code || '');
      if (!/^[A-Za-z0-9_-]{43}$/.test(code)) return errorResponse('رابط الدخول غير صالح.', 400);

      const now = Date.now();
      const grants = await readJsonStore<AppLinkGrant[]>(APP_LINKS_STORE_KEY, []);
      const validGrants = grants.filter((grant) => grant.expiresAt > now);
      const grant = validGrants.find((g) => matchesGuestInviteToken(g.codeHash, code));
      if (!grant) return errorResponse('انتهت صلاحية الرابط. اضغط على زر فتح في ZaiNote لتوليد رابط جديد.', 410);

      const [liveClass, deletionState] = await Promise.all([
        findClass(grant.classId),
        readLiveClassDeletionState(),
      ]);
      if (validGrants.length !== grants.length) {
        await writeJsonStore(APP_LINKS_STORE_KEY, validGrants);
      }

      if (!liveClass || !classIsAvailable(liveClass, deletionState)) {
        return errorResponse('الحصة انتهت أو لم تعد متاحة.', 410);
      }

      const token = await createLiveKitToken({
        roomName: liveClass.roomName,
        userId: grant.userId,
        userName: grant.userName,
        userRole: grant.userRole,
        userEmail: grant.userEmail,
        userCountry: grant.userCountry as LiveClass['countryId'],
        classCountry: liveClass.countryId,
        isClassManager:
          grant.userRole === 'SUPER_ADMIN' ||
          grant.userRole === 'COUNTRY_SUPERVISOR' ||
          (grant.userRole === 'TEACHER' && grant.userId === liveClass.supervisorId),
        ttlSeconds: 30 * 60,
      });
      return NextResponse.json({ success: true, token });
    }

    return errorResponse('إجراء غير صالح.', 400);
  } catch (error) {
    console.error('Live class app-link request failed:', error);
    return errorResponse('تعذر تجهيز دخول ZaiNote.', 500);
  }
}
