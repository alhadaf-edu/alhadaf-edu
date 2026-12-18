import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { buildSubjectPrices, SUBJECT_PRICES_STORE_KEY } from '@/lib/subjectPricing';
import { SubjectSessionPrice, TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

const TEACHERS_KEY = 'teachers_profiles';

async function getSubjectPrices(): Promise<SubjectSessionPrice[]> {
  const [teachers, savedPrices] = await Promise.all([
    readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []),
    readJsonStore<SubjectSessionPrice[]>(SUBJECT_PRICES_STORE_KEY, []),
  ]);
  return buildSubjectPrices(teachers, savedPrices);
}

export async function GET(req: NextRequest) {
  try {
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '')
      .trim()
      .toLowerCase();
    const prices = await getSubjectPrices();

    if (adminEmail === ADMIN_EMAIL) {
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
    const body = await req.json();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    if (!Array.isArray(body?.prices)) {
      return NextResponse.json({ ok: false, error: 'قائمة الأسعار غير صالحة.' }, { status: 400 });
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
        (priceSAR === 0 && priceEGP === 0)
      ) {
        return NextResponse.json(
          { ok: false, error: `بيانات السعر غير صالحة للمادة: ${subject || 'غير محددة'}.` },
          { status: 400 }
        );
      }

      seenSubjects.add(normalized);
      prices.push({
        subject,
        priceSAR,
        priceEGP,
        teacherPayoutSAR,
        teacherPayoutEGP,
        updatedAt: new Date().toISOString(),
      });
    }

    const saved = await writeJsonStore(SUBJECT_PRICES_STORE_KEY, prices);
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
