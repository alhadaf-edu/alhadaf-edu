import { NextRequest, NextResponse } from 'next/server';
import { CountryCode, LiveClass, TeacherProfileData } from '@/types';
import { db } from '@/lib/firebase';
import { collection, doc, setDoc, getDoc, getDocs, deleteDoc } from 'firebase/firestore';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { sendPlatformAndTelegramNotifications } from '@/lib/notify';
import { authenticateLiveClassRequest, getLiveClassStudentProfiles } from '@/lib/liveClassAuth';
import {
  canJoinLiveClass,
  DELETED_LIVE_CLASSES_STORE_KEY,
  getLiveClassRecipients,
  getLiveClassRoster,
  isLiveClassManager,
  isLiveClassMarkedDeleted,
  readLiveClassDeletionState,
} from '@/lib/liveClassRecipients';
import { getUserCountry, normalizeRole } from '@/lib/rbac';
import { normalizeSubjectName } from '@/lib/subjectPricing';
import { createGuestInviteToken, hashGuestInviteToken } from '@/lib/liveClassGuest';

export const dynamic = 'force-dynamic';

const LIVE_CLASSES_STORE_KEY = 'live_classes_store';
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '');

async function notifyStudentsAboutLiveClass(
  liveClass: LiveClass
): Promise<{ notifiedCount: number; notificationFailureCount: number; telegramFailureCount: number }> {
  const recipients = new Map<string, number | undefined>();

  if (liveClass.audienceMode === 'all_students' || !liveClass.audienceMode) {
    const profiles = await getLiveClassStudentProfiles();
    for (const profile of profiles) {
      if (
        !profile.uid ||
        normalizeRole(profile.role, profile.email) !== 'STUDENT' ||
        String(profile.status || '').toLowerCase() === 'banned' ||
        (getUserCountry(profile) !== liveClass.countryId && liveClass.countryId !== 'general') ||
        (Number(profile.gradeNumber ?? profile.gradeId) > 0 &&
          Number(profile.gradeNumber ?? profile.gradeId) !== liveClass.gradeNumber) ||
        (profile.stage && profile.stage !== liveClass.stage)
      ) {
        continue;
      }
      recipients.set(profile.uid, profile.telegramId);
    }
  } else {
    const allowedIds = new Set(liveClass.recipientStudentIds || []);
    const profiles = await getLiveClassStudentProfiles();
    for (const profile of profiles) {
      if (profile.uid && allowedIds.has(profile.uid)) {
        recipients.set(profile.uid, profile.telegramId);
      }
    }
    if (recipients.size < allowedIds.size) {
      const roster = await getLiveClassRoster(liveClass.subjectName);
      for (const student of getLiveClassRecipients(liveClass, roster)) {
        if (!recipients.has(student.uid)) recipients.set(student.uid, student.telegramId);
      }
    }
  }

  const classUrl = `${SITE_URL}/live-classes/${liveClass.id}`;
  const formattedDate = new Date(liveClass.scheduledAt).toLocaleString('ar-EG', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const result = await sendPlatformAndTelegramNotifications(
    Array.from(recipients.entries()).map(([uid, tgId]) => ({
        userId: uid,
        telegramId: tgId,
        title: `🎥 حصة مباشرة: ${liveClass.title}`,
        body: `أعلن المعلم/المشرف ${liveClass.supervisorName} عن حصة مباشرة في مادة ${liveClass.subjectName}.\n📅 الموعد: ${formattedDate}\n🔗 رابط دخول الحصة:\n${classUrl}`,
        link: `/live-classes/${liveClass.id}`,
      }))
  );
  return {
    notifiedCount: result.notificationCount,
    notificationFailureCount: result.notificationFailureCount,
    telegramFailureCount: result.telegramFailureCount,
  };
}

function getVisibleLiveClass(liveClass: LiveClass, caller: Awaited<ReturnType<typeof authenticateLiveClassRequest>>) {
  const visibleClass = { ...liveClass };
  delete visibleClass.guestInviteTokenHash;
  if (!caller || !isLiveClassManager(liveClass, caller)) delete visibleClass.recipientStudentIds;
  return visibleClass;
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
    const caller = await authenticateLiveClassRequest(req);
    if (!caller) {
      return NextResponse.json({ error: 'يجب تسجيل الدخول لعرض الحصص.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const requestedCountry = searchParams.get('targetCountry') as CountryCode | null;

    const effectiveCountry: string | 'all' =
      caller.role === 'SUPER_ADMIN' ? requestedCountry || 'all' : caller.country;

    const [deletionState, storedClasses] = await Promise.all([
      readLiveClassDeletionState(),
      readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []),
    ]);

    // Always try Cloudinary store first (persistent across serverless cold starts), then memory/Firestore
    let liveClasses = storedClasses;

    if (liveClasses.length === 0 && db) {
      const firestoreFetch = async () => {
        const list: LiveClass[] = [];
        const classesRef = collection(db, 'live_classes');
        const snap = await getDocs(classesRef);
        snap.forEach((docSnap) => {
          const item = docSnap.data() as LiveClass;
          if (isLiveClassMarkedDeleted(item, deletionState) || deletedClasses.has(item.id)) return;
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
    liveClasses = liveClasses.filter(
      (liveClass) => !deletedClasses.has(liveClass.id) && !isLiveClassMarkedDeleted(liveClass, deletionState)
    );

    // If specific id requested
    if (id) {
      const single = liveClasses.find(c => c.id === id);
      if (!single || !canJoinLiveClass(single, caller)) {
        return NextResponse.json({ error: 'الحصة غير موجودة أو ليس لديك صلاحية دخولها.' }, { status: 404 });
      }
      return NextResponse.json({
        success: true,
        count: 1,
        classes: [getVisibleLiveClass(single, caller)]
      });
    }

    // Country filter
    if (effectiveCountry !== 'all') {
      liveClasses = liveClasses.filter(c => c.countryId === effectiveCountry || c.countryId === 'general');
    }

    liveClasses = liveClasses.filter((liveClass) => canJoinLiveClass(liveClass, caller));

    // Sort by scheduledAt descending
    liveClasses.sort((a, b) => new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime());
    const visibleClasses = liveClasses.map((liveClass) => getVisibleLiveClass(liveClass, caller));

    return NextResponse.json({
      success: true,
      count: liveClasses.length,
      country: effectiveCountry,
      classes: visibleClasses,
      deletedIds: Array.from(new Set(deletionState.deletedIds.concat(Array.from(deletedClasses)))),
      // Timestamp so client can detect stale cache
      syncedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return NextResponse.json({
      success: false,
      error: err.message || 'تعذر تحميل الحصص المباشرة.',
    }, { status: 500 });
  }
}

/**
 * POST: Create a new live class
 */
export async function POST(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req);
    if (!caller) {
      return NextResponse.json({ error: 'يجب تسجيل الدخول لإنشاء حصة.' }, { status: 401 });
    }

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
    } = body;

    if (!title || !countryId || !scheduledAt) {
      return NextResponse.json(
        { error: 'الحقول المطلوبة: العنوان، الدولة، وموعد الحصة.' },
        { status: 400 }
      );
    }

    if (caller.role === 'STUDENT') {
      return NextResponse.json({ error: 'إدارة الحصص المباشرة متاحة للمعلمين والمشرفين فقط.' }, { status: 403 });
    }

    const teachers = await readJsonStore<TeacherProfileData[]>('teachers_profiles', []);
    const teacherProfile = caller.role === 'TEACHER'
      ? teachers.find((teacher) => teacher.uid === caller.uid)
      : undefined;
    if (caller.role === 'TEACHER' && !teacherProfile) {
      return NextResponse.json({ error: 'لم يتم العثور على ملف المعلم.' }, { status: 403 });
    }

    const selectedCountry = caller.role === 'SUPER_ADMIN'
      ? countryId as CountryCode
      : (teacherProfile?.country || caller.country);
    if (caller.role === 'COUNTRY_SUPERVISOR' && countryId !== caller.country) {
      return NextResponse.json({ error: 'لا يمكنك إنشاء حصة خارج دولتك.' }, { status: 403 });
    }

    if (
      caller.role === 'TEACHER' &&
      !teacherProfile?.subjects?.some(
        (subject) => normalizeSubjectName(subject) === normalizeSubjectName(subjectName || '')
      )
    ) {
      return NextResponse.json({ error: 'يمكنك إنشاء حصص للمواد المسجلة في ملفك كمعلم فقط.' }, { status: 403 });
    }

    const studentAccessMode = body.studentAccessMode === 'guest' ? 'guest' : 'account';
    const requestedAudienceMode = ['all_students', 'teacher_students', 'selected_students'].includes(body.audienceMode)
      ? body.audienceMode as LiveClass['audienceMode']
      : 'all_students';
    const audienceMode = studentAccessMode === 'guest' ? 'all_students' : requestedAudienceMode;
    const roster = audienceMode === 'all_students'
      ? []
      : await getLiveClassRoster(subjectName || 'المادة العامة', caller.role === 'TEACHER' ? caller.uid : undefined);
    let recipientStudentIds: string[] = [];

    if (audienceMode === 'teacher_students') {
      recipientStudentIds = roster.map((student) => student.uid);
      if (!recipientStudentIds.length) {
        return NextResponse.json({ error: 'لا يوجد طلاب مسجلون ومدفوعون لهذه المادة حتى الآن.' }, { status: 400 });
      }
    } else if (audienceMode === 'selected_students') {
      const requestedIds = Array.isArray(body.recipientStudentIds)
        ? Array.from(new Set<string>(
            body.recipientStudentIds.filter((id: unknown): id is string => typeof id === 'string')
          ))
        : [];
      const eligibleIds = new Set(roster.map((student) => student.uid));
      if (!requestedIds.length || requestedIds.some((uid) => !eligibleIds.has(uid))) {
        return NextResponse.json({ error: 'اختر طلابًا مسجلين ومدفوعي الاشتراك في هذه المادة فقط.' }, { status: 400 });
      }
      recipientStudentIds = requestedIds;
    }

    const classId = `class_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const roomName = `live_class_${classId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const guestInviteToken = studentAccessMode === 'guest' ? createGuestInviteToken() : undefined;

    const newClass: LiveClass = {
      id: classId,
      title: title.trim(),
      description: description?.trim() || '',
      countryId: selectedCountry,
      stage: stage || 'secondary',
      gradeNumber: Number(gradeNumber) || 1,
      subjectId: subjectId || 'general',
      subjectName: subjectName || 'المادة العامة',
      unitTitle: unitTitle?.trim() || '',
      scheduledAt,
      status: 'scheduled',
      roomName,
      supervisorId: caller.uid,
      supervisorName: caller.displayName,
      supervisorEmail: caller.email,
      supervisorCountry: selectedCountry,
      audienceMode,
      recipientStudentIds,
      studentAccessMode,
      ...(guestInviteToken ? { guestInviteTokenHash: hashGuestInviteToken(guestInviteToken) } : {}),
      attendeesCount: 0,
      attendees: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const stored = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
    const storedFiltered = stored.filter(m => m.id !== newClass.id);
    const saved = await writeJsonStore(LIVE_CLASSES_STORE_KEY, [newClass, ...storedFiltered]);
    if (!saved) {
      return NextResponse.json({ error: 'تعذر حفظ الحصة. يرجى المحاولة مرة أخرى.' }, { status: 500 });
    }

    memoryClasses.unshift(newClass);

    // 2. Non-blocking background Firestore sync
    if (db) {
      setDoc(doc(db, 'live_classes', newClass.id), newClass).catch((err) => {
        console.warn('Background firestore set notice:', err);
      });
    }

    // 3. Optionally notify students immediately with the live class link
    let notifiedCount = 0;
    let notificationFailureCount = 0;
    let telegramFailureCount = 0;
    let notificationError: string | undefined;
    if (body?.notifyStudents && studentAccessMode !== 'guest') {
      try {
        const result = await notifyStudentsAboutLiveClass(newClass);
        notifiedCount = result.notifiedCount;
        notificationFailureCount = result.notificationFailureCount;
        telegramFailureCount = result.telegramFailureCount;
        if (notifiedCount === 0) {
          notificationError = 'لم يتم العثور على طلاب مطابقين لنطاق الحصة لإرسال الإشعار إليهم.';
        } else if (notificationFailureCount || telegramFailureCount) {
          notificationError = [
            notificationFailureCount
              ? `لم يتم حفظ إشعار المنصة لـ ${notificationFailureCount} طالب بسبب حد التخزين.`
              : '',
            telegramFailureCount
              ? `تعذر إرسال تيليجرام إلى ${telegramFailureCount} طالب.`
              : '',
          ].filter(Boolean).join(' ');
        }
      } catch (error) {
        notificationError = error instanceof Error ? error.message : 'تعذر إرسال إشعارات الحصة.';
        console.error('Live class notification failed:', error);
      }
    }

    const { guestInviteTokenHash: _secret, ...visibleClass } = newClass;
    return NextResponse.json({
      success: true,
      message: 'تم جدولة الحصة الافتراضية بنجاح!',
      liveClass: visibleClass,
      ...(guestInviteToken
        ? { guestInviteUrl: `${SITE_URL}/live-classes/${encodeURIComponent(newClass.id)}/guest#invite=${encodeURIComponent(guestInviteToken)}` }
        : {}),
      notifiedCount,
      notificationFailureCount,
      telegramFailureCount,
      notificationError,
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
    const caller = await authenticateLiveClassRequest(req);
    if (!caller) {
      return NextResponse.json({ error: 'يجب تسجيل الدخول لتحديث الحصة.' }, { status: 401 });
    }

    const body = await req.json();
    const { id, classId, status, updates, action } = body;
    const targetId = id || classId;

    if (!targetId) {
      return NextResponse.json({ error: 'معرف الحصة مطلوب.' }, { status: 400 });
    }

    const stored = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
    const storedItem = stored.find((m) => m.id === targetId);
    const currentClass = storedItem || memoryClasses.find((m) => m.id === targetId);

    if (!currentClass) {
      return NextResponse.json({ error: 'الحصة غير موجودة.' }, { status: 404 });
    }
    if (!isLiveClassManager(currentClass, caller)) {
      return NextResponse.json({ error: 'ليس لديك صلاحية إدارة هذه الحصة.' }, { status: 403 });
    }

    if (action === 'notify_students') {
      const { notifiedCount, notificationFailureCount, telegramFailureCount } = await notifyStudentsAboutLiveClass(currentClass);
      return NextResponse.json({
        success: true,
        notifiedCount,
        notificationFailureCount,
        telegramFailureCount,
        message: 'تم إرسال رابط الحصة في إشعارات الطلاب على المنصة وتيليجرام!',
      });
    }

    const allowedStatuses = ['scheduled', 'live', 'ended', 'cancelled', 'SCHEDULED', 'LIVE', 'ENDED', 'CANCELLED'];
    if (status && !allowedStatuses.includes(status)) {
      return NextResponse.json({ error: 'حالة الحصة غير صحيحة.' }, { status: 400 });
    }

    const safeUpdates = updates && typeof updates === 'object'
      ? Object.fromEntries(
          Object.entries(updates).filter(([key]) =>
            ['title', 'description', 'attendeesCount', 'attendees', 'startedAt', 'endedAt'].includes(key)
          )
        )
      : {};
    const updatedClass: LiveClass = {
      ...currentClass,
      ...safeUpdates,
      ...(status ? { status } : {}),
      updatedAt: new Date().toISOString(),
    };
    const nextStored = [updatedClass, ...stored.filter((item) => item.id !== targetId)];
    const saved = await writeJsonStore(LIVE_CLASSES_STORE_KEY, nextStored);
    if (!saved) {
      return NextResponse.json({ error: 'تعذر حفظ تحديث الحصة.' }, { status: 500 });
    }

    const itemIdx = memoryClasses.findIndex((item) => item.id === targetId);
    if (itemIdx >= 0) memoryClasses[itemIdx] = updatedClass;
    else memoryClasses.unshift(updatedClass);

    if (db) {
      setDoc(doc(db, 'live_classes', targetId), updatedClass, { merge: true }).catch((error) => {
        console.warn('Live class Firestore update failed:', error);
      });
    }

    return NextResponse.json({
      success: true,
      message: 'تم تحديث حالة الحصة بنجاح',
      liveClass: getVisibleLiveClass(updatedClass, caller),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'تعذر تحديث الحصة.' }, { status: 500 });
  }
}

/**
 * DELETE: Delete a live class (or ALL classes if ?all=true)
 */
export async function DELETE(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req);
    if (!caller) {
      return NextResponse.json({ error: 'يجب تسجيل الدخول لحذف الحصص.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    const deleteAll = searchParams.get('all') === 'true';

    // ── DELETE ALL ─────────────────────────────────────────────────────────────
    if (deleteAll) {
      if (caller.role !== 'SUPER_ADMIN') {
        return NextResponse.json({ error: 'حذف جميع الحصص متاح للمشرف العام فقط.' }, { status: 403 });
      }
      const stored = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
      const allIds = Array.from(new Set([...memoryClasses, ...stored].map((item) => item.id)));
      const deletionState = await readLiveClassDeletionState();
      const deletedBefore = new Date().toISOString();
      const savedDeletionState = await writeJsonStore(
        DELETED_LIVE_CLASSES_STORE_KEY,
        {
          deletedIds: Array.from(new Set([...deletionState.deletedIds, ...allIds])),
          deletedBefore,
        }
      );
      if (!savedDeletionState) {
        return NextResponse.json({ error: 'تعذر حفظ علامة حذف الحصص؛ لم يتم تأكيد الحذف.' }, { status: 500 });
      }
      allIds.forEach(cid => deletedClasses.add(cid));
      const saved = await writeJsonStore(LIVE_CLASSES_STORE_KEY, []);
      if (!saved) {
        console.warn('Live class list cleanup failed; persistent deletion markers remain active.');
      }
      memoryClasses.splice(0, memoryClasses.length); // clear array in place

      if (db) {
        const classesRef = collection(db, 'live_classes');
        const snap = await withTimeout(getDocs(classesRef), 3000, null);
        if (snap) {
          const batch: Promise<void>[] = [];
          snap.forEach((docSnap) => {
            batch.push(deleteDoc(doc(db, 'live_classes', docSnap.id)));
          });
          const results = await Promise.allSettled(batch);
          const failedDeletes = results.filter((result) => result.status === 'rejected').length;
          if (failedDeletes) console.warn(`Failed to delete ${failedDeletes} live class Firestore records.`);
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

    const stored = await readJsonStore<LiveClass[]>(LIVE_CLASSES_STORE_KEY, []);
    let liveClass = stored.find((item) => item.id === id) || memoryClasses.find((item) => item.id === id);
    if (!liveClass && db) {
      const snapshot = await getDoc(doc(db, 'live_classes', id));
      if (snapshot.exists()) liveClass = snapshot.data() as LiveClass;
    }
    if (!liveClass) {
      return NextResponse.json({ error: 'الحصة غير موجودة.' }, { status: 404 });
    }
    if (!isLiveClassManager(liveClass, caller)) {
      return NextResponse.json({ error: 'ليس لديك صلاحية حذف هذه الحصة.' }, { status: 403 });
    }

    const deletionState = await readLiveClassDeletionState();
    const savedDeletionState = await writeJsonStore(
      DELETED_LIVE_CLASSES_STORE_KEY,
      { ...deletionState, deletedIds: Array.from(new Set([...deletionState.deletedIds, id])) }
    );
    if (!savedDeletionState) {
      return NextResponse.json({ error: 'تعذر حفظ علامة حذف الحصة؛ لم يتم تأكيد الحذف.' }, { status: 500 });
    }
    deletedClasses.add(id);
    const idx = memoryClasses.findIndex(m => m.id === id);
    if (idx >= 0) memoryClasses.splice(idx, 1);

    const remainingClasses = stored.concat(
      memoryClasses.filter((item) => !stored.some((storedItem) => storedItem.id === item.id))
    ).filter((item) => item.id !== id);
    const saved = await writeJsonStore(LIVE_CLASSES_STORE_KEY, remainingClasses);
    if (!saved) {
      console.warn(`Live class ${id} was hidden using its deletion marker, but list cleanup failed.`);
    }
    if (db) {
      try {
        await setDoc(
          doc(db, 'live_classes', id),
          { isDeleted: true, status: 'deleted', updatedAt: new Date().toISOString() },
          { merge: true }
        );
      } catch (error) {
        console.warn('Live class Firestore deletion marker failed:', error);
      }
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
