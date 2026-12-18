import { NextRequest, NextResponse } from 'next/server';
import { authenticateLiveClassRequest } from '@/lib/liveClassAuth';
import { getLiveClassRoster } from '@/lib/liveClassRecipients';
import { readJsonStore } from '@/lib/cloudinaryStore';
import { TeacherProfileData } from '@/types';
import { normalizeSubjectName } from '@/lib/subjectPricing';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const caller = await authenticateLiveClassRequest(request);
    if (!caller) {
      return NextResponse.json({ error: 'يجب تسجيل الدخول لعرض قائمة الطلاب.' }, { status: 401 });
    }
    if (caller.role === 'STUDENT') {
      return NextResponse.json({ error: 'غير مصرح لك بعرض قائمة الطلاب.' }, { status: 403 });
    }

    const subjectName = request.nextUrl.searchParams.get('subjectName') || '';
    if (!subjectName) {
      return NextResponse.json({ error: 'اسم المادة مطلوب.' }, { status: 400 });
    }

    let teacherUid = request.nextUrl.searchParams.get('teacherUid') || undefined;
    if (caller.role === 'TEACHER') {
      teacherUid = caller.uid;
      const teachers = await readJsonStore<TeacherProfileData[]>('teachers_profiles', []);
      const teacher = teachers.find((item) => item.uid === caller.uid);
      if (!teacher?.subjects?.some(
        (subject) => normalizeSubjectName(subject) === normalizeSubjectName(subjectName)
      )) {
        return NextResponse.json({ error: 'المادة غير مسجلة في ملفك كمعلم.' }, { status: 403 });
      }
    }

    const students = await getLiveClassRoster(subjectName, teacherUid);
    return NextResponse.json({ success: true, students });
  } catch (error) {
    console.error('Unable to load live class roster:', error);
    return NextResponse.json({ error: 'تعذر تحميل قائمة الطلاب.' }, { status: 500 });
  }
}
