'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { BookingRequest, DirectMessage, PlatformNotification } from '@/types';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Send,
  Clock,
  Trash2,
} from 'lucide-react';

export default function InboxPage() {
  const { user, profile, loading: authLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<'notifications' | 'bookings'>('notifications');

  const [notifications, setNotifications] = useState<PlatformNotification[]>([]);
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeChatBookingId, setActiveChatBookingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadInbox = useCallback(async () => {
    if (!profile?.uid) return;
    setLoading(true);
    try {
      const [nRes, bRes] = await Promise.all([
        fetch(`/api/notifications?uid=${encodeURIComponent(profile.uid)}`, { cache: 'no-store' }),
        fetch(`/api/bookings?studentUid=${encodeURIComponent(profile.uid)}`, { cache: 'no-store' }),
      ]);
      const [nData, bData] = await Promise.all([nRes.json(), bRes.json()]);
      if (nData?.ok && Array.isArray(nData.notifications)) {
        setNotifications(nData.notifications);
      }
      if (bData?.ok && Array.isArray(bData.bookings)) {
        setBookings(bData.bookings);
      }

      // Mark notifications read
      fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uid: profile.uid }),
      }).catch(() => {});
    } finally {
      setLoading(false);
    }
  }, [profile?.uid]);

  useEffect(() => {
    if (profile?.uid) loadInbox();
  }, [profile?.uid, loadInbox]);

  const handleDeleteNotification = async (id: string) => {
    if (!profile?.uid) return;
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await fetch('/api/notifications', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: profile.uid, id }),
    }).catch(() => {});
  };

  const handleClearAllNotifications = async () => {
    if (!profile?.uid || notifications.length === 0) return;
    setNotifications([]);
    await fetch('/api/notifications', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: profile.uid, clearAll: true }),
    }).catch(() => {});
  };

  const loadChatMessages = async (bookingId: string) => {
    setActiveChatBookingId(bookingId);
    const res = await fetch(`/api/messages?bookingId=${encodeURIComponent(bookingId)}`, {
      cache: 'no-store',
    });
    const data = await res.json();
    if (data?.ok && Array.isArray(data.messages)) {
      setMessages(data.messages);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeChatBookingId || !msgText.trim()) return;
    setSendingMsg(true);
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: activeChatBookingId,
          senderUid: profile.uid,
          senderName: profile.displayName,
          senderRole: 'student',
          text: msgText.trim(),
        }),
      });
      const data = await res.json();
      if (data?.ok && data?.message) {
        setMessages((prev) => [...prev, data.message]);
        setMsgText('');
      }
    } finally {
      setSendingMsg(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <Loader2 className="h-10 w-10 text-[#4F5DE4] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <Bell className="h-10 w-10 text-[#4F5DE4] mx-auto" />
          <h1 className="text-lg font-black text-slate-900 dark:text-white">بريد المنصة والإشعارات</h1>
          <p className="text-xs text-slate-500">سجّل دخولك لمتابعة إشعاراتك ومواعيد حصصك ورسائل المعلمين.</p>
          <Link href="/auth/login" className="inline-block rounded-xl bg-[#4F5DE4] text-white px-5 py-2.5 text-xs font-bold">
            تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950/60 py-10">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white font-heading flex items-center gap-2">
              <Bell className="h-6 w-6 text-[#F57005]" />
              <span>البريد والإشعارات وحجوزاتي</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              تصلك هنا جميع مواعيد الحصص وتأكيدات الدفع ورسائل المعلمين (وتُرسل أيضاً على تيليجرام).
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex rounded-2xl bg-white dark:bg-slate-900 p-1.5 border border-slate-200 dark:border-slate-800 gap-2 max-w-md">
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`flex-1 flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all ${
              activeTab === 'notifications'
                ? 'bg-[#4F5DE4] text-white shadow'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Bell className="h-4 w-4" />
            <span>الإشعارات ({notifications.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bookings')}
            className={`flex-1 flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all ${
              activeTab === 'bookings'
                ? 'bg-[#4F5DE4] text-white shadow'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Calendar className="h-4 w-4" />
            <span>حجوزاتي ({bookings.length})</span>
          </button>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="h-8 w-8 text-[#4F5DE4] animate-spin" />
          </div>
        ) : activeTab === 'notifications' ? (
          <div className="space-y-3">
            {notifications.length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleClearAllNotifications}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/50 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>حذف جميع الإشعارات</span>
                </button>
              </div>
            )}
            {notifications.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-xs text-slate-400">
                لا توجد إشعارات حتى الآن.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">{n.title}</h3>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] text-slate-400">
                        {new Date(n.createdAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteNotification(n.id)}
                        title="حذف الإشعار"
                        className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <p
                    className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line"
                    dangerouslySetInnerHTML={{ __html: n.body }}
                  />
                  {n.link && (
                    <Link
                      href={n.link}
                      className="inline-block text-xs font-bold text-[#4F5DE4] dark:text-gold-400 hover:underline pt-1"
                    >
                      عرض التفاصيل ←
                    </Link>
                  )}
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {bookings.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
                <p className="text-xs text-slate-400">لم تحجز أي حصة مع معلم بعد.</p>
                <Link href="/teachers" className="inline-block rounded-xl bg-[#4F5DE4] text-white px-5 py-2.5 text-xs font-bold">
                  تصفح المعلمين
                </Link>
              </div>
            ) : (
              bookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-900 dark:text-white">
                        أ/ {b.teacherName} — {b.subject}
                      </h3>
                      {b.scheduledAt && (
                        <p className="text-xs text-primary-600 dark:text-gold-400 font-bold flex items-center gap-1 mt-0.5">
                          <Clock className="h-3.5 w-3.5" />
                          <span>
                            الموعد: {new Date(b.scheduledAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}
                          </span>
                        </p>
                      )}
                    </div>

                    <span className={`rounded-full px-3 py-1 text-[11px] font-black ${
                      b.status === 'active_paid'
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : b.status === 'approved_awaiting_payment'
                          ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-gold-400'
                          : b.status === 'rejected'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-blue-100 text-blue-700'
                    }`}>
                      {b.status === 'active_paid'
                        ? 'مدفوع ومفعّل ✓'
                        : b.status === 'approved_awaiting_payment'
                          ? 'وافق المعلم — بانتظار الدفع'
                          : b.status === 'rejected'
                            ? 'معتذر'
                            : 'بانتظار المعلم'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Link
                      href={`/teachers/${b.teacherUid}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      {b.status === 'approved_awaiting_payment' ? 'إتمام الدفع الآن' : 'صفحة المعلم'}
                    </Link>

                    {b.status === 'active_paid' && (
                      <button
                        type="button"
                        onClick={() => loadChatMessages(b.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>مراسلة المعلم</span>
                      </button>
                    )}
                  </div>

                  {activeChatBookingId === b.id && (
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      <div className="max-h-56 overflow-y-auto space-y-2 rounded-2xl bg-slate-50 dark:bg-slate-950 p-3">
                        {messages.length === 0 ? (
                          <p className="text-xs text-slate-400 text-center py-4">لا توجد رسائل بعد.</p>
                        ) : (
                          messages.map((m) => (
                            <div
                              key={m.id}
                              className={`max-w-[80%] rounded-xl p-2.5 text-xs ${
                                m.senderRole === 'student'
                                  ? 'bg-[#4F5DE4] text-white mr-auto'
                                  : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-white ml-auto'
                              }`}
                            >
                              <p className="font-bold text-[10px] opacity-75">{m.senderName}</p>
                              <p>{m.text}</p>
                            </div>
                          ))
                        )}
                      </div>
                      <form onSubmit={handleSendMessage} className="flex gap-2">
                        <input
                          type="text"
                          value={msgText}
                          onChange={(e) => setMsgText(e.target.value)}
                          placeholder="اكتب رسالتك..."
                          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        <button
                          type="submit"
                          disabled={sendingMsg}
                          className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold flex items-center gap-1"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>إرسال</span>
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
