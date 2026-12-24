'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { ARAB_COUNTRIES, getStagesForCountry } from '@/lib/curriculumData';
import { BookingRequest, DirectMessage, SubjectSessionPrice, TeacherPost, TeacherProfileData } from '@/types';
import { ALL_SUBJECTS_LABEL, normalizeSubjectName } from '@/lib/subjectPricing';
import {
  Award,
  BookOpenCheck,
  Calendar,
  CheckCircle2,
  Copy,
  CreditCard,
  FileText,
  Globe2,
  Heart,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Video,
  Clock,
} from 'lucide-react';

export default function TeacherProfilePage({ params }: { params: { id: string } }) {
  const { user, profile, isAdmin, isModerator, isTeacher, hasActiveSub } = useAuth();
  const [teacher, setTeacher] = useState<TeacherProfileData | null>(null);
  const [subjectPrices, setSubjectPrices] = useState<SubjectSessionPrice[]>([]);
  const [posts, setPosts] = useState<TeacherPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [teacherLoadError, setTeacherLoadError] = useState('');

  // Booking form
  const [selectedSubject, setSelectedSubject] = useState('');
  const [notes, setNotes] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingFeedback, setBookingFeedback] = useState('');
  const [bookingError, setBookingError] = useState(false);

  // Existing booking for this student with this teacher
  const [myBooking, setMyBooking] = useState<BookingRequest | null>(null);

  // Payment details when approved_awaiting_payment
  const [payMethod, setPayMethod] = useState<'stcpay' | 'bank_sa' | 'vodafone_cash' | 'wepay' | 'instapay'>('stcpay');
  const [payLoading, setPayLoading] = useState(false);
  const [payDetails, setPayDetails] = useState<any>(null);
  const [copiedAcc, setCopiedAcc] = useState(false);
  const [paymentFeedback, setPaymentFeedback] = useState('');

  // Direct chat when active_paid
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  const loadTeacherAndBooking = useCallback(async () => {
    setLoading(true);
    setTeacherLoadError('');
    setTeacher(null);
    try {
      const teacherParams = new URLSearchParams({ uid: params.id });
      if (isAdmin || isModerator) {
        teacherParams.set('includeHidden', '1');
      } else if (profile?.uid) {
        teacherParams.set('studentUid', profile.uid);
      }
      const teacherResponse = await fetch(`/api/teachers?${teacherParams.toString()}`, {
        cache: 'no-store',
      });
      const teacherData = await teacherResponse.json();
      if (!teacherResponse.ok || !teacherData?.ok) {
        throw new Error(teacherData?.error || 'تعذر تحميل بيانات المعلم.');
      }
      if (!teacherData.teacher) {
        throw new Error('لم يتم العثور على الملف العام لهذا المعلم.');
      }

      setTeacher(teacherData.teacher);
      if (teacherData.teacher.subjects?.length > 0) {
        setSelectedSubject((prev) => prev || teacherData.teacher.subjects[0]);
      }

      const [postsResult, pricesResult] = await Promise.allSettled([
        fetch(`/api/teacher-posts?teacherUid=${encodeURIComponent(params.id)}`, { cache: 'no-store' }).then((response) => response.json()),
        fetch(`/api/subject-pricing?teacherUid=${encodeURIComponent(params.id)}`, { cache: 'no-store' }).then((response) => response.json()),
      ]);
      if (postsResult.status === 'fulfilled' && postsResult.value?.ok && Array.isArray(postsResult.value.posts)) {
        setPosts(postsResult.value.posts);
      } else if (postsResult.status === 'rejected') {
        console.error('Could not load teacher posts:', postsResult.reason);
      }
      if (pricesResult.status === 'fulfilled' && pricesResult.value?.ok && Array.isArray(pricesResult.value.prices)) {
        setSubjectPrices(pricesResult.value.prices);
      } else if (pricesResult.status === 'rejected') {
        console.error('Could not load teacher subject prices:', pricesResult.reason);
      }

      if (profile?.uid) {
        try {
          const bookingResponse = await fetch(`/api/bookings?studentUid=${encodeURIComponent(profile.uid)}`, {
            cache: 'no-store',
          });
          const bookingData = await bookingResponse.json();
          if (bookingResponse.ok && bookingData?.ok && Array.isArray(bookingData.bookings)) {
            const found = bookingData.bookings.find((booking: BookingRequest) => booking.teacherUid === params.id);
            if (found) setMyBooking(found);
          }
        } catch (error) {
          console.error('Could not load the current student booking:', error);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'تعذر تحميل صفحة المعلم.';
      setTeacherLoadError(message);
      console.error('Teacher public profile load failed:', error);
    } finally {
      setLoading(false);
    }
  }, [params.id, profile?.uid, isAdmin, isModerator]);

  useEffect(() => {
    loadTeacherAndBooking();
  }, [loadTeacherAndBooking]);

  useEffect(() => {
    if (
      !profile?.uid ||
      !myBooking ||
      myBooking.status === 'active_paid' ||
      myBooking.status === 'rejected'
    ) {
      return;
    }

    const refreshBooking = async () => {
      try {
        const res = await fetch(`/api/bookings?studentUid=${encodeURIComponent(profile.uid)}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (res.ok && data?.ok && Array.isArray(data.bookings)) {
          const current = data.bookings.find((booking: BookingRequest) => booking.id === myBooking.id);
          if (current) setMyBooking(current);
        }
      } catch (error) {
        console.warn('Booking status refresh failed:', error);
      }
    };

    const intervalId = window.setInterval(refreshBooking, 15000);
    return () => window.clearInterval(intervalId);
  }, [profile?.uid, myBooking?.id, myBooking?.status]);

  const finalSubjectOptions = teacher
    ? [
        ...(teacher.subjects || []),
        ...(teacher.enableAllSubjectsPricing ? [ALL_SUBJECTS_LABEL] : []),
      ]
    : [];
  const selectedSubjectPrice = subjectPrices.find(
    (price) => normalizeSubjectName(price.subject) === normalizeSubjectName(selectedSubject)
  );

  useEffect(() => {
    if (finalSubjectOptions.length > 0 && (!selectedSubject || !finalSubjectOptions.includes(selectedSubject))) {
      setSelectedSubject(finalSubjectOptions[0]);
    }
  }, [teacher?.uid, teacher?.subjects, teacher?.enableAllSubjectsPricing, selectedSubject]);

  useEffect(() => {
    if (!myBooking || myBooking.status !== 'active_paid') return;
    fetch(`/api/messages?bookingId=${encodeURIComponent(myBooking.id)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.messages)) setMessages(d.messages);
      })
      .catch(() => {});
  }, [myBooking]);

  const handleBookSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !teacher) return;
    setBookingSubmitting(true);
    setBookingFeedback('');
    setBookingError(false);
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentUid: profile.uid,
          studentName: profile.displayName,
          studentPhone: profile.phoneNumber || '',
          studentTelegramId: profile.telegramId,
          teacherUid: teacher.uid,
          teacherName: teacher.displayName,
          subject: selectedSubject || teacher.subjects?.[0] || 'مادة دراسية',
          notes,
        }),
      });
      const data = await res.json();
      if (res.ok && data?.ok && data?.booking) {
        setMyBooking(data.booking);
        setBookingFeedback('تم إرسال طلب الحجز للمعلم، وسيصلك إشعار عند تحديث حالته.');
      } else {
        setBookingError(true);
        setBookingFeedback(data?.error || 'تعذر إرسال طلب الحجز. حاول مرة أخرى.');
      }
    } catch {
      setBookingError(true);
      setBookingFeedback('تعذر الاتصال بالخادم لإرسال طلب الحجز.');
    } finally {
      setBookingSubmitting(false);
    }
  };

  const handleShowPaymentDetails = async () => {
    if (!profile || !myBooking) return;
    setPayLoading(true);
    try {
      const res = await fetch('/api/subscriptions/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: profile.uid,
          bookingId: myBooking.id,
          userName: `${profile.displayName} (حجز حصة مع أ/ ${myBooking.teacherName})`,
          phoneNumber: profile.phoneNumber || '',
          planId: 'monthly',
          paymentMethod: payMethod,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setPaymentFeedback(data?.error || 'تعذر تحميل بيانات الدفع.');
        return;
      }
      setPayDetails(data);
      setPaymentFeedback('');
    } catch {
      setPaymentFeedback('تعذر الاتصال بالخادم لبدء الدفع.');
    } finally {
      setPayLoading(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !myBooking || !msgText.trim()) return;
    setSendingMsg(true);
    try {
      const res = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId: myBooking.id,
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

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <Loader2 className="h-10 w-10 text-[#4F5DE4] animate-spin" />
      </div>
    );
  }

  if (!teacher) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <h1 className="text-lg font-black text-slate-900 dark:text-white">
            {teacherLoadError || 'لم يتم العثور على المعلم'}
          </h1>
          <Link href="/teachers" className="inline-block rounded-xl bg-[#4F5DE4] text-white px-5 py-2 text-xs font-bold">
            العودة لقائمة المعلمين
          </Link>
        </div>
      </div>
    );
  }

  const countryInfo = ARAB_COUNTRIES.find((c) => c.code === teacher.country);
  const canViewPrivatePosts =
    isAdmin ||
    profile?.uid === teacher.uid ||
    hasActiveSub ||
    myBooking?.status === 'active_paid';

  return (
    <div className="min-h-screen bg-slate-100/70 dark:bg-slate-950/70 pb-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 space-y-6">
        {/* ── LinkedIn-Style Profile Card with Cover Banner ── */}
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
          {/* Cover Banner */}
          <div className="h-36 sm:h-48 bg-gradient-to-r from-[#1A1736] via-[#4F5DE4] to-[#2A254D] relative">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(245,112,5,0.25),transparent_55%)]" />
          </div>

          <div className="px-6 sm:px-8 pb-7">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-14 sm:-mt-16 mb-4 relative z-10">
              <div className="flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-3xl border-4 border-white dark:border-slate-900 bg-emerald-600 text-white font-black text-4xl shadow-xl overflow-hidden">
                {teacher.photoURL ? (
                  <img src={teacher.photoURL} alt={teacher.displayName} className="h-full w-full object-cover" />
                ) : (
                  teacher.displayName.charAt(0)
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-3.5 py-1.5 text-xs font-black">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>معلم معتمد — {countryInfo?.flag} {countryInfo?.shortName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-gold-400 border border-amber-200 dark:border-amber-800 px-3.5 py-1.5 text-xs font-black">
                  <Award className="h-3.5 w-3.5" />
                  <span>خبرة {teacher.experienceYears} سنوات</span>
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-heading">
                أ/ {teacher.displayName}
              </h1>
              <p className="text-xs sm:text-sm font-bold text-[#4F5DE4] dark:text-[#aab5f5]">
                {teacher.subjects.length > 0
                  ? `معلم متخصص في: ${teacher.subjects.join(' • ')}`
                  : 'معلم متخصص في المناهج الدراسية على منصة الهَدَّاف'}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                {teacher.subjects.map((sub, i) => (
                  <span
                    key={`sub-${i}`}
                    className="rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-3 py-1 text-xs font-bold"
                  >
                    {sub}
                  </span>
                ))}
                {(teacher.stages || []).map((stId) => {
                  const stName = getStagesForCountry(teacher.country).find((s) => s.id === stId)?.name || stId;
                  return (
                    <span
                      key={`st-${stId}`}
                      className="rounded-xl bg-primary-50 dark:bg-primary-950/40 text-primary-700 dark:text-gold-400 border border-primary-200 dark:border-primary-800/50 px-3 py-1 text-xs font-bold"
                    >
                      {stName}
                    </span>
                  );
                })}
                {(teacher.grades || []).map((g) => {
                  const label = g === 1 ? 'الأول' : g === 2 ? 'الثاني' : g === 3 ? 'الثالث' : g === 4 ? 'الرابع' : g === 5 ? 'الخامس' : 'السادس';
                  return (
                    <span
                      key={`gr-${g}`}
                      className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 px-3 py-1 text-xs font-bold"
                    >
                      الصف {label}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ── 2-Column LinkedIn Content Layout ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Feed Column */}
          <div className="lg:col-span-7 space-y-6">
            {/* About Section */}
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-2.5">
              <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpenCheck className="h-5 w-5 text-emerald-500" />
                <span>نبذة تعريفية</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {teacher.bio || 'معلم متخصص في تقديم الشروحات التفاعلية والمراجعات الشاملة بأسلوب مبسط يناسب جميع المستويات.'}
              </p>
            </div>

            {/* Educational Posts Feed (LinkedIn-style) */}
            <div className="space-y-4">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="h-5 w-5 text-[#4F5DE4]" />
                  <span>المنشورات والمحتوى التعليمي ({posts.length})</span>
                </h2>
              </div>

              {posts.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-400">
                  لم ينشر المعلم منشورات تعليمية بعد.
                </div>
              ) : (
                posts.map((post) => {
                  const locked = post.visibility === 'private' && !canViewPrivatePosts;
                  return (
                    <article
                      key={post.id}
                      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black text-sm overflow-hidden">
                            {teacher.photoURL ? (
                              <img src={teacher.photoURL} alt={teacher.displayName} className="h-full w-full object-cover" />
                            ) : (
                              teacher.displayName.charAt(0)
                            )}
                          </div>
                          <div>
                            <p className="text-xs font-black text-slate-900 dark:text-white">أ/ {teacher.displayName}</p>
                            <p className="text-[10px] text-slate-400">
                              {new Date(post.createdAt).toLocaleDateString('ar-EG', { dateStyle: 'medium' })}
                            </p>
                          </div>
                        </div>

                        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                          post.visibility === 'public'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-gold-400'
                        }`}>
                          {post.visibility === 'public' ? (
                            <>
                              <Globe2 className="h-3 w-3" />
                              <span>عام</span>
                            </>
                          ) : (
                            <>
                              <Lock className="h-3 w-3" />
                              <span>للمشتركين فقط</span>
                            </>
                          )}
                        </span>
                      </div>

                      {locked ? (
                        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-5 text-center space-y-2">
                          <Lock className="h-6 w-6 text-gold-500 mx-auto" />
                          <p className="text-xs font-bold text-slate-800 dark:text-white">
                            هذا المنشور مخصص للطلاب المشتركين أو حاجزي الحصص مع المعلم
                          </p>
                          <Link
                            href="/pricing"
                            className="inline-block rounded-xl bg-gold-500 text-slate-950 px-4 py-1.5 text-[11px] font-black"
                          >
                            اشترك لفتح المحتوى
                          </Link>
                        </div>
                      ) : (
                        <>
                          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                            {post.content}
                          </p>

                          {post.youtubeId && (
                            <div className="aspect-video w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
                              <iframe
                                src={`https://www.youtube.com/embed/${post.youtubeId}`}
                                title="فيديو تعليمي"
                                className="w-full h-full"
                                allowFullScreen
                              />
                            </div>
                          )}

                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await fetch('/api/teacher-posts', {
                                  method: 'PATCH',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ postId: post.id, action: 'like' }),
                                });
                                const d = await res.json();
                                if (d?.ok && d?.post) {
                                  setPosts((prev) => prev.map((x) => (x.id === post.id ? d.post : x)));
                                }
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 transition-colors"
                            >
                              <Heart className="h-4 w-4 text-rose-500" />
                              <span>إعجاب ({post.likes || 0})</span>
                            </button>
                          </div>
                        </>
                      )}
                    </article>
                  );
                })
              )}
            </div>

            {/* Demo Videos */}
            {teacher.demoVideos && teacher.demoVideos.length > 0 && (
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Video className="h-5 w-5 text-red-500" />
                  <span>فيديوهات وشروحات المعلم ({teacher.demoVideos.length})</span>
                </h2>
                <div className="space-y-4">
                  {teacher.demoVideos.map((v) => (
                    <div key={v.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950">
                      <div className="aspect-video w-full">
                        <iframe
                          src={`https://www.youtube.com/embed/${v.youtubeId}`}
                          title={v.title}
                          className="w-full h-full"
                          allowFullScreen
                        />
                      </div>
                      <div className="p-3 text-xs font-bold text-slate-800 dark:text-slate-200">{v.title}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Direct Chat (when active_paid) */}
            {myBooking && myBooking.status === 'active_paid' && (
              <div className="rounded-3xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-emerald-500" />
                  <span>التواصل المباشر مع أ/ {teacher.displayName}</span>
                </h3>

                <div className="max-h-72 overflow-y-auto space-y-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-100 dark:border-slate-800">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">ابدأ المحادثة مع معلمك الآن!</p>
                  ) : (
                    messages.map((m) => (
                      <div
                        key={m.id}
                        className={`max-w-[80%] rounded-2xl p-3 text-xs ${
                          m.senderRole === 'student'
                            ? 'bg-[#4F5DE4] text-white mr-auto'
                            : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-white border border-slate-200 dark:border-slate-700 ml-auto'
                        }`}
                      >
                        <p className="font-bold text-[10px] opacity-80 mb-0.5">{m.senderName}</p>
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
                    placeholder="اكتب رسالتك للمعلم..."
                    className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={sendingMsg}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-xs font-bold"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>إرسال</span>
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Right Sidebar: Session Price & Booking Card */}
          {!isTeacher && (
          <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-[#F57005]" />
                  <span>حجز حصة خاصة</span>
                </h2>
                {selectedSubjectPrice && (
                  <span className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-3 py-1 text-xs font-black">
                    {selectedSubjectPrice.priceSAR} ر.س / {selectedSubjectPrice.priceEGP} ج.م
                  </span>
                )}
              </div>

              {!user ? (
                <div className="space-y-3 text-center py-4">
                  <p className="text-xs text-slate-500">سجّل دخولك أولاً لتتمكن من حجز حصة مع المعلم.</p>
                  <Link href="/auth/login" className="inline-block rounded-xl bg-[#4F5DE4] text-white px-5 py-2.5 text-xs font-bold">
                    تسجيل الدخول
                  </Link>
                </div>
              ) : myBooking && myBooking.status !== 'rejected' ? (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">المادة / المقرر:</span>
                      <span className="font-black text-slate-900 dark:text-white">
                        {myBooking.allSubjectsUnlocked
                          ? `جميع المواد (${(myBooking.unlockedSubjects || []).join('، ')})`
                          : myBooking.subject}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">الحالة:</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                        myBooking.status === 'active_paid'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : myBooking.status === 'approved_awaiting_payment'
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-gold-400'
                            : 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                      }`}>
                        {myBooking.status === 'active_paid'
                          ? 'مؤكد ومدفوع ✓'
                          : myBooking.status === 'approved_awaiting_payment'
                            ? 'وافق المعلم — بانتظار الدفع'
                            : 'بانتظار موافقة المعلم'}
                      </span>
                    </div>
                    {myBooking.scheduledAt && (
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200 dark:border-slate-700">
                        <span className="font-bold text-slate-500 flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" /> موعد الحصة:
                        </span>
                        <span className="font-black text-primary-600 dark:text-gold-400">
                          {new Date(myBooking.scheduledAt).toLocaleString('ar-EG', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                    )}
                    {myBooking.teacherNote && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                        ملاحظة المعلم: {myBooking.teacherNote}
                      </p>
                    )}
                    {myBooking.status === 'active_paid' && myBooking.meetingUrl && (
                      <a
                        href={myBooking.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 w-full inline-flex items-center justify-center rounded-xl bg-emerald-600 text-white py-2 text-xs font-bold"
                      >
                        دخول رابط الحصة المباشرة
                      </a>
                    )}
                  </div>

                  {myBooking.status === 'approved_awaiting_payment' && (
                    <div className="rounded-2xl border border-gold-500/40 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3">
                      <p className="text-xs font-black text-amber-800 dark:text-gold-400 flex items-center gap-1.5">
                        <CreditCard className="h-4 w-4" />
                        <span>أتمم دفع الحصة ({myBooking.priceSAR} ر.س / {myBooking.priceEGP} ج.م)</span>
                      </p>

                      {paymentFeedback && (
                        <p role="alert" className="text-xs font-bold text-rose-600">{paymentFeedback}</p>
                      )}

                      {!payDetails ? (
                        <div className="space-y-2.5">
                          <select
                            value={payMethod}
                            onChange={(e) => setPayMethod(e.target.value as any)}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-xs font-bold text-slate-900 dark:text-white"
                          >
                            <option value="stcpay">STC Pay (السعودية)</option>
                            <option value="bank_sa">تحويل بنكي — آيبان (السعودية)</option>
                            <option value="vodafone_cash">فودافون كاش (مصر)</option>
                            <option value="wepay">WE Pay — وي باي (مصر)</option>
                            <option value="instapay">إنستاباي InstaPay (مصر)</option>
                          </select>
                          <button
                            type="button"
                            onClick={handleShowPaymentDetails}
                            disabled={payLoading}
                            className="w-full rounded-xl bg-[#F57005] hover:bg-[#ea580c] text-white py-2.5 text-xs font-black shadow"
                          >
                            {payLoading ? 'جاري عرض بيانات الدفع...' : 'عرض رقم التحويل وإرسال الإيصال'}
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2.5 text-xs">
                          <p className="font-bold text-slate-700 dark:text-slate-200">
                            {payDetails.paymentDetails?.methodLabel} — {payDetails.paymentDetails?.accountLabel}:
                          </p>
                          {payDetails.paymentDetails?.accountValue && (
                            <div className="flex items-center justify-between rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2">
                              <span className="font-mono font-black text-primary-600 dark:text-gold-400" dir="ltr">
                                {payDetails.paymentDetails.accountValue}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(payDetails.paymentDetails.accountValue);
                                  setCopiedAcc(true);
                                  setTimeout(() => setCopiedAcc(false), 2000);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-600"
                              >
                                <Copy className="h-3 w-3" />
                                {copiedAcc ? 'تم النسخ' : 'نسخ'}
                              </button>
                            </div>
                          )}
                          <a
                            href={payDetails.botUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#24A1DE] text-white py-2.5 text-xs font-bold"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>إرسال الإيصال عبر @AlhadaafEduBot</span>
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleBookSession} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      اختر المادة:
                    </label>
                    <select
                      value={selectedSubject}
                      onChange={(e) => setSelectedSubject(e.target.value)}
                      required
                      disabled={finalSubjectOptions.length === 0}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      {finalSubjectOptions.length === 0 && <option value="">لا توجد مواد مسجلة لدى المعلم</option>}
                      {finalSubjectOptions.map((sub, i) => (
                        <option key={i} value={sub}>{sub}</option>
                      ))}
                    </select>
                  </div>

                  {selectedSubjectPrice ? (
                    <p className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs font-black text-emerald-700 dark:text-emerald-300">
                      سعر حصة {selectedSubject}: {selectedSubjectPrice.priceSAR} ر.س / {selectedSubjectPrice.priceEGP} ج.م
                    </p>
                  ) : (
                    <p className="rounded-xl bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs font-bold text-amber-700 dark:text-amber-300">
                      لم يُحدد سعر لهذه المادة بعد. يرجى التواصل مع الإدارة.
                    </p>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      ملاحظات أو أوقات مقترحة للحصة:
                    </label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="اكتب الدرس أو الأوقات المناسبة لك..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>

                  {bookingFeedback && (
                    <div className={`rounded-xl p-3 text-xs font-bold flex items-center gap-2 ${
                      bookingError
                        ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    }`}>
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{bookingFeedback}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={bookingSubmitting || !selectedSubjectPrice}
                    className="w-full rounded-xl bg-gradient-to-r from-[#4F5DE4] to-indigo-700 hover:from-[#3d49cb] hover:to-indigo-800 text-white py-3 text-xs font-black shadow-md transition-all cursor-pointer"
                  >
                    {bookingSubmitting ? 'جاري إرسال الطلب...' : 'إرسال طلب حجز الحصة'}
                  </button>
                </form>
              )}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
