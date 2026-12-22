import { NextRequest, NextResponse } from 'next/server';
import { createLiveKitToken } from '@/lib/livekit';
import { authenticateLiveClassRequest } from '@/lib/liveClassAuth';
import {
  canJoinLiveClass,
  isLiveClassManager,
  isLiveClassMarkedDeleted,
  readLiveClassDeletionState,
} from '@/lib/liveClassRecipients';
import { LiveClass } from '@/types';
import { readJsonStore } from '@/lib/cloudinaryStore';
import { db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';

export const dynamic = 'force-dynamic';
export const runtime = 'edge';

export async function POST(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req);
    if (!caller) {
      return NextResponse.json({ error: 'يجب تسجيل الدخول للانضمام إلى الحصة.' }, { status: 401 });
    }

    const body = await req.json();
    if (!body.classId) {
      return NextResponse.json({ error: 'معرف الحصة مطلوب للانضمام.' }, { status: 400 });
    }

    const [deletionState, stored] = await Promise.all([
      readLiveClassDeletionState(),
      readJsonStore<LiveClass[]>('live_classes_store', []),
    ]);
    let liveClass = stored.find((item) => item.id === body.classId);
    if (!liveClass && db) {
      const snapshot = await getDoc(doc(db, 'live_classes', body.classId));
      if (snapshot.exists()) liveClass = snapshot.data() as LiveClass;
    }
    if (
      !liveClass ||
      isLiveClassMarkedDeleted(liveClass, deletionState) ||
      !canJoinLiveClass(liveClass, caller)
    ) {
      return NextResponse.json({ error: 'الحصة غير موجودة أو ليس لديك صلاحية دخولها.' }, { status: 403 });
    }

    const isClassManager = isLiveClassManager(liveClass, caller);
    if (liveClass.studentAccessMode === 'guest' && caller.role === 'STUDENT') {
      return NextResponse.json(
        { error: 'تتطلب هذه الحصة رابط ضيف وموافقة المعلم قبل الدخول.' },
        { status: 403 }
      );
    }
    if (body.roomName !== liveClass.roomName) {
      return NextResponse.json({ error: 'اسم غرفة الحصة غير صالح.' }, { status: 400 });
    }

    const result = await createLiveKitToken({
      roomName: liveClass.roomName,
      userId: caller.uid,
      userName: caller.displayName,
      userRole: caller.role,
      userEmail: caller.email,
      userCountry: caller.country,
      classCountry: liveClass.countryId,
      isClassManager,
    });

    return NextResponse.json(result);
  } catch (err: any) {
    console.error('Error generating LiveKit token:', err);
    return NextResponse.json(
      { error: err.message || 'حدث خطأ أثناء إنشاء تصريح الدخول للغرفة الافتراضية.' },
      { status: 500 }
    );
  }
}
