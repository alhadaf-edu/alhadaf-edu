import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const BOT_USERNAME = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || 'AlhadaafEduBot').replace(/^@/, '');
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '');

let webhookEnsured = false;

async function ensureTelegramWebhook() {
  if (webhookEnsured) return;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) return;
  try {
    const webhookUrl = `${SITE_URL}/api/telegram/webhook`;
    const res = await fetch(
      `https://api.telegram.org/bot${botToken}/setWebhook?url=${encodeURIComponent(webhookUrl)}`,
      { signal: AbortSignal.timeout(3000) }
    );
    const data = await res.json();
    if (data?.ok) {
      webhookEnsured = true;
    }
  } catch {}
}

export async function POST() {
  const sessionId = crypto.randomBytes(12).toString('hex');
  await ensureTelegramWebhook();

  if (db) {
    try {
      await setDoc(doc(db, 'telegram_login_sessions', sessionId), {
        status: 'pending',
        createdAt: Date.now(),
      });
    } catch {}
  }

  return NextResponse.json({
    sessionId,
    botUrl: `https://t.me/${BOT_USERNAME}?start=login_${sessionId}`,
    botUsername: BOT_USERNAME,
  });
}

export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('id');
  if (!sessionId) {
    return NextResponse.json({ status: 'invalid' }, { status: 400 });
  }

  if (!db) {
    return NextResponse.json({ status: 'pending' });
  }

  try {
    const snap = await getDoc(doc(db, 'telegram_login_sessions', sessionId));
    if (!snap.exists()) {
      return NextResponse.json({ status: 'pending' });
    }
    const data = snap.data();
    return NextResponse.json({
      status: data?.status || 'pending',
      user: data?.user || null,
    });
  } catch {
    return NextResponse.json({ status: 'pending' });
  }
}
