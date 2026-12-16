import { NextRequest, NextResponse } from 'next/server';
import { verifyTelegramLoginToken } from '@/lib/telegramAuth';

export async function POST(req: NextRequest) {
  try {
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json(
        { verified: false, error: 'لم يتم ضبط TELEGRAM_BOT_TOKEN على الخادم بعد.' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const token = body?.token as string | undefined;
    if (!token) {
      return NextResponse.json(
        { verified: false, error: 'رمز الدخول مفقود.' },
        { status: 400 }
      );
    }

    const result = verifyTelegramLoginToken(token, botToken);
    if (!result.valid || !result.user) {
      return NextResponse.json(
        { verified: false, error: result.error || 'رابط الدخول غير صالح.' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      verified: true,
      user: result.user,
    });
  } catch {
    return NextResponse.json(
      { verified: false, error: 'تعذر التحقق من رابط الدخول.' },
      { status: 500 }
    );
  }
}
