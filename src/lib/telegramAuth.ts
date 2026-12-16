import crypto from 'crypto';
import { TelegramUser } from '@/types';

/**
 * Signs a TelegramUser payload using HMAC-SHA256 with TELEGRAM_BOT_TOKEN.
 * Produces a URL-safe base64url token: `<payloadB64>.<signatureB64>`.
 */
export function signTelegramLoginToken(user: TelegramUser, botToken: string): string {
  const payload = Buffer.from(JSON.stringify(user), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', botToken)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

/**
 * Verifies a signed Telegram login token and checks its freshness (default 15 minutes).
 */
export function verifyTelegramLoginToken(
  token: string,
  botToken: string,
  maxAgeSeconds: number = 900
): { valid: boolean; user?: TelegramUser; error?: string } {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, error: 'صيغة رمز الدخول غير صالحة.' };
  }

  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', botToken)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, error: 'توقيع الدخول غير صالح.' };
  }

  try {
    const user = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as TelegramUser;
    if (!user || !user.id || !user.auth_date) {
      return { valid: false, error: 'بيانات المستخدم غير مكتملة.' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (now - Number(user.auth_date) > maxAgeSeconds) {
      return { valid: false, error: 'انتهت صلاحية رابط الدخول. اطلب رابطاً جديداً من البوت.' };
    }
    return { valid: true, user };
  } catch {
    return { valid: false, error: 'تعذر قراءة بيانات الدخول.' };
  }
}
