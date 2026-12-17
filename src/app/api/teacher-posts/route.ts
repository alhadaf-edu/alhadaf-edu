import { NextRequest, NextResponse } from 'next/server';
import { readJsonStore, writeJsonStore } from '@/lib/cloudinaryStore';
import { extractYouTubeId } from '@/lib/youtube';
import { TeacherPost } from '@/types';

export const dynamic = 'force-dynamic';

const POSTS_KEY = 'teacher_posts';

export async function GET(req: NextRequest) {
  try {
    const teacherUid = String(req.nextUrl.searchParams.get('teacherUid') || '').trim();
    const posts = await readJsonStore<TeacherPost[]>(POSTS_KEY, []);

    const filtered = teacherUid
      ? posts.filter((p) => p.teacherUid === teacherUid)
      : posts;

    filtered.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return NextResponse.json({ ok: true, posts: filtered });
  } catch {
    return NextResponse.json({ ok: false, posts: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const teacherUid = String(body?.teacherUid || '').trim();
    const content = String(body?.content || '').trim();

    if (!teacherUid || !content) {
      return NextResponse.json(
        { ok: false, error: 'يرجى كتابة نص المنشور التعليمي.' },
        { status: 400 }
      );
    }

    const youtubeUrl = String(body?.youtubeUrl || '').trim();
    const youtubeId = youtubeUrl ? extractYouTubeId(youtubeUrl) || undefined : undefined;

    const newPost: TeacherPost = {
      id: `post_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      teacherUid,
      teacherName: String(body?.teacherName || 'معلم').trim(),
      teacherPhoto: body?.teacherPhoto || undefined,
      content,
      youtubeUrl: youtubeUrl || undefined,
      youtubeId,
      attachmentUrl: body?.attachmentUrl ? String(body.attachmentUrl).trim() : undefined,
      visibility: body?.visibility === 'private' ? 'private' : 'public',
      likes: 0,
      createdAt: new Date().toISOString(),
    };

    const existing = await readJsonStore<TeacherPost[]>(POSTS_KEY, []);
    await writeJsonStore(POSTS_KEY, [newPost, ...existing]);

    return NextResponse.json({ ok: true, post: newPost });
  } catch {
    return NextResponse.json({ ok: false, error: 'تعذر نشر المنشور.' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const postId = String(body?.postId || '').trim();
    if (!postId) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const posts = await readJsonStore<TeacherPost[]>(POSTS_KEY, []);
    const idx = posts.findIndex((p) => p.id === postId);
    if (idx === -1) {
      return NextResponse.json({ ok: false }, { status: 404 });
    }

    if (body?.action === 'like') {
      posts[idx] = { ...posts[idx], likes: (posts[idx].likes || 0) + 1 };
    } else if (body?.visibility === 'public' || body?.visibility === 'private') {
      posts[idx] = { ...posts[idx], visibility: body.visibility };
    }

    await writeJsonStore(POSTS_KEY, posts);
    return NextResponse.json({ ok: true, post: posts[idx] });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const postId = String(req.nextUrl.searchParams.get('id') || '').trim();
    if (!postId) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const posts = await readJsonStore<TeacherPost[]>(POSTS_KEY, []);
    const updated = posts.filter((p) => p.id !== postId);
    await writeJsonStore(POSTS_KEY, updated);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
