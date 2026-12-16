import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const BOT_USERNAME = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || 'AlhadaafEduBot').replace(/^@/, '');

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

export async function POST(req: NextRequest) {
  let sessionId = '';
  try {
    const body = await req.json();
    if (body?.sessionId && typeof body.sessionId === 'string') {
      sessionId = body.sessionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    }
  } catch {}

  if (!sessionId) {
    sessionId = crypto.randomBytes(12).toString('hex');
  }

  if (db) {
    try {
      await withTimeout(
        setDoc(doc(db, 'telegram_login_sessions', sessionId), {
          status: 'pending',
          createdAt: Date.now(),
        }),
        2000,
        undefined
      );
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
    const snap = await withTimeout(
      getDoc(doc(db, 'telegram_login_sessions', sessionId)),
      2000,
      null
    );
    if (!snap || !snap.exists()) {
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
