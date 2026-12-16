import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { TelegramUser } from '@/types';

/**
 * Verifies Telegram Login Widget payload using HMAC-SHA256 with TELEGRAM_BOT_TOKEN.
 * If TELEGRAM_BOT_TOKEN is not yet configured in environment variables, returns skipped=true
 * so login continues to work while reminding the operator to set the token.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const user = body?.user as TelegramUser | undefined;

    if (!user || !user.id || !user.auth_date) {
      return NextResponse.json(
        { verified: false, error: 'بيانات Telegram غير مكتملة.' },
        { status: 400 }
      );
    }

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      return NextResponse.json({
        verified: false,
        skipped: true,
        user,
      });
    }

    if (!user.hash) {
      return NextResponse.json(
        { verified: false, error: 'توقيع التحقق من Telegram مفقود.' },
        { status: 401 }
      );
    }

    // Check auth_date freshness (allow up to 24 hours)
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (nowSeconds - Number(user.auth_date) > 86400) {
      return NextResponse.json(
        { verified: false, error: 'انتهت صلاحية جلسة التحقق من Telegram. حاول مرة أخرى.' },
        { status: 401 }
      );
    }

    // Build data-check-string sorted alphabetically excluding hash
    const fields: Record<string, string> = {};
    if (user.auth_date !== undefined) fields.auth_date = String(user.auth_date);
    if (user.first_name !== undefined) fields.first_name = String(user.first_name);
    if (user.id !== undefined) fields.id = String(user.id);
    if (user.last_name !== undefined) fields.last_name = String(user.last_name);
    if (user.photo_url !== undefined) fields.photo_url = String(user.photo_url);
    if (user.username !== undefined) fields.username = String(user.username);

    const dataCheckString = Object.keys(fields)
      .sort()
      .map((key) => `${key}=${fields[key]}`)
      .join('\n');

    const secretKey = crypto.createHash('sha256').update(botToken).digest();
    const expectedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    if (expectedHash !== user.hash) {
      return NextResponse.json(
        { verified: false, error: 'فشل التحقق الأمني من توقيع Telegram.' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      verified: true,
      user,
    });
  } catch {
    return NextResponse.json(
      { verified: false, error: 'تعذر التحقق من بيانات Telegram.' },
      { status: 500 }
    );
  }
}
