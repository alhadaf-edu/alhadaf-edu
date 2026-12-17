import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';
import { TeacherProfileData } from '@/types';

export const dynamic = 'force-dynamic';

const TEACHERS_KEY = 'teachers_profiles';

export async function GET(req: NextRequest) {
  try {
    const uid = req.nextUrl.searchParams.get('uid');
    const country = req.nextUrl.searchParams.get('country');
    const teachers = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []);

    if (uid) {
      const teacher = teachers.find((t) => t.uid === uid) || null;
      return NextResponse.json({ ok: true, teacher });
    }

    const filtered = country && country !== 'all' && country !== 'general'
      ? teachers.filter((t) => t.country === country)
      : teachers;

    return NextResponse.json({ ok: true, teachers: filtered });
  } catch {
    return NextResponse.json({ ok: false, teachers: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const uid = String(body?.uid || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'معرّف المعلم مفقود.' }, { status: 400 });
    }

    const existing = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []);
    const idx = existing.findIndex((t) => t.uid === uid);

    const profileData: TeacherProfileData = {
      uid,
      displayName: String(body?.displayName || 'معلم').trim(),
      photoURL: body?.photoURL || existing[idx]?.photoURL || undefined,
      country: body?.country || 'sa',
      bio: String(body?.bio || '').trim(),
      stages: Array.isArray(body?.stages) ? body.stages : existing[idx]?.stages || [],
      grades: Array.isArray(body?.grades) ? body.grades : existing[idx]?.grades || [],
      subjects: Array.isArray(body?.subjects) ? body.subjects : [],
      experienceYears: Number(body?.experienceYears) || 1,
      sessionPriceSAR: Number(body?.sessionPriceSAR) || existing[idx]?.sessionPriceSAR || 50,
      sessionPriceEGP: Number(body?.sessionPriceEGP) || existing[idx]?.sessionPriceEGP || 150,
      teacherPayoutSAR:
        body?.teacherPayoutSAR !== undefined
          ? Number(body.teacherPayoutSAR)
          : existing[idx]?.teacherPayoutSAR ?? (Number(body?.sessionPriceSAR) || existing[idx]?.sessionPriceSAR || 50),
      teacherPayoutEGP:
        body?.teacherPayoutEGP !== undefined
          ? Number(body.teacherPayoutEGP)
          : existing[idx]?.teacherPayoutEGP ?? (Number(body?.sessionPriceEGP) || existing[idx]?.sessionPriceEGP || 150),
      demoVideos: Array.isArray(body?.demoVideos) ? body.demoVideos : existing[idx]?.demoVideos || [],
      telegramId: body?.telegramId ? Number(body.telegramId) : existing[idx]?.telegramId,
      payoutMethod: body?.payoutMethod || existing[idx]?.payoutMethod,
      payoutAccount: body?.payoutAccount !== undefined ? String(body.payoutAccount).trim() : existing[idx]?.payoutAccount,
      payoutHolderName: body?.payoutHolderName !== undefined ? String(body.payoutHolderName).trim() : existing[idx]?.payoutHolderName,
      agreedToCharter: body?.agreedToCharter !== undefined ? Boolean(body.agreedToCharter) : existing[idx]?.agreedToCharter,
      agreedToCharterAt: body?.agreedToCharterAt || existing[idx]?.agreedToCharterAt,
      updatedAt: new Date().toISOString(),
    };

    if (idx >= 0) {
      existing[idx] = profileData;
    } else {
      existing.unshift(profileData);
    }

    const saved = await writeJsonStore(TEACHERS_KEY, existing);
    if (!saved) {
      return NextResponse.json({ ok: false, error: 'تعذر حفظ ملف المعلم.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, teacher: profileData });
  } catch {
    return NextResponse.json({ ok: false, error: 'حدث خطأ أثناء حفظ البيانات.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const adminEmail = String(body?.adminEmail || '').trim().toLowerCase();
    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ ok: false, error: 'غير مصرح لك.' }, { status: 403 });
    }

    const uid = String(body?.uid || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'معرّف المعلم مفقود.' }, { status: 400 });
    }

    const existing = await readJsonStore<TeacherProfileData[]>(TEACHERS_KEY, []);
    const idx = existing.findIndex((t) => t.uid === uid);
    if (idx === -1) {
      return NextResponse.json({ ok: false, error: 'المعلم غير موجود.' }, { status: 404 });
    }

    const updated: TeacherProfileData = {
      ...existing[idx],
      sessionPriceSAR: Number(body?.sessionPriceSAR ?? existing[idx].sessionPriceSAR) || 50,
      sessionPriceEGP: Number(body?.sessionPriceEGP ?? existing[idx].sessionPriceEGP) || 150,
      teacherPayoutSAR: Number(body?.teacherPayoutSAR ?? existing[idx].teacherPayoutSAR ?? existing[idx].sessionPriceSAR) || 40,
      teacherPayoutEGP: Number(body?.teacherPayoutEGP ?? existing[idx].teacherPayoutEGP ?? existing[idx].sessionPriceEGP) || 120,
      updatedAt: new Date().toISOString(),
    };

    existing[idx] = updated;
    await writeJsonStore(TEACHERS_KEY, existing);
    return NextResponse.json({ ok: true, teacher: updated });
  } catch {
    return NextResponse.json({ ok: false, error: 'تعذر تحديث الأسعار.' }, { status: 500 });
  }
}
