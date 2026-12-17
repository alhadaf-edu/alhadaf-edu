import { NextRequest, NextResponse } from 'next/server';
import { ADMIN_EMAIL } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const fileId = String(req.nextUrl.searchParams.get('fileId') || '').trim();
    const adminEmail = String(req.nextUrl.searchParams.get('adminEmail') || '').trim().toLowerCase();

    if (adminEmail !== ADMIN_EMAIL) {
      return NextResponse.json({ error: 'غير مصرح لك بالوصول.' }, { status: 403 });
    }

    if (!fileId) {
      return NextResponse.json({ error: 'معرّف الملف مفقود.' }, { status: 400 });
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({ error: 'TELEGRAM_BOT_TOKEN غير مضبوط.' }, { status: 500 });
    }

    const fileRes = await fetch(
      `https://api.telegram.org/bot${botToken}/getFile?file_id=${encodeURIComponent(fileId)}`,
      { cache: 'no-store' }
    );
    const fileData = await fileRes.json();
    const filePath = fileData?.result?.file_path;
    if (!filePath) {
      return NextResponse.json({ error: 'تعذر جلب الملف من تيليجرام.' }, { status: 404 });
    }

    const tgFileRes = await fetch(`https://api.telegram.org/file/bot${botToken}/${filePath}`);
    if (!tgFileRes.ok) {
      return NextResponse.json({ error: 'فشل تحميل الملف.' }, { status: 502 });
    }

    const contentType = tgFileRes.headers.get('content-type') || 'image/jpeg';
    const buffer = await tgFileRes.arrayBuffer();

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch {
    return NextResponse.json({ error: 'حدث خطأ أثناء عرض الإيصال.' }, { status: 500 });
  }
}
