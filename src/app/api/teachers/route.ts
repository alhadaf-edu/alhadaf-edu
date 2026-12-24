import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { authenticateLiveClassRequest } from '@/lib/liveClassAuth';
import { normalizeSubjectName } from '@/lib/subjectPricing';
import { TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

const TEACHERS_KEY = 'teachers_profiles';

function isTeacherVisibleToStudent(teacher: TeacherProfileData, studentUid?: string | null): boolean {
  const mode = teacher.visibilityMode || 'all';
  if (mode === 'hidden') return false;
  if (studentUid && Array.isArray(teacher.hiddenFromStudentIds) && teacher.hiddenFromStudentIds.includes(studentUid)) {
    return false;
  }
  if (mode === 'selected') {
    if (!studentUid) return false;
    return Array.isArray(teacher.visibleToStudentIds) && teacher.visibleToStudentIds.includes(studentUid);
  }
  return true;
}

export async function GET(req: NextRequest) {
  try {
    const uid = req.nextUrl.searchParams.get('uid');
    const country = req.nextUrl.searchParams.get('country');
    const studentUid = req.nextUrl.searchParams.get('studentUid');
    const includeHidden = req.nextUrl.searchParams.get('includeHidden') === '1';
    const teachers = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, [], { throwOnError: true });

    if (uid) {
      const teacher = teachers
        .filter((item) => item.uid === uid)
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0] || null;
      if (teacher && !includeHidden && !isTeacherVisibleToStudent(teacher, studentUid)) {
        return NextResponse.json({ ok: true, teacher: null, hidden: true });
      }
      return NextResponse.json({ ok: true, teacher });
    }

    const filtered = country && country !== 'all' && country !== 'general'
      ? teachers.filter((t) => t.country === country)
      : teachers;
    const latestByUid = new Map<string, TeacherProfileData>();
    for (const teacher of filtered) {
      const current = latestByUid.get(teacher.uid);
      if (!current || String(teacher.updatedAt || '') > String(current.updatedAt || '')) {
        latestByUid.set(teacher.uid, teacher);
      }
    }

    const result = Array.from(latestByUid.values()).filter((teacher) =>
      includeHidden ? true : isTeacherVisibleToStudent(teacher, studentUid)
    );

    return NextResponse.json({ ok: true, teachers: result });
  } catch (error) {
    console.error('Teacher profile read failed:', error);
    return NextResponse.json({ ok: false, error: 'تعذر تحميل ملفات المعلمين من التخزين.', teachers: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req);
    if (!caller) {
      return NextResponse.json({ ok: false, error: 'يجب تسجيل الدخول لحفظ ملف المعلم.' }, { status: 401 });
    }

    const body = await req.json();
    const uid = String(body?.uid || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'معرّف المعلم مفقود.' }, { status: 400 });
    }
    const isSupervisorOrAdmin = caller.role === 'SUPER_ADMIN' || caller.role === 'COUNTRY_SUPERVISOR';
    if (uid !== caller.uid && !isSupervisorOrAdmin) {
      return NextResponse.json({ ok: false, error: 'معرّف الملف لا يطابق الحساب المسجل.' }, { status: 403 });
    }
    const isTeacherOnboarding =
      String(body?.accountType || '').toLowerCase() === 'teacher' &&
      body?.agreedToCharter === true &&
      Array.isArray(body?.stages) && body.stages.length > 0 &&
      Array.isArray(body?.grades) && body.grades.length > 0 &&
      Array.isArray(body?.subjects) && body.subjects.length > 0 &&
      Boolean(String(body?.payoutAccount || '').trim());
    if (
      !isSupervisorOrAdmin &&
      caller.role !== 'TEACHER' &&
      String(caller.profile.accountType || '').toLowerCase() !== 'teacher' &&
      !isTeacherOnboarding
    ) {
      return NextResponse.json({ ok: false, error: 'ليس لديك صلاحية تعديل ملف هذا المعلم.' }, { status: 403 });
    }

    const existing = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, [], { throwOnError: true });
    const idx = existing.findIndex((t) => t.uid === uid);
    const current = idx >= 0 ? existing[idx] : undefined;
    const subjects: string[] = Array.isArray(body?.subjects)
      ? Array.from(new Map<string, string>(
          body.subjects
            .filter((subject: unknown): subject is string => typeof subject === 'string')
            .map((subject: string) => subject.trim())
            .filter(Boolean)
            .map((subject: string): [string, string] => [normalizeSubjectName(subject), subject])
        ).values())
      : current?.subjects || [];

    const profileData: TeacherProfileData = {
      ...current,
      uid,
      displayName: String(body?.displayName || current?.displayName || caller.displayName).trim(),
      photoURL: body?.photoURL || current?.photoURL || undefined,
      country: current?.country || caller.country,
      bio: body?.bio !== undefined ? String(body.bio).trim() : current?.bio || '',
      stages: Array.isArray(body?.stages) ? body.stages : current?.stages || [],
      grades: Array.isArray(body?.grades) ? body.grades : current?.grades || [],
      subjects,
      experienceYears: Number.isFinite(Number(body?.experienceYears))
        ? Number(body.experienceYears)
        : current?.experienceYears || 1,
      sessionPriceSAR: current?.sessionPriceSAR || 50,
      sessionPriceEGP: current?.sessionPriceEGP || 150,
      teacherPayoutSAR:
        current?.teacherPayoutSAR ?? current?.sessionPriceSAR ?? 50,
      teacherPayoutEGP:
        current?.teacherPayoutEGP ?? current?.sessionPriceEGP ?? 150,
      demoVideos: Array.isArray(body?.demoVideos) ? body.demoVideos : current?.demoVideos || [],
      telegramId: body?.telegramId ? Number(body.telegramId) : current?.telegramId,
      payoutMethod: body?.payoutMethod || current?.payoutMethod,
      payoutAccount: body?.payoutAccount !== undefined ? String(body.payoutAccount).trim() : current?.payoutAccount,
      payoutHolderName: body?.payoutHolderName !== undefined ? String(body.payoutHolderName).trim() : current?.payoutHolderName,
      agreedToCharter: body?.agreedToCharter !== undefined ? Boolean(body.agreedToCharter) : current?.agreedToCharter,
      agreedToCharterAt: body?.agreedToCharterAt || current?.agreedToCharterAt,
      visibilityMode: isSupervisorOrAdmin && body?.visibilityMode ? body.visibilityMode : current?.visibilityMode || 'all',
      visibleToStudentIds: isSupervisorOrAdmin && Array.isArray(body?.visibleToStudentIds)
        ? body.visibleToStudentIds
        : current?.visibleToStudentIds || [],
      hiddenFromStudentIds: isSupervisorOrAdmin && Array.isArray(body?.hiddenFromStudentIds)
        ? body.hiddenFromStudentIds
        : current?.hiddenFromStudentIds || [],
      enableAllSubjectsPricing: isSupervisorOrAdmin && body?.enableAllSubjectsPricing !== undefined
        ? Boolean(body.enableAllSubjectsPricing)
        : current?.enableAllSubjectsPricing || false,
      updatedAt: new Date().toISOString(),
    };

    const updatedTeachers = [profileData, ...existing.filter((teacher) => teacher.uid !== uid)];

    const saved = await writeJsonStore(TEACHERS_KEY, updatedTeachers);
    if (!saved) {
      return NextResponse.json({ ok: false, error: 'تعذر حفظ ملف المعلم.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, teacher: profileData });
  } catch (error) {
    console.error('Teacher profile save failed:', error);
    return NextResponse.json({ ok: false, error: 'حدث خطأ أثناء حفظ البيانات.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const caller = await authenticateLiveClassRequest(req);
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
    const isAuthorized =
      adminEmail === ADMIN_EMAIL ||
      caller?.role === 'SUPER_ADMIN' ||
      caller?.role === 'COUNTRY_SUPERVISOR';
    if (!isAuthorized) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    const uid = String(body?.uid || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'معرّف المعلم مفقود.' }, { status: 400 });
    }

    const existing = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, [], { throwOnError: true });
    const idx = existing.findIndex((t) => t.uid === uid);
    if (idx === -1) {
      return NextResponse.json({ ok: false, error: 'المعلم غير موجود.' }, { status: 404 });
    }

    const current = existing[idx];
    const updated: TeacherProfileData = {
      ...current,
      displayName: body?.displayName !== undefined ? String(body.displayName).trim() : current.displayName,
      bio: body?.bio !== undefined ? String(body.bio).trim() : current.bio,
      country: body?.country || current.country,
      stages: Array.isArray(body?.stages) ? body.stages : current.stages,
      grades: Array.isArray(body?.grades) ? body.grades : current.grades,
      subjects: Array.isArray(body?.subjects)
        ? body.subjects.map((s: any) => String(s || '').trim()).filter(Boolean)
        : current.subjects,
      experienceYears: body?.experienceYears !== undefined ? Number(body.experienceYears) || 1 : current.experienceYears,
      sessionPriceSAR: Number(body?.sessionPriceSAR ?? current.sessionPriceSAR) || 50,
      sessionPriceEGP: Number(body?.sessionPriceEGP ?? current.sessionPriceEGP) || 150,
      teacherPayoutSAR: Number(body?.teacherPayoutSAR ?? current.teacherPayoutSAR ?? current.sessionPriceSAR) || 40,
      teacherPayoutEGP: Number(body?.teacherPayoutEGP ?? current.teacherPayoutEGP ?? current.sessionPriceEGP) || 120,
      payoutMethod: body?.payoutMethod || current.payoutMethod,
      payoutAccount: body?.payoutAccount !== undefined ? String(body.payoutAccount).trim() : current.payoutAccount,
      payoutHolderName: body?.payoutHolderName !== undefined ? String(body.payoutHolderName).trim() : current.payoutHolderName,
      visibilityMode: body?.visibilityMode || current.visibilityMode || 'all',
      visibleToStudentIds: Array.isArray(body?.visibleToStudentIds) ? body.visibleToStudentIds : current.visibleToStudentIds || [],
      hiddenFromStudentIds: Array.isArray(body?.hiddenFromStudentIds) ? body.hiddenFromStudentIds : current.hiddenFromStudentIds || [],
      enableAllSubjectsPricing: body?.enableAllSubjectsPricing !== undefined
        ? Boolean(body.enableAllSubjectsPricing)
        : current.enableAllSubjectsPricing,
      updatedAt: new Date().toISOString(),
    };

    const nextList = [updated, ...existing.filter((t) => t.uid !== uid)];
    await writeJsonStore(TEACHERS_KEY, nextList);
    return NextResponse.json({ ok: true, teacher: updated });
  } catch (error) {
    console.error('Teacher profile update failed:', error);
    return NextResponse.json({ ok: false, error: 'تعذر تحديث بيانات المعلم.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req);
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '').trim().toLowerCase();
    const uid = String(req.nextUrl.searchParams.get('uid') || '').trim();
    const isAuthorized =
      adminEmail === ADMIN_EMAIL ||
      caller?.role === 'SUPER_ADMIN' ||
      caller?.role === 'COUNTRY_SUPERVISOR';
    if (!isAuthorized) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك بحذف صفحة المعلم.' }, { status: 403 });
    }
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'معرّف المعلم مفقود.' }, { status: 400 });
    }

    const existing = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, [], { throwOnError: true });
    const filtered = existing.filter((t) => t.uid !== uid);
    await writeJsonStore(TEACHERS_KEY, filtered);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Teacher delete failed:', error);
    return NextResponse.json({ ok: false, error: 'تعذر حذف صفحة المعلم.' }, { status: 500 });
  }
}
