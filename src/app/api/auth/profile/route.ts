import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { TeacherProfileData, UserProfile } from '@/types';

export const dynamic = 'force-dynamic';

const USER_PROFILES_KEY = 'user_profiles';
const TEACHERS_KEY = 'teachers_profiles';

export async function GET(req: NextRequest) {
  try {
    const uid = String(req.nextUrl.searchParams.get('uid') || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'معرّف المستخدم مفقود.' }, { status: 400 });
    }

    const [profilesMap, teachers] = await Promise.all([
      readJsonStore<Record<string, UserProfile>>(USER_PROFILES_KEY, {}),
      readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []),
    ]);

    const savedProfile = profilesMap?.[uid] || null;
    const teacherRecord = teachers.find((t) => t.uid === uid) || null;

    if (!savedProfile && !teacherRecord) {
      return NextResponse.json({ ok: true, profile: null, isTeacher: false });
    }

    const merged: Partial<UserProfile> = {
      ...(savedProfile || {}),
      uid,
      ...(teacherRecord
        ? {
            displayName: savedProfile?.displayName || teacherRecord.displayName,
            photoURL: savedProfile?.photoURL || teacherRecord.photoURL,
            country: savedProfile?.country || teacherRecord.country,
            telegramId: savedProfile?.telegramId || teacherRecord.telegramId,
            role:
              String(savedProfile?.email || '').toLowerCase() === ADMIN_EMAIL
                ? 'superadmin'
                : 'teacher',
            accountType: 'teacher',
          }
        : {}),
    };

    return NextResponse.json({
      ok: true,
      profile: merged,
      isTeacher: Boolean(
        teacherRecord ||
          merged.role === 'teacher' ||
          merged.accountType === 'teacher'
      ),
    });
  } catch {
    return NextResponse.json({ ok: false, profile: null }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const incoming = body?.profile as Partial<UserProfile> | undefined;
    const uid = String(incoming?.uid || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'معرّف المستخدم مفقود.' }, { status: 400 });
    }

    const profilesMap = await readJsonStore<Record<string, UserProfile>>(USER_PROFILES_KEY, {});
    const existing = profilesMap?.[uid];

    const isAdminUser =
      String(incoming?.email || existing?.email || '').toLowerCase() === ADMIN_EMAIL;

    const merged: UserProfile = {
      ...(existing || {}),
      ...(incoming as UserProfile),
      uid,
      role: isAdminUser
        ? 'superadmin'
        : incoming?.role || existing?.role || 'student',
      status: incoming?.status || existing?.status || 'active',
      savedLessons: incoming?.savedLessons || existing?.savedLessons || [],
      quizHistory: incoming?.quizHistory || existing?.quizHistory || [],
      createdAt: incoming?.createdAt || existing?.createdAt || new Date().toISOString(),
    };

    profilesMap[uid] = merged;
    await writeJsonStore(USER_PROFILES_KEY, profilesMap);

    return NextResponse.json({ ok: true, profile: merged });
  } catch {
    return NextResponse.json({ ok: false, error: 'تعذر حفظ الملف الشخصي.' }, { status: 500 });
  }
}
