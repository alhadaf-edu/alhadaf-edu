import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { sendPlatformAndTelegramNotification } from '@/lib/notify';
import { BookingRequest, DirectMessage, TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

const MESSAGES_KEY = 'direct_messages';
const BOOKINGS_KEY = 'bookings_requests';
const TEACHERS_KEY = 'teachers_profiles';

export async function GET(req: NextRequest) {
  try {
    const bookingId = String(req.nextUrl.searchParams.get('bookingId') || '').trim();
    if (!bookingId) {
      return NextResponse.json({ ok: false, messages: [] });
    }

    const all = await readJsonStore<DirectMessage[]>(MESSAGES_KEY, []);
    const list = all
      .filter((m) => m.bookingId === bookingId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    return NextResponse.json({ ok: true, messages: list });
  } catch {
    return NextResponse.json({ ok: false, messages: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const bookingId = String(body?.bookingId || '').trim();
    const senderUid = String(body?.senderUid || '').trim();
    const senderName = String(body?.senderName || 'مستخدم').trim();
    const senderRole = (body?.senderRole || 'student') as 'student' | 'teacher';
    const text = String(body?.text || '').trim();

    if (!bookingId || !senderUid || !text) {
      return NextResponse.json({ ok: false, error: 'الرسالة غير مكتملة.' }, { status: 400 });
    }

    const bookings = await readJsonStore<BookingRequest[]>(BOOKINGS_KEY, []);
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) {
      return NextResponse.json({ ok: false, error: 'الحجز غير موجود.' }, { status: 404 });
    }

    if (booking.status !== 'active_paid') {
      return NextResponse.json(
        { ok: false, error: 'يتاح التواصل المباشر بعد تأكيد الاشتراك والدفع للحصة.' },
        { status: 403 }
      );
    }

    const newMsg: DirectMessage = {
      id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      bookingId,
      senderUid,
      senderName,
      senderRole,
      text,
      createdAt: new Date().toISOString(),
    };

    const existing = await readJsonStore<DirectMessage[]>(MESSAGES_KEY, []);
    await writeJsonStore(MESSAGES_KEY, [...existing, newMsg]);

    // Notify recipient
    if (senderRole === 'teacher') {
      await sendPlatformAndTelegramNotification({
        userId: booking.studentUid,
        telegramId: booking.studentTelegramId,
        title: `رسالة جديدة من المعلم ${senderName} 💬`,
        body: text,
        link: '/inbox',
      });
    } else {
      const teachers = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []);
      const teacher = teachers.find((t) => t.uid === booking.teacherUid);
      await sendPlatformAndTelegramNotification({
        userId: booking.teacherUid,
        telegramId: teacher?.telegramId,
        title: `رسالة جديدة من الطالب ${senderName} 💬`,
        body: text,
        link: '/teacher',
      });
    }

    return NextResponse.json({ ok: true, message: newMsg });
  } catch {
    return NextResponse.json({ ok: false, error: 'تعذر إرسال الرسالة.' }, { status: 500 });
  }
}
