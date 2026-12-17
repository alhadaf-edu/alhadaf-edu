import { NextRequest, NextResponse } from 'next/server';
import { canManageLiveClass, canAccessCountry, normalizeRole, getUserCountry } from '@/lib/rbac';
import { BookingRequest, LiveClass, CountryCode } from '@/types';
import { db } from '@/lib/firebase';
import { collection, doc, setDoc, getDoc, getDocs, deleteDoc } from 'firebase/firestore';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { sendPlatformAndTelegramNotification } from '@/lib/notify';
import { getServiceAccountCredentials, getGoogleAccessToken } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

const LIVE_CLASSES_STORE_KEY = 'live_classes_store';
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '');

async function notifyStudentsAboutLiveClass(liveClass: LiveClass): Promise<number> {
  const recipients = new Map<string, number | undefined>();

  // 1. Students who have bookings with this teacher
  const bookings = await readJsonStore<BookingRequest[]>('bookings_requests', []);
  for (const b of bookings) {
    if (b.status === 'rejected') continue;
    if (b.teacherUid === liveClass.supervisorId || liveClass.supervisorId === 'admin') {
      if (b.studentUid) {
        recipients.set(b.studentUid, b.studentTelegramId);
      }
    }
  }

  // 2. Also include registered Telegram users from Firebase Auth so students get notified
  const creds = getServiceAccountCredentials();
  if (creds) {
    try {
      const accessToken = await getGoogleAccessToken(creds.clientEmail, creds.privateKey);
      const authRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects/${creds.projectId}/accounts:batchGet?maxResults=500`,
        { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }
      );
      if (authRes.ok) {
        const authData = await authRes.json();
        const accounts = Array.isArray(authData?.users) ? authData.users : [];
        for (const acc of accounts) {
          const email = String(acc?.email || '');
          const uid = String(acc?.localId || '');
          if (!uid || uid === liveClass.supervisorId) continue;
          const tgMatch = email.match(/^tg_(\d+)@/);
          const tgId = tgMatch ? Number(tgMatch[1]) : undefined;
          if (!recipients.has(uid)) {
            recipients.set(uid, tgId);
          }
        }
      }
    } catch {}
  }

  const classUrl = `${SITE_URL}/live-classes/${liveClass.id}`;
  const formattedDate = new Date(liveClass.scheduledAt).toLocaleString('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const tasks: Promise<void>[] = [];
  for (const [uid, tgId] of Array.from(recipients.entries())) {
    tasks.push(
      sendPlatformAndTelegramNotification({
        userId: uid,
        telegramId: tgId,
        title: `🎥 حصة مباشرة: ${liveClass.title}`,
        body: `أعلن المعلم <b>${liveClass.supervisorName}</b> عن حصة مباشرة في مادة <b>${liveClass.subjectName}</b>.\n📅 الموعد: <b>${formattedDate}</b>\n🔗 رابط دخول الحصة:\n${classUrl}`,
        link: `/live-classes/${liveClass.id}`,
      })
    );
  }
  await Promise.allSettled(tasks);
  return recipients.size;
}

// Resilient in-memory persistence across serverless invocations
declare global {
  var _alhadafLiveClasses: LiveClass[] | undefined;
  var _alhadafDeletedClasses: Set<string> | undefined;
}

if (!globalThis._alhadafLiveClasses) {
  globalThis._alhadafLiveClasses = [];
}

if (!globalThis._alhadafDeletedClasses) {
  globalThis._alhadafDeletedClasses = new Set<string>();
}

const memoryClasses = globalThis._alhadafLiveClasses;
const deletedClasses = globalThis._alhadafDeletedClasses;

// Fast timeout helper to prevent serverless Firestore hangs
async function withTimeout<T>(promise: Promise<T>, ms = 2000, fallback: T): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([
    promise.then((res) => {
      clearTimeout(timer);
      return res;
    }).catch(() => fallback),
    timeoutPromise
  ]);
}

/**
 * GET: List live classes — returns all classes for the student's country in real-time
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const userRole = searchParams.get('role');
    const userEmail = searchParams.get('email');
    const userCountry = (searchParams.get('country') || 'sa') as CountryCode;
    const requestedCountry = searchParams.get('targetCountry') as CountryCode | null;

    const normRole = normalizeRole(userRole, userEmail);

    let effectiveCountry: CountryCode | 'all' = 'all';
    if (normRole === 'SUPER_ADMIN') {
      effectiveCountry = requestedCountry || 'all';
    } else {
      // Both COUNTRY_SUPERVISOR and STUDENT see their own country
      effectiveCountry = userCountry;
    }

    // Always try Cloudinary store first (persistent across serverless cold starts), then memory/Firestore
    let liveClasses: LiveClass[] = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);

    if (liveClasses.length === 0 && db) {
      const firestoreFetch = async () => {
        const list: LiveClass[] = [];
        const classesRef = collection(db, 'live_classes');
        const snap = await getDocs(classesRef);
        snap.forEach((docSnap) => {
          const item = docSnap.data() as LiveClass;
          if ((item as any).isDeleted || deletedClasses.has(item.id)) return;
          list.push(item);
          const idx = memoryClasses.findIndex(m => m.id === item.id);
          if (idx >= 0) { memoryClasses[idx] = item; }
          else { memoryClasses.push(item); }
        });
        return list;
      };

      const firestoreList = await withTimeout(firestoreFetch(), 3000, []);
      if (firestoreList.length > 0) {
        liveClasses = firestoreList;
      } else {
        liveClasses = [...memoryClasses];
      }
    } else if (liveClasses.length === 0) {
      liveClasses = [...memoryClasses];
    }

    // Filter out deleted classes
    liveClasses = liveClasses.filter(c => !deletedClasses.has(c.id) && !(c as any).isDeleted);

    // If specific id requested
    if (id) {
      const single = liveClasses.find(c => c.id === id);
      return NextResponse.json({
        success: true,
        count: single ? 1 : 0,
        deleted: deletedClasses.has(id),
        classes: single ? [single] : []
      });
    }

    // Country filter
    if (effectiveCountry !== 'all') {
      liveClasses = liveClasses.filter(c => c.countryId === effectiveCountry);
    }

    // Sort by scheduledAt descending
    liveClasses.sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime());

    return NextResponse.json({
      success: true,
      count: liveClasses.length,
      country: effectiveCountry,
      classes: liveClasses,
      deletedIds: Array.from(deletedClasses),
      // Timestamp so client can detect stale cache
      syncedAt: new Date().toISOString()
    });
  } catch (err: any) {
    const valid = memoryClasses.filter(c => !deletedClasses.has(c.id));
    return NextResponse.json({
      success: true,
      count: valid.length,
      classes: valid,
      deletedIds: Array.from(deletedClasses),
      syncedAt: new Date().toISOString()
    });
  }
}

/**
 * POST: Create a new live class
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { 
      title, 
      description, 
      countryId, 
      stage, 
      gradeNumber, 
      subjectId, 
      subjectName, 
      unitTitle, 
      scheduledAt, 
      creatorId, 
      creatorName, 
      creatorEmail, 
      creatorRole, 
      creatorCountry 
    } = body;

    if (!title || !countryId || !scheduledAt) {
      return NextResponse.json(
        { error: 'الحقول المطلوبة: العنوان، الدولة، وموعد الحصة.' },
        { status: 400 }
      );
    }

    const classId = body.id || `class_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const roomName = body.roomName || `live_class_${classId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

    const newClass: LiveClass = {
      id: classId,
      title: title.trim(),
      description: description?.trim() || '',
      countryId: countryId as CountryCode,
      stage: stage || 'secondary',
      gradeNumber: Number(gradeNumber) || 1,
      subjectId: subjectId || 'general',
      subjectName: subjectName || 'المادة العامة',
      unitTitle: unitTitle?.trim() || '',
      scheduledAt,
      status: 'scheduled',
      roomName,
      supervisorId: creatorId || 'admin',
      supervisorName: creatorName || 'المشرف',
      supervisorEmail: creatorEmail || '',
      supervisorCountry: (creatorCountry || countryId) as CountryCode,
      attendeesCount: 0,
      attendees: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 1. Store in server memory + persistent Cloudinary store
    const existingIdx = memoryClasses.findIndex(m => m.id === newClass.id);
    if (existingIdx >= 0) {
      memoryClasses[existingIdx] = newClass;
    } else {
      memoryClasses.unshift(newClass);
    }

    const stored = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
    const storedFiltered = stored.filter(m => m.id !== newClass.id);
    await writeJsonStore(LIVE_CLASSES_STORE_KEY, [newClass, ...storedFiltered]);

    // 2. Non-blocking background Firestore sync
    if (db) {
      setDoc(doc(db, 'live_classes', newClass.id), newClass).catch((err) => {
        console.warn('Background firestore set notice:', err);
      });
    }

    // 3. Optionally notify students immediately with the live class link
    let notifiedCount = 0;
    if (body?.notifyStudents) {
      notifiedCount = await notifyStudentsAboutLiveClass(newClass);
    }

    return NextResponse.json({
      success: true,
      message: 'تم جدولة الحصة الافتراضية بنجاح!',
      liveClass: newClass,
      notifiedCount,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'حدث خطأ أثناء إنشاء الحصة' }, { status: 500 });
  }
}

/**
 * PUT: Update live class status (start, end, update info)
 */
export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, classId, status, updates, action } = body;
    const targetId = id || classId;

    if (!targetId) {
      return NextResponse.json({ error: 'معرف الحصة مطلوب.' }, { status: 400 });
    }

    const stored = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
    const storedItem = stored.find((m) => m.id === targetId);

    if (action === 'notify_students') {
      const targetClass = storedItem || memoryClasses.find((m) => m.id === targetId);
      if (!targetClass) {
        return NextResponse.json({ error: 'الحصة غير موجودة.' }, { status: 404 });
      }
      const notifiedCount = await notifyStudentsAboutLiveClass(targetClass);
      return NextResponse.json({
        success: true,
        notifiedCount,
        message: 'تم إرسال رابط الحصة في إشعارات الطلاب على المنصة وتيليجرام!',
      });
    }

    const itemIdx = memoryClasses.findIndex(m => m.id === targetId);
    let updatedClass: LiveClass | null = null;

    if (itemIdx >= 0) {
      memoryClasses[itemIdx] = {
        ...memoryClasses[itemIdx],
        ...(updates || {}),
        ...(status ? { status } : {}),
        updatedAt: new Date().toISOString()
      };
      updatedClass = memoryClasses[itemIdx];
    } else if (storedItem) {
      updatedClass = {
        ...storedItem,
        ...(updates || {}),
        ...(status ? { status } : {}),
        updatedAt: new Date().toISOString()
      };
    }

    if (updatedClass) {
      const nextStored = stored.map((m) => (m.id === targetId ? updatedClass! : m));
      await writeJsonStore(LIVE_CLASSES_STORE_KEY, nextStored);
    }

    if (db) {
      const payload = {
        ...(updates || {}),
        ...(status ? { status } : {}),
        updatedAt: new Date().toISOString()
      };
      setDoc(doc(db, 'live_classes', targetId), payload, { merge: true }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      message: 'تم تحديث حالة الحصة بنجاح',
      liveClass: updatedClass
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * DELETE: Delete a live class (or ALL classes if ?all=true)
 */
export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const deleteAll = searchParams.get('all') === 'true';

    // ── DELETE ALL ─────────────────────────────────────────────────────────────
    if (deleteAll) {
      const allIds = memoryClasses.map(c => c.id);
      allIds.forEach(cid => deletedClasses.add(cid));
      memoryClasses.splice(0, memoryClasses.length); // clear array in place
      await writeJsonStore(LIVE_CLASSES_STORE_KEY, []);

      if (db) {
        const classesRef = collection(db, 'live_classes');
        const snap = await withTimeout(getDocs(classesRef), 3000, null);
        if (snap) {
          const batch: Promise<void>[] = [];
          snap.forEach((docSnap) => {
            batch.push(deleteDoc(doc(db, 'live_classes', docSnap.id)));
          });
          await Promise.allSettled(batch);
        }
      }

      return NextResponse.json({
        success: true,
        deletedCount: allIds.length,
        message: 'تم حذف جميع الحصص من جميع الأجهزة والطلاب.'
      });
    }

    // ── DELETE SINGLE ──────────────────────────────────────────────────────────
    if (!id) {
      return NextResponse.json({ error: 'معرف الحصة مطلوب للحذف.' }, { status: 400 });
    }

    deletedClasses.add(id);
    const idx = memoryClasses.findIndex(m => m.id === id);
    if (idx >= 0) memoryClasses.splice(idx, 1);

    const stored = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
    await writeJsonStore(LIVE_CLASSES_STORE_KEY, stored.filter((m) => m.id !== id));

    if (db) {
      deleteDoc(doc(db, 'live_classes', id)).catch(() => {});
      setDoc(doc(db, 'live_classes', id), { isDeleted: true, status: 'deleted' }, { merge: true }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      deletedId: id,
      message: 'تم حذف الحصة بنجاح من جميع الأجهزة.'
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
