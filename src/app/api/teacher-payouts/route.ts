import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { sendPlatformAndTelegramNotification } from '@/lib/notify';
import { BookingRequest, TeacherPayout, TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

const PAYOUTS_KEY = 'teacher_payouts';
const BOOKINGS_KEY = 'bookings_requests';
const TEACHERS_KEY = 'teachers_profiles';

function summarizeTeacher(
  teacher: TeacherProfileData,
  bookings: BookingRequest[],
  payouts: TeacherPayout[]
) {
  const paidBookings = bookings.filter(
    (b) => b.teacherUid === teacher.uid && b.status === 'active_paid'
  );
  const totalEarnedSAR = paidBookings.reduce(
    (sum, b) => sum + (Number(b.teacherPayoutSAR ?? b.priceSAR) || 0),
    0
  );
  const totalEarnedEGP = paidBookings.reduce(
    (sum, b) => sum + (Number(b.teacherPayoutEGP ?? b.priceEGP) || 0),
    0
  );

  const teacherPayouts = payouts.filter((p) => p.teacherUid === teacher.uid);
  const totalPaidSAR = teacherPayouts.reduce((sum, p) => sum + (Number(p.amountSAR) || 0), 0);
  const totalPaidEGP = teacherPayouts.reduce((sum, p) => sum + (Number(p.amountEGP) || 0), 0);

  return {
    uid: teacher.uid,
    displayName: teacher.displayName,
    country: teacher.country,
    sessionPriceSAR: teacher.sessionPriceSAR || 50,
    sessionPriceEGP: teacher.sessionPriceEGP || 150,
    teacherPayoutSAR: teacher.teacherPayoutSAR ?? teacher.sessionPriceSAR ?? 50,
    teacherPayoutEGP: teacher.teacherPayoutEGP ?? teacher.sessionPriceEGP ?? 150,
    payoutMethod: teacher.payoutMethod || '',
    payoutAccount: teacher.payoutAccount || '',
    payoutHolderName: teacher.payoutHolderName || '',
    telegramId: teacher.telegramId,
    paidSessionsCount: paidBookings.length,
    totalEarnedSAR,
    totalEarnedEGP,
    totalPaidSAR,
    totalPaidEGP,
    remainingSAR: Math.max(0, totalEarnedSAR - totalPaidSAR),
    remainingEGP: Math.max(0, totalEarnedEGP - totalPaidEGP),
  };
}

export async function GET(req: NextRequest) {
  try {
    const teacherUid = String(req.nextUrl.searchParams.get('teacherUid') || '').trim();
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '').trim().toLowerCase();

    const [payouts, bookings, teachers] = await Promise.all([
      readJsonStore<TeacherPayout[]>(PAYOUTS_KEY, []),
      readJsonStore<BookingRequest[]>(BOOKINGS_KEY, []),
      readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []),
    ]);

    if (adminEmail === ADMIN_EMAIL) {
      const teachersSummary = teachers.map((t) => summarizeTeacher(t, bookings, payouts));
      return NextResponse.json({
        ok: true,
        payouts: payouts.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        teachersSummary,
      });
    }

    if (teacherUid) {
      const teacher = teachers.find((t) => t.uid === teacherUid) || {
        uid: teacherUid,
        displayName: 'المعلم',
        country: 'sa' as const,
        bio: '',
        subjects: [],
        experienceYears: 1,
        sessionPriceSAR: 0,
        sessionPriceEGP: 0,
        demoVideos: [],
        updatedAt: '',
      };
      const summary = summarizeTeacher(teacher, bookings, payouts);
      const myPayouts = payouts
        .filter((p) => p.teacherUid === teacherUid)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      return NextResponse.json({ ok: true, payouts: myPayouts, summary });
    }

    return NextResponse.json({ ok: false, error: 'غير مصرح.' }, { status: 403 });
  } catch {
    return NextResponse.json({ ok: false, payouts: [], teachersSummary: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    const teacherUid = String(body?.teacherUid || '').trim();
    const payoutMode = body?.payoutMode === 'monthly' ? 'monthly' : 'per_session';
    const amountSAR = Math.max(0, Number(body?.amountSAR) || 0);
    const amountEGP = Math.max(0, Number(body?.amountEGP) || 0);
    const note = String(body?.note || '').trim();

    if (!teacherUid || (amountSAR <= 0 && amountEGP <= 0)) {
      return NextResponse.json(
        { ok: false, error: 'يرجى تحديد المعلم وقيمة المبلغ المحوّل.' },
        { status: 400 }
      );
    }

    const [teachers, payouts] = await Promise.all([
      readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []),
      readJsonStore<TeacherPayout[]>(PAYOUTS_KEY, []),
    ]);
    const teacher = teachers.find((t) => t.uid === teacherUid);
    if (!teacher) {
      return NextResponse.json({ ok: false, error: 'المعلم غير موجود.' }, { status: 404 });
    }

    const newPayout: TeacherPayout = {
      id: `pay_${Date.now()}`,
      teacherUid,
      teacherName: teacher.displayName,
      payoutMode,
      amountSAR,
      amountEGP,
      payoutMethod: teacher.payoutMethod || 'تحويل بنكي / محفظة',
      payoutAccount: teacher.payoutAccount || '',
      note: note || undefined,
      paidBy: 'المشرف العام',
      createdAt: new Date().toISOString(),
    };

    const saved = await writeJsonStore(PAYOUTS_KEY, [newPayout, ...payouts]);
    if (!saved) {
      return NextResponse.json({ ok: false, error: 'تعذر حفظ سجل التحويل.' }, { status: 500 });
    }

    const modeLabel = payoutMode === 'monthly' ? 'تسوية شهرية' : 'دفع أجر حصة';
    const amountStr = [
      amountSAR > 0 ? `${amountSAR} ر.س` : '',
      amountEGP > 0 ? `${amountEGP} ج.م` : '',
    ]
      .filter(Boolean)
      .join(' / ');

    await sendPlatformAndTelegramNotification({
      userId: teacher.uid,
      telegramId: teacher.telegramId,
      title: `تم تحويل مستحقاتك المالية (${modeLabel}) 💸`,
      body: `تم تحويل مبلغ <b>${amountStr}</b> إلى وسيلة الاستلام المسجلة لديك (${teacher.payoutMethod || 'غير محددة'}${teacher.payoutAccount ? ` — ${teacher.payoutAccount}` : ''}).${note ? `\n📝 ملاحظة: ${note}` : ''}`,
      link: '/teacher?tab=earnings',
    });

    return NextResponse.json({ ok: true, payout: newPayout });
  } catch {
    return NextResponse.json({ ok: false, error: 'تعذر تسجيل عملية التحويل.' }, { status: 500 });
  }
}
