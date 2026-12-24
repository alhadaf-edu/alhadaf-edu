import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { sendPlatformAndTelegramNotification } from '@/lib/notify';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { ALL_SUBJECTS_LABEL, buildSubjectPrices, SUBJECT_PRICES_STORE_KEY, normalizeSubjectName } from '@/lib/subjectPricing';
import { BookingRequest, SubjectSessionPrice, TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

const BOOKINGS_KEY = 'bookings_requests';
const TEACHERS_KEY = 'teachers_profiles';

export async function GET(req: NextRequest) {
  try {
    const studentUid = req.nextUrl.searchParams.get('studentUid');
    const teacherUid = req.nextUrl.searchParams.get('teacherUid');
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '').trim().toLowerCase();

    const bookings = await readJsonStore<BookingRequest[]>(BOOKINGS_KEY, []);
    bookings.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    if (adminEmail === ADMIN_EMAIL) {
      return NextResponse.json({ ok: true, bookings });
    }
    if (studentUid) {
      return NextResponse.json({
        ok: true,
        bookings: bookings.filter((b) => b.studentUid === studentUid),
      });
    }
    if (teacherUid) {
      return NextResponse.json({
        ok: true,
        bookings: bookings.filter((b) => b.teacherUid === teacherUid),
      });
    }

    return NextResponse.json({ ok: true, bookings: [] });
  } catch {
    return NextResponse.json({ ok: false, bookings: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const studentUid = String(body?.studentUid || '').trim();
    const teacherUid = String(body?.teacherUid || '').trim();
    const subject = String(body?.subject || '').trim();

    if (!studentUid || !teacherUid || !subject) {
      return NextResponse.json(
        { ok: false, error: 'بيانات الحجز غير مكتملة.' },
        { status: 400 }
      );
    }

    const [teachers, configuredPrices] = await Promise.all([
      readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []),
      readJsonStore<SubjectSessionPrice[]>(SUBJECT_PRICES_STORE_KEY, []),
    ]);
    const teacher = teachers.find((t) => t.uid === teacherUid);
    if (!teacher) {
      return NextResponse.json({ ok: false, error: 'المعلم غير موجود أو لم يعد متاحاً.' }, { status: 404 });
    }

    const isAllSubjects = normalizeSubjectName(subject) === normalizeSubjectName(ALL_SUBJECTS_LABEL);
    if (
      !isAllSubjects &&
      !teacher.subjects.some((teacherSubject) => normalizeSubjectName(teacherSubject) === normalizeSubjectName(subject))
    ) {
      return NextResponse.json(
        { ok: false, error: 'المادة المحددة غير مسجلة لدى هذا المعلم.' },
        { status: 400 }
      );
    }
    if (isAllSubjects && !teacher.enableAllSubjectsPricing) {
      return NextResponse.json(
        { ok: false, error: 'خيار جميع المواد غير مفعل لهذا المعلم حالياً.' },
        { status: 400 }
      );
    }

    const subjectPrice = buildSubjectPrices(teachers, configuredPrices, teacherUid).find(
      (price) => normalizeSubjectName(price.subject) === normalizeSubjectName(subject)
    );
    if (!subjectPrice) {
      return NextResponse.json(
        { ok: false, error: 'لم يتم تحديد سعر لهذه المادة بعد. يرجى اختيار مادة أخرى أو التواصل مع الإدارة.' },
        { status: 400 }
      );
    }

    const newBooking: BookingRequest = {
      id: `bk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      studentUid,
      studentName: String(body?.studentName || 'طالب').trim(),
      studentPhone: body?.studentPhone || undefined,
      studentTelegramId: body?.studentTelegramId ? Number(body.studentTelegramId) : undefined,
      teacherUid,
      teacherName: String(body?.teacherName || teacher?.displayName || 'معلم').trim(),
      subject,
      notes: String(body?.notes || '').trim() || undefined,
      status: 'pending_teacher',
      priceSAR: subjectPrice.priceSAR,
      priceEGP: subjectPrice.priceEGP,
      teacherPayoutSAR: subjectPrice.teacherPayoutSAR,
      teacherPayoutEGP: subjectPrice.teacherPayoutEGP,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const existing = await readJsonStore<BookingRequest[]>(BOOKINGS_KEY, []);
    const saved = await writeJsonStore(BOOKINGS_KEY, [newBooking, ...existing]);
    if (!saved) {
      return NextResponse.json(
        { ok: false, error: 'تعذر حفظ طلب الحجز. لم يتم إرساله، يرجى المحاولة مرة أخرى.' },
        { status: 500 }
      );
    }

    // Notify Teacher in-app + Telegram with exact admin-approved teacher payout
    await sendPlatformAndTelegramNotification({
      userId: teacherUid,
      telegramId: teacher?.telegramId,
      title: 'طلب حصة جديد من طالب 🎓',
      body: `طلب الطالب <b>${newBooking.studentName}</b> حجز حصة في مادة <b>${newBooking.subject}</b>.\n💰 <b>أجرك المعتمد عن هذه الحصة:</b> ${newBooking.teacherPayoutSAR} ر.س / ${newBooking.teacherPayoutEGP} ج.م\nافتح لوحة المعلم للموافقة وتحديد الموعد إذا ناسبك الأجر.`,
      link: '/teacher?tab=bookings',
    });
    await sendPlatformAndTelegramNotification({
      userId: studentUid,
      telegramId: newBooking.studentTelegramId,
      title: 'تم إرسال طلب الحصة إلى المعلم 📚',
      body: `أرسلنا طلبك لحجز حصة في مادة <b>${newBooking.subject}</b> مع المعلم <b>${newBooking.teacherName}</b>.\n💰 سعر الحصة: ${newBooking.priceSAR} ر.س / ${newBooking.priceEGP} ج.م\nسنرسل لك إشعاراً عند موافقة المعلم أو تحديث حالة الطلب.`,
      link: `/teachers/${teacherUid}`,
    });

    return NextResponse.json({ ok: true, booking: newBooking });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'تعذر إرسال طلب الحجز.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const bookingId = String(body?.bookingId || '').trim();
    const action = String(body?.action || '').trim() as 'approve' | 'reject' | 'activate_payment';

    if (!bookingId || !action) {
      return NextResponse.json({ ok: false, error: 'بيانات التحديث غير مكتملة.' }, { status: 400 });
    }

    const bookings = await readJsonStore<BookingRequest[]>(BOOKINGS_KEY, []);
    const idx = bookings.findIndex((b) => b.id === bookingId);
    if (idx === -1) {
      return NextResponse.json({ ok: false, error: 'طلب الحجز غير موجود.' }, { status: 404 });
    }

    const current = bookings[idx];
    const teachers = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []);
    const teacher = teachers.find((t) => t.uid === current.teacherUid);

    if (action === 'approve') {
      const scheduledAt = String(body?.scheduledAt || '').trim();
      if (!scheduledAt) {
        return NextResponse.json(
          { ok: false, error: 'يرجى تحديد تاريخ ووقت الحصة عند الموافقة.' },
          { status: 400 }
        );
      }

      const updated: BookingRequest = {
        ...current,
        status: 'approved_awaiting_payment',
        scheduledAt,
        teacherNote: String(body?.teacherNote || '').trim() || undefined,
        meetingUrl: String(body?.meetingUrl || '').trim() || undefined,
        updatedAt: new Date().toISOString(),
      };
      bookings[idx] = updated;
      if (!await writeJsonStore(BOOKINGS_KEY, bookings)) {
        return NextResponse.json({ ok: false, error: 'تعذر حفظ تحديث الحجز.' }, { status: 500 });
      }

      const formattedDate = new Date(scheduledAt).toLocaleString('ar-EG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });

      await sendPlatformAndTelegramNotification({
        userId: current.studentUid,
        telegramId: current.studentTelegramId,
        title: 'تمت الموافقة على حجز الحصة وتحديد الموعد ✅',
        body: `وافق المعلم <b>${current.teacherName}</b> على حصتك في مادة <b>${current.subject}</b>.\n📅 الموعد: <b>${formattedDate}</b>\n💳 الخطوة التالية: أتمم الدفع (${updated.priceSAR} ر.س / ${updated.priceEGP} ج.م) لتأكيد الحجز والتواصل المباشر مع المعلم.`,
        link: `/teachers/${current.teacherUid}`,
      });

      return NextResponse.json({ ok: true, booking: updated });
    }

    if (action === 'reject') {
      const updated: BookingRequest = {
        ...current,
        status: 'rejected',
        teacherNote: String(body?.teacherNote || '').trim() || undefined,
        updatedAt: new Date().toISOString(),
      };
      bookings[idx] = updated;
      if (!await writeJsonStore(BOOKINGS_KEY, bookings)) {
        return NextResponse.json({ ok: false, error: 'تعذر حفظ تحديث الحجز.' }, { status: 500 });
      }

      await sendPlatformAndTelegramNotification({
        userId: current.studentUid,
        telegramId: current.studentTelegramId,
        title: 'اعتذار عن موعد الحصة',
        body: `نعتذر، لم يتمكن المعلم <b>${current.teacherName}</b> من قبول طلب الحصة في مادة <b>${current.subject}</b>. يمكنك اختيار موعد آخر أو معلم آخر.`,
        link: '/teachers',
      });

      return NextResponse.json({ ok: true, booking: updated });
    }

    if (action === 'activate_payment') {
      const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
      if (adminEmail !== ADMIN_EMAIL) {
        return NextResponse.json({ ok: false, error: 'غير مصرح لك بتفعيل الدفع.' }, { status: 403 });
      }

      const isAllSubjects = normalizeSubjectName(current.subject) === normalizeSubjectName(ALL_SUBJECTS_LABEL);
      const unlockedSubjects = isAllSubjects ? (teacher?.subjects || []) : [current.subject];
      const updated: BookingRequest = {
        ...current,
        status: 'active_paid',
        allSubjectsUnlocked: isAllSubjects,
        unlockedSubjects,
        updatedAt: new Date().toISOString(),
      };
      bookings[idx] = updated;
      if (!await writeJsonStore(BOOKINGS_KEY, bookings)) {
        return NextResponse.json({ ok: false, error: 'تعذر حفظ تحديث الحجز.' }, { status: 500 });
      }

      const formattedDate = updated.scheduledAt
        ? new Date(updated.scheduledAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })
        : 'تم التنسيق مع المعلم';
      const meetingLine = updated.meetingUrl ? `\n🔗 رابط الحصة: ${updated.meetingUrl}` : '';
      const noteLine = updated.teacherNote ? `\n📝 ملاحظة المعلم: ${updated.teacherNote}` : '';
      const priceLine = `\n💰 قيمة الحصة: ${updated.priceSAR} ر.س / ${updated.priceEGP} ج.م`;

      // Notify Student
      await sendPlatformAndTelegramNotification({
        userId: current.studentUid,
        telegramId: current.studentTelegramId,
        title: 'تم تأكيد دفعك وتفعيل الحصة بنجاح 🎉',
        body: `تم تأكيد اشتراكك وتفعيل الحصة مع المعلم <b>${current.teacherName}</b>.\n📚 المادة: <b>${current.subject}</b>${priceLine}\n📅 موعد الحصة: <b>${formattedDate}</b>${meetingLine}${noteLine}\n💬 يمكنك الآن مراسلة المعلم مباشرة من البريد الداخلي أو صفحة المعلم.`,
        link: `/teachers/${current.teacherUid}`,
      });

      // Notify Teacher
      await sendPlatformAndTelegramNotification({
        userId: current.teacherUid,
        telegramId: teacher?.telegramId,
        title: 'تم تأكيد دفع الطالب وتفعيل الحصة 💳',
        body: `أتمّ الطالب <b>${current.studentName}</b> الدفع وتم اعتماد الحصة من المشرفين.\n📚 المادة: <b>${current.subject}</b>${priceLine}\n📅 موعد الحصة: <b>${formattedDate}</b>${meetingLine}\n💬 يمكنك التواصل مع الطالب الآن عبر لوحة المعلم.`,
        link: '/teacher?tab=bookings',
      });

      return NextResponse.json({ ok: true, booking: updated });
    }

    return NextResponse.json({ ok: false, error: 'إجراء غير معروف.' }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: 'تعذر تحديث طلب الحجز.' }, { status: 500 });
  }
}
