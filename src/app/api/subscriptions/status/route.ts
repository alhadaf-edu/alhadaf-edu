import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore } from '@/lib/cloudinaryStore';
import { SubscriptionInfo } from '@/types';

export const dynamic = 'force-dynamic';

const USER_SUBS_KEY = 'user_subscriptions';

export async function GET(req: NextRequest) {
  try {
    const uid = String(req.nextUrl.searchParams.get('uid') || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false, subscription: null }, { status: 400 });
    }

    const subsMap = await readJsonStore<Record<string, SubscriptionInfo>>(USER_SUBS_KEY, {});
    const subscription = subsMap[uid] || null;
    return NextResponse.json({ ok: true, subscription });
  } catch {
    return NextResponse.json({ ok: false, subscription: null });
  }
}
