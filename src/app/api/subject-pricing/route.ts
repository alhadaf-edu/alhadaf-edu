import { NextResponse } from 'next/server';
import { readJsonStore } from '@/lib/cloudinaryStore';
import { buildSubjectPrices, SUBJECT_PRICES_STORE_KEY } from '@/lib/subjectPricing';
import { SubjectSessionPrice, TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [teachers, savedPrices] = await Promise.all([
      readJsonStore<TeacherProfileData[]>('teachers_profiles', []),
      readJsonStore<SubjectSessionPrice[]>(SUBJECT_PRICES_STORE_KEY, []),
    ]);
    const prices = buildSubjectPrices(teachers, savedPrices);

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
