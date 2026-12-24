import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { ALL_SUBJECTS_LABEL, buildSubjectPrices, normalizeSubjectName, SUBJECT_PRICES_STORE_KEY } from '@/lib/subjectPricing';
import { authenticateLiveClassRequest } from '@/lib/liveClassAuth';
import { SubjectSessionPrice, TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

const TEACHERS_KEY = 'teachers_profiles';

export async function GET(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req).catch(() => null);
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '')
      .trim()
      .toLowerCase();
    const isAdminOrSupervisor =
      adminEmail === ADMIN_EMAIL ||
      caller?.role === 'SUPER_ADMIN' ||
      caller?.role === 'COUNTRY_SUPERVISOR';
    const teacherUid = String(req.nextUrl.searchParams.get('teacherUid') || '').trim();
    const [teachers, savedPrices] = await Promise.all([
      readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []),
      readJsonStore<SubjectSessionPrice[]>(SUBJECT_PRICES_STORE_KEY, []),
    ]);
    if (teacherUid && !teachers.some((teacher) => teacher.uid === teacherUid)) {
      return NextResponse.json({ ok: false, error: 'المعلم المحدد غير موجود.' }, { status: 404 });
    }
    const prices = buildSubjectPrices(teachers, savedPrices, teacherUid || undefined);

    if (isAdminOrSupervisor) {
      return NextResponse.json({ ok: true, prices });
    }

    return NextResponse.json({
      ok: true,
      prices: prices.map(({ subject, priceSAR, priceEGP }) => ({
        subject,
        priceSAR,
        priceEGP,
      })),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'تعذر تحميل أسعار الحصص.' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(req).catch(() => null);
    const body = await req.json();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
    const teacherUid = String(body?.teacherUid || '').trim();
    const isAdminOrSupervisor =
      adminEmail === ADMIN_EMAIL ||
      caller?.role === 'SUPER_ADMIN' ||
      caller?.role === 'COUNTRY_SUPERVISOR';
    if (!isAdminOrSupervisor) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    if (!Array.isArray(body?.prices)) {
      return NextResponse.json({ ok: false, error: 'قائمة الأسعار غير صالحة.' }, { status: 400 });
    }

    const [teachers, savedPrices] = await Promise.all([
      readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []),
      readJsonStore<SubjectSessionPrice[]>(SUBJECT_PRICES_STORE_KEY, []),
    ]);
    const selectedTeacher = teacherUid
      ? teachers.find((teacher) => teacher.uid === teacherUid)
      : undefined;
    if (teacherUid && !selectedTeacher) {
      return NextResponse.json({ ok: false, error: 'المعلم المحدد غير موجود.' }, { status: 404 });
    }

    const prices: SubjectSessionPrice[] = [];
    const seenSubjects = new Set<string>();
    for (const item of body.prices) {
      const subject = String(item?.subject || '').trim();
      const normalized = subject.toLocaleLowerCase().replace(/\s+/g, ' ');
      const priceSAR = Number(item?.priceSAR);
      const priceEGP = Number(item?.priceEGP);
      const teacherPayoutSAR = Number(item?.teacherPayoutSAR);
      const teacherPayoutEGP = Number(item?.teacherPayoutEGP);

      if (
        !subject ||
        seenSubjects.has(normalized) ||
        ![priceSAR, priceEGP, teacherPayoutSAR, teacherPayoutEGP].every(
          (amount) => Number.isFinite(amount) && amount >= 0
        ) ||
        (priceSAR === 0 && priceEGP === 0) ||
        (selectedTeacher &&
          normalized !== normalizeSubjectName(ALL_SUBJECTS_LABEL) &&
          !selectedTeacher.subjects.some(
            (teacherSubject) => normalizeSubjectName(teacherSubject) === normalized
          ))
      ) {
        return NextResponse.json(
          { ok: false, error: `بيانات السعر غير صالحة للمادة: ${subject || 'غير محددة'}.` },
          { status: 400 }
        );
      }

      seenSubjects.add(normalized);
      prices.push({
        subject,
        ...(teacherUid ? { teacherUid } : {}),
        priceSAR,
        priceEGP,
        teacherPayoutSAR,
        teacherPayoutEGP,
        updatedAt: new Date().toISOString(),
      });
    }

    const retainedPrices = savedPrices.filter((price) =>
      teacherUid ? price.teacherUid !== teacherUid : Boolean(price.teacherUid)
    );
    const saved = await writeJsonStore(SUBJECT_PRICES_STORE_KEY, [...retainedPrices, ...prices]);
    if (!saved) {
      return NextResponse.json({ ok: false, error: 'تعذر حفظ أسعار المواد.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, prices });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'حدث خطأ أثناء حفظ أسعار المواد.' },
      { status: 500 }
    );
  }
}
