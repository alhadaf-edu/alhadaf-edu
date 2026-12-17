import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { PlatformNotification } from '@/types';

export const dynamic = 'force-dynamic';

const NOTIFICATIONS_KEY = 'platform_notifications';

export async function GET(req: NextRequest) {
  try {
    const uid = String(req.nextUrl.searchParams.get('uid') || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false, notifications: [] });
    }

    const all = await readJsonStore<PlatformNotification[]>(NOTIFICATIONS_KEY, []);
    const list = all.filter((n) => n.userId === uid);
    return NextResponse.json({
      ok: true,
      notifications: list,
      unreadCount: list.filter((n) => !n.read).length,
    });
  } catch {
    return NextResponse.json({ ok: false, notifications: [], unreadCount: 0 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const uid = String(body?.uid || '').trim();
    if (!uid) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const all = await readJsonStore<PlatformNotification[]>(NOTIFICATIONS_KEY, []);
    const updated = all.map((n) => (n.userId === uid ? { ...n, read: true } : n));
    await writeJsonStore(NOTIFICATIONS_KEY, updated);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json();
    const uid = String(body?.uid || '').trim();
    const id = String(body?.id || '').trim();
    const clearAll = Boolean(body?.clearAll);

    if (!uid) {
      return NextResponse.json({ ok: false, error: 'معرّف المستخدم مفقود.' }, { status: 400 });
    }

    const all = await readJsonStore<PlatformNotification[]>(NOTIFICATIONS_KEY, []);
    const filtered = clearAll
      ? all.filter((n) => n.userId !== uid)
      : all.filter((n) => !(n.userId === uid && n.id === id));

    await writeJsonStore(NOTIFICATIONS_KEY, filtered);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
