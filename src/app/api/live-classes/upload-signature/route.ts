import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { authenticateLiveClassRequest } from '@/lib/liveClassAuth';
import {
  isLiveClassManager,
  isLiveClassMarkedDeleted,
  readLiveClassDeletionState,
} from '@/lib/liveClassRecipients';
import { readJsonStore } from '@/lib/cloudinaryStore';
import { LiveClass } from '@/types';

export const dynamic = 'force-dynamic';

const LIVE_CLASSES_STORE_KEY = 'live_classes_store';

export async function POST(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req);
    if (!caller) {
      return NextResponse.json({ error: 'يجب تسجيل الدخول لمشاركة ملف.' }, { status: 401 });
    }

    const { classId } = await req.json();
    if (typeof classId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(classId)) {
      return NextResponse.json({ error: 'معرف الحصة غير صالح.' }, { status: 400 });
    }

    const classes = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
    let liveClass = classes.find((item) => item.id === classId);
    if (!liveClass && db) {
      const snapshot = await getDoc(doc(db, 'live_classes', classId));
      if (snapshot.exists()) liveClass = snapshot.data() as LiveClass;
    }
    const deletionState = await readLiveClassDeletionState();
    if (
      !liveClass ||
      isLiveClassMarkedDeleted(liveClass, deletionState) ||
      !isLiveClassManager(liveClass, caller)
    ) {
      return NextResponse.json({ error: 'ليس لديك صلاحية مشاركة الملفات في هذه الحصة.' }, { status: 403 });
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json({ error: 'إعدادات تخزين الملفات غير مكتملة على الخادم.' }, { status: 503 });
    }
    const folder = `live_shares/${classId}`;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = crypto
      .createHash('sha1')
      .update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`)
      .digest('hex');

    return NextResponse.json({ cloudName, apiKey, folder, timestamp, signature });
  } catch (error) {
    console.error('Could not create Cloudinary upload signature:', error);
    return NextResponse.json({ error: 'تعذر تجهيز رفع الملف إلى Cloudinary.' }, { status: 500 });
  }
}
