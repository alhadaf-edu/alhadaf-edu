'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useLessons } from '@/context/LessonsContext';
import { ARAB_COUNTRIES, getStagesForCountry, getSubjectsForCountry } from '@/lib/curriculumData';
import { extractYouTubeId } from '@/lib/youtube';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { BookingRequest, CountryCode, DirectMessage, Lesson, Question, Quiz, StageType, TeacherDemoVideo, TeacherPayout, TeacherPayoutMethod, TeacherPost } from '@/types';
import IslamicPattern from '@/components/layout/IslamicPattern';
import {
  BookOpenCheck,
  Video,
  HelpCircle,
  Plus,
  Trash2,
  FileText,
  Save,
  X,
  CheckCircle2,
  Lock,
  Sparkles,
  Clock,
  Calendar,
  User,
  MessageSquare,
  Send,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

export default function TeacherDashboardPage() {
  const { user, profile, isTeacher, isAdmin, loading: authLoading, updateUserProfile } = useAuth();
  const { lessons, quizzes, addLesson, deleteLesson, addQuiz, deleteQuiz } = useLessons();

  const [activeTab, setActiveTab] = useState<'lessons' | 'quizzes' | 'posts' | 'bookings' | 'earnings' | 'profile'>('lessons');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'profile' || tabParam === 'lessons' || tabParam === 'quizzes' || tabParam === 'posts' || tabParam === 'bookings' || tabParam === 'earnings') {
        setActiveTab(tabParam);
      }
    }
  }, []);
  const [notice, setNotice] = useState('');
  const [noticeIsError, setNoticeIsError] = useState(false);

  // Teacher's locked country
  const teacherCountry: CountryCode = (profile?.country || 'sa') as CountryCode;
  const countryInfo = ARAB_COUNTRIES.find((c) => c.code === teacherCountry) || ARAB_COUNTRIES[0];
  const stages = getStagesForCountry(teacherCountry);

  // Teacher Public Profile State
  const [bio, setBio] = useState('');
  const [subjectsText, setSubjectsText] = useState('');
  const [experienceYears, setExperienceYears] = useState(3);
  const [demoVideos, setDemoVideos] = useState<TeacherDemoVideo[]>([]);
  const [demoTitle, setDemoTitle] = useState('');
  const [demoUrl, setDemoUrl] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [teacherProfileLoading, setTeacherProfileLoading] = useState(false);
  const [teacherProfileLoaded, setTeacherProfileLoaded] = useState(false);
  const [teacherProfileLoadError, setTeacherProfileLoadError] = useState('');
  const [teacherPhoto, setTeacherPhoto] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [teacherStages, setTeacherStages] = useState<StageType[]>([]);
  const [teacherGrades, setTeacherGrades] = useState<number[]>([]);
  const [payoutMethod, setPayoutMethod] = useState<TeacherPayoutMethod>('stcpay');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [payoutHolderName, setPayoutHolderName] = useState('');
  const [earningsSummary, setEarningsSummary] = useState<{
    paidSessionsCount: number;
    totalEarnedSAR: number;
    totalEarnedEGP: number;
    totalPaidSAR: number;
    totalPaidEGP: number;
    remainingSAR: number;
    remainingEGP: number;
  } | null>(null);
  const [teacherPayouts, setTeacherPayouts] = useState<TeacherPayout[]>([]);

  // Bookings & Direct Chat State
  const [bookings, setBookings] = useState<BookingRequest[]>([]);
  const [refreshingBookings, setRefreshingBookings] = useState(false);
  const [scheduleDateMap, setScheduleDateMap] = useState<Record<string, string>>({});
  const [meetingUrlMap, setMeetingUrlMap] = useState<Record<string, string>>({});
  const [teacherNoteMap, setTeacherNoteMap] = useState<Record<string, string>>({});
  const [activeChatBookingId, setActiveChatBookingId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<DirectMessage[]>([]);
  const [chatInput, setChatInput] = useState('');

  // Teacher LinkedIn-style Educational Posts State
  const [posts, setPosts] = useState<TeacherPost[]>([]);
  const [postContent, setPostContent] = useState('');
  const [postYoutubeUrl, setPostYoutubeUrl] = useState('');
  const [postVisibility, setPostVisibility] = useState<'public' | 'private'>('public');
  const [publishingPost, setPublishingPost] = useState(false);

  const loadTeacherData = useCallback(async () => {
    if (!profile?.uid) return;
    setTeacherProfileLoading(true);
    setTeacherProfileLoaded(false);
    setTeacherProfileLoadError('');
    try {
      const teacherResponse = await fetch(`/api/teachers?uid=${encodeURIComponent(profile.uid)}`, {
        cache: 'no-store',
      });
      const teacherData = await teacherResponse.json();
      if (!teacherResponse.ok || !teacherData?.ok) {
        throw new Error(teacherData?.error || 'تعذر تحميل ملف المعلم من الخادم.');
      }

      const savedTeacher = teacherData.teacher;
      setBio(savedTeacher?.bio || '');
      setSubjectsText((savedTeacher?.subjects || []).join('، '));
      setExperienceYears(savedTeacher?.experienceYears || 3);
      setDemoVideos(savedTeacher?.demoVideos || []);
      setTeacherPhoto(savedTeacher?.photoURL || profile?.photoURL || '');
      setTeacherStages(Array.isArray(savedTeacher?.stages)
        ? savedTeacher.stages
        : profile?.stage ? [profile.stage] : []);
      setTeacherGrades(Array.isArray(savedTeacher?.grades)
        ? savedTeacher.grades
        : profile?.gradeNumber ? [Number(profile.gradeNumber)] : []);
      if (savedTeacher?.payoutMethod) setPayoutMethod(savedTeacher.payoutMethod);
      setPayoutAccount(savedTeacher?.payoutAccount || '');
      setPayoutHolderName(savedTeacher?.payoutHolderName || '');
      setTeacherProfileLoaded(true);

      const requests = await Promise.allSettled([
        fetch(`/api/bookings?teacherUid=${encodeURIComponent(profile.uid)}`, { cache: 'no-store' }).then((r) => r.json()),
        fetch(`/api/teacher-posts?teacherUid=${encodeURIComponent(profile.uid)}`, { cache: 'no-store' }).then((r) => r.json()),
        fetch(`/api/teacher-payouts?teacherUid=${encodeURIComponent(profile.uid)}`, { cache: 'no-store' }).then((r) => r.json()),
      ]);
      const [bookingsResult, postsResult, payoutsResult] = requests;
      if (bookingsResult.status === 'fulfilled' && bookingsResult.value?.ok && Array.isArray(bookingsResult.value.bookings)) {
        setBookings(bookingsResult.value.bookings);
      }
      if (postsResult.status === 'fulfilled' && postsResult.value?.ok && Array.isArray(postsResult.value.posts)) {
        setPosts(postsResult.value.posts);
      }
      if (payoutsResult.status === 'fulfilled' && payoutsResult.value?.ok) {
        if (payoutsResult.value.summary) setEarningsSummary(payoutsResult.value.summary);
        if (Array.isArray(payoutsResult.value.payouts)) setTeacherPayouts(payoutsResult.value.payouts);
      }
      requests.forEach((result) => {
        if (result.status === 'rejected') {
          console.error('Could not load supplementary teacher dashboard data:', result.reason);
        }
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'تعذر تحميل ملف المعلم.';
      setTeacherProfileLoadError(message);
      console.error('Could not load teacher profile:', error);
    } finally {
      setTeacherProfileLoading(false);
    }
  }, [profile?.uid, profile?.photoURL, profile?.stage, profile?.gradeNumber]);

  const refreshBookings = useCallback(async () => {
    if (!profile?.uid) return;
    setRefreshingBookings(true);
    try {
      const res = await fetch(`/api/bookings?teacherUid=${encodeURIComponent(profile.uid)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !Array.isArray(data.bookings)) {
        throw new Error(data?.error || 'تعذر تحديث طلبات الحجز.');
      }
      setBookings(data.bookings);
    } catch (error) {
      console.error('Teacher booking refresh failed:', error);
    } finally {
      setRefreshingBookings(false);
    }
  }, [profile?.uid]);

  useEffect(() => {
    if (profile?.uid && (isTeacher || isAdmin)) {
      loadTeacherData();
    }
  }, [profile?.uid, isTeacher, isAdmin, loadTeacherData]);

  useEffect(() => {
    if (!profile?.uid || activeTab !== 'bookings') return;
    const intervalId = window.setInterval(refreshBookings, 15000);
    return () => window.clearInterval(intervalId);
  }, [activeTab, profile?.uid, refreshBookings]);

  // Add Lesson Modal
  const [lessonModalOpen, setLessonModalOpen] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [newLesson, setNewLesson] = useState<Partial<Lesson>>({
    title: '',
    description: '',
    stage: stages[0]?.id || 'middle',
    gradeNumber: 1,
    subjectId: '',
    term: 1,
    youtubeUrl: '',
    pdfUrl: '',
    pdfTitle: '',
    isPremium: false,
  });

  // Add Quiz Modal
  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [newQuiz, setNewQuiz] = useState<{
    title: string;
    description: string;
    stage: StageType;
    gradeNumber: number;
    subjectId: string;
    durationMinutes: number;
    passingScore: number;
    isPremium: boolean;
    questions: Question[];
  }>({
    title: '',
    description: '',
    stage: stages[0]?.id || 'middle',
    gradeNumber: 1,
    subjectId: '',
    durationMinutes: 15,
    passingScore: 60,
    isPremium: false,
    questions: [
      {
        id: 'q1',
        question: '',
        options: ['', '', '', ''],
        correctAnswerIndex: 0,
        explanation: '',
      },
    ],
  });

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary-600 border-t-transparent" />
      </div>
    );
  }

  if (!user || (!isTeacher && !isAdmin)) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-xl space-y-4">
          <Lock className="h-12 w-12 text-amber-500 mx-auto" />
          <h1 className="text-lg font-black text-slate-900 dark:text-white">
            لوحة المعلم مخصصة لحسابات المعلمين
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            سجّل الدخول بحساب معلم لإدارة دروسك وملخصاتك واختباراتك لدولتك.
          </p>
          <Link
            href="/curriculum"
            className="inline-flex items-center justify-center rounded-xl bg-primary-600 text-white px-5 py-2.5 text-xs font-bold"
          >
            العودة إلى المناهج
          </Link>
        </div>
      </div>
    );
  }

  const countryLessons = lessons.filter((l) => (l.country || 'sa') === teacherCountry);
  const myLessons = isAdmin
    ? countryLessons
    : countryLessons.filter((l) => l.createdBy === profile?.uid);

  const countryQuizzes = quizzes.filter((q) => (q.country || 'sa') === teacherCountry);
  const myQuizzes = isAdmin
    ? countryQuizzes
    : countryQuizzes.filter((q) => q.createdBy === profile?.uid);

  const lessonSubjects = getSubjectsForCountry(
    teacherCountry,
    (newLesson.stage || 'middle') as StageType,
    newLesson.gradeNumber
  );
  const quizSubjects = getSubjectsForCountry(teacherCountry, newQuiz.stage, newQuiz.gradeNumber);

  const showNotice = (msg: string, isError = false) => {
    setNotice(msg);
    setNoticeIsError(isError);
    setTimeout(() => setNotice(''), 4000);
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPdf(true);
    try {
      const result = await uploadToCloudinary(file);
      if (result.url) {
        setNewLesson((prev) => ({
          ...prev,
          pdfUrl: result.url,
          pdfTitle: prev.pdfTitle || file.name,
        }));
      }
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    const ytId = extractYouTubeId(newLesson.youtubeUrl || '') || 'dQw4w9WgXcQ';
    const subj = lessonSubjects.find((s) => s.id === newLesson.subjectId) || lessonSubjects[0];

    const lessonObj: Lesson = {
      id: `lesson_t_${Date.now()}`,
      title: (newLesson.title || '').trim(),
      description: (newLesson.description || '').trim(),
      stage: (newLesson.stage || 'middle') as StageType,
      gradeNumber: Number(newLesson.gradeNumber) || 1,
      subjectId: subj?.id || newLesson.subjectId || 'general',
      subjectName: subj?.name || 'مادة دراسية',
      country: teacherCountry,
      term: (newLesson.term as 1 | 2 | 3) || 1,
      youtubeId: ytId,
      youtubeUrl: newLesson.youtubeUrl || `https://www.youtube.com/watch?v=${ytId}`,
      thumbnailUrl: `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`,
      pdfUrl: newLesson.pdfUrl || undefined,
      pdfTitle: newLesson.pdfTitle || undefined,
      isPremium: Boolean(newLesson.isPremium),
      viewsCount: 0,
      likesCount: 0,
      createdBy: profile?.uid,
      createdByName: profile?.displayName || 'معلم',
      createdAt: new Date().toISOString(),
    };

    await addLesson(lessonObj);
    setLessonModalOpen(false);
    setNewLesson({
      title: '',
      description: '',
      stage: stages[0]?.id || 'middle',
      gradeNumber: 1,
      subjectId: '',
      term: 1,
      youtubeUrl: '',
      pdfUrl: '',
      pdfTitle: '',
      isPremium: false,
    });
    showNotice('تم نشر الدرس بنجاح في منهج دولتك!');
  };

  const handleSaveQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    const subj = quizSubjects.find((s) => s.id === newQuiz.subjectId) || quizSubjects[0];
    const validQuestions = newQuiz.questions.filter(
      (q) => q.question.trim() && q.options.some((o) => o.trim())
    );

    if (validQuestions.length === 0) return;

    const quizObj: Quiz = {
      id: `quiz_t_${Date.now()}`,
      title: newQuiz.title.trim(),
      description: newQuiz.description.trim() || undefined,
      stage: newQuiz.stage,
      gradeNumber: newQuiz.gradeNumber,
      subjectId: subj?.id || newQuiz.subjectId || 'general',
      country: teacherCountry,
      durationMinutes: Number(newQuiz.durationMinutes) || 15,
      passingScore: Number(newQuiz.passingScore) || 60,
      isPremium: newQuiz.isPremium,
      questions: validQuestions,
      createdBy: profile?.uid,
      createdByName: profile?.displayName || 'معلم',
      createdAt: new Date().toISOString(),
    };

    await addQuiz(quizObj);
    setQuizModalOpen(false);
    setNewQuiz({
      title: '',
      description: '',
      stage: stages[0]?.id || 'middle',
      gradeNumber: 1,
      subjectId: '',
      durationMinutes: 15,
      passingScore: 60,
      isPremium: false,
      questions: [
        { id: 'q1', question: '', options: ['', '', '', ''], correctAnswerIndex: 0, explanation: '' },
      ],
    });
    showNotice('تم نشر الاختبار بنجاح!');
  };

  const updateQuizQuestion = (idx: number, patch: Partial<Question>) => {
    setNewQuiz((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    }));
  };

  return (
    <div className="min-h-screen py-10 bg-slate-50/70 dark:bg-slate-950/60">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
        {/* Header Card */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#1A1736] via-[#242045] to-[#2A254D] text-white p-6 sm:p-8 shadow-xl border border-slate-800">
          <IslamicPattern variant="stars" opacity={0.06} />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-3 py-0.5 text-xs font-black mb-2">
                <BookOpenCheck className="h-4 w-4" />
                <span>لوحة المعلم — {countryInfo.flag} {countryInfo.name}</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black font-heading">
                مرحباً أستاذ {profile?.displayName}
              </h1>
              <p className="text-xs text-[#d0d5f9] mt-1">
                أضف دروسك المرئية، مذكرات الـ PDF، والاختبارات التفاعلية لطلاب {countryInfo.shortName}.
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => setLessonModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gold-500 hover:bg-gold-600 text-slate-950 px-4 py-2.5 text-xs font-black shadow transition-all cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة درس جديد</span>
              </button>
              <button
                type="button"
                onClick={() => setQuizModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F5DE4] hover:bg-[#3d49cb] text-white px-4 py-2.5 text-xs font-bold shadow transition-all cursor-pointer"
              >
                <HelpCircle className="h-4 w-4" />
                <span>إنشاء اختبار</span>
              </button>
              <Link
                href="/live-classes"
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2.5 text-xs font-black shadow transition-all"
              >
                <Video className="h-4 w-4" />
                <span>إدارة الحصص المباشرة</span>
              </Link>
            </div>
          </div>

          <div className="relative z-10 mt-6 pt-5 border-t border-white/10 grid grid-cols-2 sm:grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-2xl font-black text-gold-400">{myLessons.length}</div>
              <div className="text-xs text-slate-300">دروسي المنشورة</div>
            </div>
            <div>
              <div className="text-2xl font-black text-emerald-400">{myQuizzes.length}</div>
              <div className="text-xs text-slate-300">اختباراتي التفاعلية</div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-lg font-black text-sky-300">{countryInfo.flag} {countryInfo.shortName}</div>
              <div className="text-xs text-slate-300">المنهج المخصص</div>
            </div>
          </div>
        </div>

        {notice && (
          <div className={`flex items-center gap-2 rounded-2xl p-4 text-xs font-bold ${
            noticeIsError
              ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}>
            {noticeIsError
              ? <AlertCircle className="h-4 w-4 shrink-0" />
              : <CheckCircle2 className="h-4 w-4 shrink-0" />}
            <span>{notice}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="flex flex-wrap rounded-2xl bg-white dark:bg-slate-900 p-1.5 border border-slate-200 dark:border-slate-800 gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('lessons')}
            className={`flex-1 min-w-[120px] flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
              activeTab === 'lessons'
                ? 'bg-primary-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Video className="h-4 w-4" />
            <span>دروسي ({myLessons.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('quizzes')}
            className={`flex-1 min-w-[120px] flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
              activeTab === 'quizzes'
                ? 'bg-primary-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <HelpCircle className="h-4 w-4" />
            <span>اختباراتي ({myQuizzes.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('posts')}
            className={`flex-1 min-w-[130px] flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
              activeTab === 'posts'
                ? 'bg-[#4F5DE4] text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="h-4 w-4" />
            <span>منشوراتي ({posts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('bookings')}
            className={`flex-1 min-w-[150px] flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
              activeTab === 'bookings'
                ? 'bg-[#F57005] text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Calendar className="h-4 w-4" />
            <span>طلبات الحصص والبريد ({bookings.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('earnings')}
            className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
              activeTab === 'earnings'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>💰 المستحقات والأرباح</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-bold transition-all ${
              activeTab === 'profile'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <User className="h-4 w-4" />
            <span>ملفي الشخصي</span>
          </button>
        </div>

        {/* Tab 1: My Lessons */}
        {activeTab === 'lessons' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {myLessons.length === 0 ? (
              <div className="col-span-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
                <Video className="h-12 w-12 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  لم تقم بإضافة أي دروس بعد
                </p>
                <button
                  type="button"
                  onClick={() => setLessonModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary-600 text-white px-5 py-2.5 text-xs font-bold"
                >
                  <Plus className="h-4 w-4" />
                  <span>أضف درسك الأول</span>
                </button>
              </div>
            ) : (
              myLessons.map((lesson) => (
                <div
                  key={lesson.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold text-primary-600 dark:text-gold-400 bg-primary-50 dark:bg-slate-800 px-2.5 py-0.5 rounded-lg">
                        {lesson.subjectName} • الصف {lesson.gradeNumber}
                      </span>
                      {lesson.isPremium && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-gold-400 px-2 py-0.5 rounded-full">
                          <Sparkles className="h-3 w-3" />
                          للمشتركين
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white line-clamp-2">
                      {lesson.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {lesson.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                    <Link
                      href={`/lessons/${lesson.id}`}
                      className="text-xs font-bold text-primary-600 dark:text-gold-400 hover:underline"
                    >
                      معاينة الدرس
                    </Link>
                    <button
                      type="button"
                      onClick={() => deleteLesson(lesson.id)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-rose-500 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 2: My Quizzes */}
        {activeTab === 'quizzes' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {myQuizzes.length === 0 ? (
              <div className="col-span-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-3">
                <HelpCircle className="h-12 w-12 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  لم تقم بإنشاء أي اختبارات بعد
                </p>
                <button
                  type="button"
                  onClick={() => setQuizModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary-600 text-white px-5 py-2.5 text-xs font-bold"
                >
                  <Plus className="h-4 w-4" />
                  <span>أنشئ اختبارك الأول</span>
                </button>
              </div>
            ) : (
              myQuizzes.map((quiz) => (
                <div
                  key={quiz.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 mb-2">
                      <span>{quiz.questions.length} سؤال</span>
                      <span className="inline-flex items-center gap-1 text-primary-600 dark:text-gold-400">
                        <Clock className="h-3.5 w-3.5" />
                        {quiz.durationMinutes || 15} دقيقة
                      </span>
                    </div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">
                      {quiz.title}
                    </h3>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
                    <Link
                      href={`/quizzes/${quiz.id}`}
                      className="text-xs font-bold text-primary-600 dark:text-gold-400 hover:underline"
                    >
                      فتح الاختبار
                    </Link>
                    <button
                      type="button"
                      onClick={() => deleteQuiz(quiz.id)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-rose-500 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 2.5: Educational Posts (LinkedIn-style feed management) */}
        {activeTab === 'posts' && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="h-5 w-5 text-[#4F5DE4]" />
                <span>نشر منشور تعليمي جديد في صفحتك</span>
              </h3>

              <textarea
                rows={3}
                value={postContent}
                onChange={(e) => setPostContent(e.target.value)}
                placeholder="شارك ملخصاً، نصيحة دراسية، مسألة مهمة، أو إعلاناً لطلابك..."
                className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3.5 text-xs text-slate-900 dark:text-white"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="url"
                  value={postYoutubeUrl}
                  onChange={(e) => setPostYoutubeUrl(e.target.value)}
                  placeholder="رابط فيديو YouTube مرفق (اختياري)"
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                  dir="ltr"
                />

                <select
                  value={postVisibility}
                  onChange={(e) => setPostVisibility(e.target.value as 'public' | 'private')}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="public">🌍 منشور عام (يظهر لجميع الطلاب)</option>
                  <option value="private">🔒 منشور خاص (للمشتركين معك فقط)</option>
                </select>
              </div>

              <button
                type="button"
                disabled={publishingPost || !postContent.trim()}
                onClick={async () => {
                  if (!profile || !postContent.trim()) return;
                  setPublishingPost(true);
                  try {
                    const res = await fetch('/api/teacher-posts', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        teacherUid: profile.uid,
                        teacherName: profile.displayName,
                        teacherPhoto: profile.photoURL,
                        content: postContent.trim(),
                        youtubeUrl: postYoutubeUrl.trim(),
                        visibility: postVisibility,
                      }),
                    });
                    const d = await res.json();
                    if (d?.ok && d?.post) {
                      setPosts((prev) => [d.post, ...prev]);
                      setPostContent('');
                      setPostYoutubeUrl('');
                      showNotice('تم نشر المنشور في ملفك الشخصي بنجاح!');
                    }
                  } finally {
                    setPublishingPost(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-[#4F5DE4] hover:bg-[#3d49cb] text-white px-5 py-2.5 text-xs font-bold shadow disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{publishingPost ? 'جاري النشر...' : 'نشر المنشور'}</span>
              </button>
            </div>

            {/* Existing Posts List */}
            <div className="space-y-3">
              {posts.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-xs text-slate-400">
                  لم تنشر أية منشورات بعد.
                </div>
              ) : (
                posts.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[10px] font-black ${
                        p.visibility === 'public'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-gold-400'
                      }`}>
                        {p.visibility === 'public' ? '🌍 عام' : '🔒 خاص للمشتركين'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const nextVis = p.visibility === 'public' ? 'private' : 'public';
                            const res = await fetch('/api/teacher-posts', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ postId: p.id, visibility: nextVis }),
                            });
                            if (res.ok) {
                              setPosts((prev) =>
                                prev.map((x) => (x.id === p.id ? { ...x, visibility: nextVis } : x))
                              );
                            }
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300"
                        >
                          تحويل إلى {p.visibility === 'public' ? 'خاص' : 'عام'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/teacher-posts?id=${encodeURIComponent(p.id)}`, { method: 'DELETE' });
                            setPosts((prev) => prev.filter((x) => x.id !== p.id));
                          }}
                          className="text-rose-500 hover:text-rose-600 p-1"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-line leading-relaxed">
                      {p.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Booking Requests & Direct Student Messages */}
        {activeTab === 'bookings' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-black text-slate-900 dark:text-white">طلبات الحصص</h2>
              <button
                type="button"
                onClick={refreshBookings}
                disabled={refreshingBookings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingBookings ? 'animate-spin' : ''}`} />
                <span>تحديث الطلبات</span>
              </button>
            </div>
            {bookings.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-xs text-slate-400">
                لا توجد طلبات حجز حصص من الطلاب حتى الآن. أكمل ملفك الشخصي ليظهر للطلاب في صفحة المعلمين!
              </div>
            ) : (
              bookings.map((b) => (
                <div
                  key={b.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-900 dark:text-white">
                        الطالب: {b.studentName} — مادة {b.subject}
                      </h3>
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                        💰 أجرك المعتمد عن هذه الحصة: {b.teacherPayoutSAR ?? b.priceSAR} ر.س / {b.teacherPayoutEGP ?? b.priceEGP} ج.م
                      </p>
                      {b.notes && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          ملاحظات الطالب: {b.notes}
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
                        ? 'مدفوع ومؤكد ✓'
                        : b.status === 'approved_awaiting_payment'
                          ? 'بانتظار دفع الطالب'
                          : b.status === 'rejected'
                            ? 'مرفوض'
                            : 'طلب جديد'}
                    </span>
                  </div>

                  {b.status === 'pending_teacher' && (
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3 border border-slate-200 dark:border-slate-700">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            تحديد موعد الحصة:
                          </label>
                          <input
                            type="datetime-local"
                            value={scheduleDateMap[b.id] || ''}
                            onChange={(e) => setScheduleDateMap((prev) => ({ ...prev, [b.id]: e.target.value }))}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            رابط الحصة (اختياري):
                          </label>
                          <input
                            type="url"
                            placeholder="https://..."
                            value={meetingUrlMap[b.id] || ''}
                            onChange={(e) => setMeetingUrlMap((prev) => ({ ...prev, [b.id]: e.target.value }))}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-xs text-slate-900 dark:text-white"
                            dir="ltr"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            ملاحظة للطالب (اختياري):
                          </label>
                          <input
                            type="text"
                            placeholder="مثال: أحضر كتاب الطالب"
                            value={teacherNoteMap[b.id] || ''}
                            onChange={(e) => setTeacherNoteMap((prev) => ({ ...prev, [b.id]: e.target.value }))}
                            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const scheduledAt = scheduleDateMap[b.id];
                            if (!scheduledAt) {
                              showNotice('يرجى تحديد تاريخ ووقت الحصة أولاً.');
                              return;
                            }
                            const res = await fetch('/api/bookings', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                bookingId: b.id,
                                action: 'approve',
                                scheduledAt,
                                meetingUrl: meetingUrlMap[b.id] || '',
                                teacherNote: teacherNoteMap[b.id] || '',
                              }),
                            });
                            const data = await res.json();
                            if (data?.ok) {
                              showNotice('تمت الموافقة وإرسال موعد الحصة للطالب عبر المنصة وتيليجرام!');
                              loadTeacherData();
                            }
                          }}
                          className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold"
                        >
                          موافقة وتحديد الموعد
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch('/api/bookings', {
                              method: 'PATCH',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ bookingId: b.id, action: 'reject' }),
                            });
                            showNotice('تم رفض الطلب وإشعار الطالب.');
                            loadTeacherData();
                          }}
                          className="rounded-xl border border-rose-300 text-rose-600 px-4 py-2 text-xs font-bold"
                        >
                          رفض
                        </button>
                      </div>
                    </div>
                  )}

                  {b.scheduledAt && b.status !== 'pending_teacher' && (
                    <p className="text-xs font-bold text-primary-600 dark:text-gold-400">
                      📅 الموعد المحدد: {new Date(b.scheduledAt).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                  )}

                  {b.status === 'active_paid' && (
                    <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={async () => {
                          setActiveChatBookingId(b.id);
                          const res = await fetch(`/api/messages?bookingId=${encodeURIComponent(b.id)}`, { cache: 'no-store' });
                          const d = await res.json();
                          if (d?.ok) setChatMessages(d.messages || []);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>التواصل مع الطالب ({b.studentName})</span>
                      </button>

                      {activeChatBookingId === b.id && (
                        <div className="space-y-2.5 rounded-2xl bg-slate-50 dark:bg-slate-950 p-4 border border-slate-200 dark:border-slate-800">
                          <div className="max-h-52 overflow-y-auto space-y-2">
                            {chatMessages.length === 0 ? (
                              <p className="text-xs text-slate-400 text-center py-4">لا توجد رسائل بعد.</p>
                            ) : (
                              chatMessages.map((m) => (
                                <div
                                  key={m.id}
                                  className={`max-w-[80%] rounded-xl p-2.5 text-xs ${
                                    m.senderRole === 'teacher'
                                      ? 'bg-emerald-600 text-white mr-auto'
                                      : 'bg-white dark:bg-slate-800 text-slate-800 dark:text-white ml-auto'
                                  }`}
                                >
                                  <p className="font-bold text-[10px] opacity-75">{m.senderName}</p>
                                  <p>{m.text}</p>
                                </div>
                              ))
                            )}
                          </div>
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!chatInput.trim() || !profile) return;
                              const res = await fetch('/api/messages', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  bookingId: b.id,
                                  senderUid: profile.uid,
                                  senderName: profile.displayName,
                                  senderRole: 'teacher',
                                  text: chatInput.trim(),
                                }),
                              });
                              const d = await res.json();
                              if (d?.ok && d?.message) {
                                setChatMessages((prev) => [...prev, d.message]);
                                setChatInput('');
                              }
                            }}
                            className="flex gap-2"
                          >
                            <input
                              type="text"
                              value={chatInput}
                              onChange={(e) => setChatInput(e.target.value)}
                              placeholder="اكتب رسالتك للطالب..."
                              className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white"
                            />
                            <button type="submit" className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold flex items-center gap-1">
                              <Send className="h-3.5 w-3.5" />
                              <span>إرسال</span>
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* Tab 4: Teacher Public Profile Editor */}
        {activeTab === 'profile' && (
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-5">
            {teacherProfileLoading && (
              <p role="status" className="text-sm font-bold text-slate-500">جارٍ تحميل ملف المعلم المحفوظ...</p>
            )}
            {teacherProfileLoadError && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                <span>{teacherProfileLoadError}</span>
                <button
                  type="button"
                  onClick={() => void loadTeacherData()}
                  disabled={teacherProfileLoading}
                  className="rounded-lg bg-rose-600 px-4 py-2 text-white disabled:opacity-50"
                >
                  إعادة تحميل الملف
                </button>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  ملف المعلم العام (يظهر للطلاب عند التصفح والحجز)
                </h3>
                <p className="text-xs text-slate-500">أضف تخصصك، خبرتك، وفيديوهاتك التعريفية.</p>
              </div>
              {profile?.uid && (
                <Link
                  href={`/teachers/${user?.uid || profile.uid}`}
                  className="rounded-xl border border-primary-200 dark:border-primary-800 px-3.5 py-2 text-xs font-bold text-primary-600 dark:text-gold-400"
                >
                  معاينة صفحتي العامة ←
                </Link>
              )}
            </div>

            {/* Profile Photo Upload */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white font-black text-2xl overflow-hidden shadow">
                {teacherPhoto || profile?.photoURL ? (
                  <img
                    src={teacherPhoto || profile?.photoURL}
                    alt={profile?.displayName || 'صورة المعلم'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  (profile?.displayName || 'م').charAt(0)
                )}
              </div>
              <div className="flex-1 space-y-1.5">
                <p className="text-xs font-black text-slate-800 dark:text-white">
                  الصورة الشخصية للمعلم
                </p>
                <p className="text-[11px] text-slate-500">
                  ارفع صورة واضحة تظهر للطلاب في بطاقة المعلم والملف الشخصي.
                </p>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:opacity-90 text-white px-3.5 py-2 text-xs font-bold">
                  <span>{uploadingPhoto ? 'جاري رفع الصورة...' : 'رفع / تغيير الصورة الشخصية'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingPhoto}
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploadingPhoto(true);
                      try {
                        const uploaded = await uploadToCloudinary(file, 'alhadaf_avatars');
                        setTeacherPhoto(uploaded.url);
                        await updateUserProfile({ photoURL: uploaded.url });
                        showNotice('تم رفع الصورة الشخصية بنجاح! اضغط حفظ لتأكيد نشرها.');
                      } catch {
                        showNotice('تعذر رفع الصورة، يرجى المحاولة بصورة أخرى.');
                      } finally {
                        setUploadingPhoto(false);
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="max-w-xs">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  سنوات الخبرة:
                </label>
                <input
                  type="number"
                  min={1}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  المراحل الدراسية التي تدرّسها:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {stages.map((s) => {
                    const active = teacherStages.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          setTeacherStages((prev) =>
                            prev.includes(s.id) ? prev.filter((x) => x !== s.id) : [...prev, s.id]
                          )
                        }
                        className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition-all ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {s.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  الصفوف الدراسية التي تدرّسها:
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map((g) => {
                    const active = teacherGrades.includes(g);
                    const label = g === 1 ? 'الأول' : g === 2 ? 'الثاني' : g === 3 ? 'الثالث' : g === 4 ? 'الرابع' : g === 5 ? 'الخامس' : 'السادس';
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() =>
                          setTeacherGrades((prev) =>
                            prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g].sort((a, b) => a - b)
                          )
                        }
                        className={`rounded-xl px-2.5 py-1.5 text-xs font-bold border transition-all ${
                          active
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        الصف {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                المواد التي تدرّسها (اختر أو اكتب وافصل بينها بفاصلة):
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {Array.from(
                  new Set(
                    (teacherStages.length > 0 ? teacherStages : stages.map((s) => s.id)).flatMap((st) =>
                      getSubjectsForCountry(teacherCountry, st, 1).map((sub) => sub.name)
                    )
                  )
                ).map((subName) => {
                  const currentList = subjectsText.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
                  const active = currentList.includes(subName);
                  return (
                    <button
                      key={subName}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? currentList.filter((s) => s !== subName)
                          : [...currentList, subName];
                        setSubjectsText(next.join('، '));
                      }}
                      className={`rounded-xl px-2.5 py-1 text-[11px] font-bold border transition-all ${
                        active
                          ? 'bg-primary-600 text-white border-primary-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {subName}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                placeholder="مثال: الرياضيات، الفيزياء، القدرات الكمي"
                value={subjectsText}
                onChange={(e) => setSubjectsText(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                نبذة تعريفية عنك وعن أسلوب شرحك:
              </label>
              <textarea
                rows={3}
                placeholder="اكتب نبذة مختصرة للطلاب..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
              />
            </div>

            {/* Demo Videos */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                فيديوهات تعريفية / شروحات لعرضها في صفحتك للطلاب:
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="عنوان الفيديو"
                  value={demoTitle}
                  onChange={(e) => setDemoTitle(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="url"
                  placeholder="رابط YouTube"
                  value={demoUrl}
                  onChange={(e) => setDemoUrl(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => {
                    const ytId = extractYouTubeId(demoUrl);
                    if (!ytId || !demoTitle.trim()) return;
                    setDemoVideos((prev) => [
                      ...prev,
                      { id: `dv_${Date.now()}`, title: demoTitle.trim(), youtubeUrl: demoUrl.trim(), youtubeId: ytId },
                    ]);
                    setDemoTitle('');
                    setDemoUrl('');
                  }}
                  className="rounded-xl bg-primary-600 text-white px-4 py-2.5 text-xs font-bold"
                >
                  + إضافة فيديو
                </button>
              </div>

              {demoVideos.length > 0 && (
                <div className="space-y-2">
                  {demoVideos.map((dv) => (
                    <div key={dv.id} className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs">
                      <span className="font-bold text-slate-800 dark:text-white">{dv.title}</span>
                      <button
                        type="button"
                        onClick={() => setDemoVideos((prev) => prev.filter((x) => x.id !== dv.id))}
                        className="text-rose-500 font-bold"
                      >
                        حذف
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Payout Method Editor */}
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <label className="block text-xs font-black text-slate-800 dark:text-white">
                💳 وسيلة استلام المستحقات المالية (أجر الحصص / الدفع الشهري):
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value as TeacherPayoutMethod)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                >
                  <option value="stcpay">STC Pay (السعودية)</option>
                  <option value="bank_sa">تحويل بنكي — آيبان IBAN (السعودية)</option>
                  <option value="vodafone_cash">فودافون كاش (مصر)</option>
                  <option value="wepay">WE Pay — وي باي (مصر)</option>
                  <option value="instapay">إنستاباي InstaPay (مصر)</option>
                </select>
                <input
                  type="text"
                  placeholder="اسم صاحب الحساب / المحفظة"
                  value={payoutHolderName}
                  onChange={(e) => setPayoutHolderName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="text"
                  placeholder="رقم المحفظة / الآيبان / إنستاباي"
                  value={payoutAccount}
                  onChange={(e) => setPayoutAccount(e.target.value)}
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={savingProfile || teacherProfileLoading || !teacherProfileLoaded}
              onClick={async () => {
                if (!profile || !user) return;
                if (!teacherProfileLoaded) {
                  showNotice('يجب تحميل ملف المعلم من الخادم قبل حفظ التعديلات.', true);
                  return;
                }
                setSavingProfile(true);
                try {
                  const subjects = subjectsText
                    .split(/[،,]/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  const res = await fetch('/api/teachers', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${await user.getIdToken()}`,
                    },
                    body: JSON.stringify({
                      uid: user.uid,
                      accountType: 'teacher',
                      displayName: profile.displayName,
                      photoURL: teacherPhoto || profile.photoURL,
                      country: teacherCountry,
                      stages: teacherStages,
                      grades: teacherGrades,
                      bio,
                      subjects,
                      experienceYears,
                      demoVideos,
                      telegramId: profile.telegramId,
                      payoutMethod,
                      payoutAccount,
                      payoutHolderName,
                      agreedToCharter: true,
                    }),
                  });
                  const d = await res.json();
                  if (!res.ok || !d?.ok) {
                    throw new Error(d?.error || 'تعذر حفظ ملفك الشخصي.');
                  }
                  const verifyResponse = await fetch(`/api/teachers?uid=${encodeURIComponent(profile.uid)}`, {
                    cache: 'no-store',
                  });
                  const verifyData = await verifyResponse.json();
                  if (!verifyResponse.ok || !verifyData?.ok || !verifyData?.teacher) {
                    throw new Error(verifyData?.error || 'تم إرسال الحفظ لكن تعذر التحقق من الملف المحفوظ. أعد تحميل الملف قبل المحاولة مرة أخرى.');
                  }
                  const savedTeacher = verifyData.teacher;
                  const savedSubjects: string[] = Array.isArray(savedTeacher.subjects) ? savedTeacher.subjects : [];
                  if (savedTeacher.bio !== bio.trim()
                    || subjects.some((subject) => !savedSubjects.some((savedSubject) => savedSubject.trim() === subject))
                    || JSON.stringify(savedTeacher.stages || []) !== JSON.stringify(teacherStages)
                    || JSON.stringify(savedTeacher.grades || []) !== JSON.stringify(teacherGrades)
                    || savedTeacher.experienceYears !== experienceYears
                    || JSON.stringify(savedTeacher.demoVideos || []) !== JSON.stringify(demoVideos)
                    || savedTeacher.payoutMethod !== payoutMethod
                    || savedTeacher.payoutAccount !== payoutAccount.trim()
                    || savedTeacher.payoutHolderName !== payoutHolderName.trim()
                    || (subjects.length === 0 && savedSubjects.length > 0)) {
                    throw new Error('لم تتطابق البيانات المحفوظة مع التعديلات. أعد تحميل الملف وحاول مرة أخرى.');
                  }
                  await updateUserProfile({ role: 'teacher', accountType: 'teacher' });
                  setBio(savedTeacher.bio || '');
                  setSubjectsText((savedTeacher.subjects || []).join('، '));
                  setTeacherStages(savedTeacher.stages || []);
                  setTeacherGrades(savedTeacher.grades || []);
                  setDemoVideos(savedTeacher.demoVideos || []);
                  setTeacherPhoto(savedTeacher.photoURL || profile.photoURL || '');
                  setTeacherProfileLoaded(true);
                  showNotice('تم حفظ ملفك الشخصي وتحديثه للطلاب بنجاح!');
                } catch (error) {
                  showNotice(error instanceof Error ? error.message : 'تعذر حفظ ملفك الشخصي.', true);
                } finally {
                  setSavingProfile(false);
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-3 text-xs font-bold shadow disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{savingProfile ? 'جارٍ حفظ وتحديث الملف...' : 'حفظ وتحديث الملف الشخصي'}</span>
            </button>
          </div>
        )}

        {/* Tab 5: Teacher Earnings & Payouts */}
        {activeTab === 'earnings' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
                <p className="text-xs font-bold text-slate-500">إجمالي أرباح الحصص المدفوعة ({earningsSummary?.paidSessionsCount || 0} حصة)</p>
                <p className="text-xl font-black text-emerald-600 mt-1">
                  {earningsSummary?.totalEarnedSAR || 0} ر.س / {earningsSummary?.totalEarnedEGP || 0} ج.م
                </p>
              </div>
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
                <p className="text-xs font-bold text-slate-500">إجمالي ما تم تحويله لك</p>
                <p className="text-xl font-black text-primary-600 dark:text-gold-400 mt-1">
                  {earningsSummary?.totalPaidSAR || 0} ر.س / {earningsSummary?.totalPaidEGP || 0} ج.م
                </p>
              </div>
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
                <p className="text-xs font-bold text-slate-500">الرصيد المتبقي للصرف</p>
                <p className="text-xl font-black text-[#F57005] mt-1">
                  {earningsSummary?.remainingSAR || 0} ر.س / {earningsSummary?.remainingEGP || 0} ج.م
                </p>
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs space-y-1">
                <p className="font-black text-slate-900 dark:text-white">وسيلة استلام المستحقات الحالية:</p>
                <p className="text-slate-600 dark:text-slate-300">
                  {payoutMethod} {payoutAccount ? `— ${payoutAccount}` : '(لم تُحدد بعد)'} {payoutHolderName ? `(${payoutHolderName})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="rounded-xl bg-slate-900 dark:bg-slate-700 text-white px-4 py-2 text-xs font-bold"
              >
                تعديل وسيلة الاستلام
              </button>
            </div>

            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">سجل التحويلات المستلمة</h3>
              {teacherPayouts.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">لم يتم تسجيل تحويلات مالية بعد.</p>
              ) : (
                <div className="space-y-2">
                  {teacherPayouts.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 dark:border-slate-800 p-3 text-xs">
                      <div>
                        <p className="font-black text-slate-900 dark:text-white">
                          {p.payoutMode === 'monthly' ? 'تسوية شهرية' : 'دفع أجر حصة'} — {p.amountSAR > 0 ? `${p.amountSAR} ر.س` : ''} {p.amountEGP > 0 ? `${p.amountEGP} ج.م` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {p.payoutMethod} {p.payoutAccount ? `(${p.payoutAccount})` : ''} {p.note ? `• ${p.note}` : ''}
                        </p>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {new Date(p.createdAt).toLocaleDateString('ar-EG')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal: Add Lesson */}
      {lessonModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                إضافة درس جديد ({countryInfo.flag} {countryInfo.shortName})
              </h3>
              <button type="button" onClick={() => setLessonModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSaveLesson} className="space-y-3">
              <input
                type="text"
                required
                placeholder="عنوان الدرس (مثال: شرح المعادلات التربيعية)"
                value={newLesson.title || ''}
                onChange={(e) => setNewLesson({ ...newLesson, title: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
              />

              <textarea
                rows={3}
                required
                placeholder="وصف مختصر لمحتوى الدرس..."
                value={newLesson.description || ''}
                onChange={(e) => setNewLesson({ ...newLesson, description: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={newLesson.stage}
                  onChange={(e) => setNewLesson({ ...newLesson, stage: e.target.value as StageType })}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                >
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>

                <select
                  value={newLesson.gradeNumber}
                  onChange={(e) => setNewLesson({ ...newLesson, gradeNumber: Number(e.target.value) })}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                >
                  {[1, 2, 3, 4, 5, 6].map((g) => (
                    <option key={g} value={g}>الصف {g}</option>
                  ))}
                </select>

                <select
                  value={newLesson.subjectId}
                  onChange={(e) => setNewLesson({ ...newLesson, subjectId: e.target.value })}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                >
                  <option value="">اختر المادة</option>
                  {lessonSubjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>{sub.name}</option>
                  ))}
                </select>
              </div>

              <input
                type="url"
                required
                placeholder="رابط فيديو YouTube (https://www.youtube.com/watch?v=...)"
                value={newLesson.youtubeUrl || ''}
                onChange={(e) => setNewLesson({ ...newLesson, youtubeUrl: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                dir="ltr"
              />

              <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <FileText className="h-4 w-4 text-primary-500" />
                  <span>{uploadingPdf ? 'جاري رفع الملخص...' : (newLesson.pdfTitle || 'إرفاق ملخص PDF (اختياري)')}</span>
                  <input type="file" accept=".pdf" onChange={handlePdfUpload} className="hidden" />
                </label>
                {newLesson.pdfUrl && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(newLesson.isPremium)}
                  onChange={(e) => setNewLesson({ ...newLesson, isPremium: e.target.checked })}
                  className="rounded border-slate-300 h-4 w-4"
                />
                <span>درس مميز (يتطلب اشتراك فعّال)</span>
              </label>

              <button
                type="submit"
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white py-3 text-xs font-bold shadow"
              >
                <Save className="h-4 w-4" />
                <span>حفظ ونشر الدرس</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add Quiz */}
      {quizModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                إنشاء اختبار تفاعلي جديد ({countryInfo.flag} {countryInfo.shortName})
              </h3>
              <button type="button" onClick={() => setQuizModalOpen(false)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSaveQuiz} className="space-y-4">
              <input
                type="text"
                required
                placeholder="عنوان الاختبار (مثال: اختبار الوحدة الأولى - الجبر)"
                value={newQuiz.title}
                onChange={(e) => setNewQuiz({ ...newQuiz, title: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={newQuiz.stage}
                  onChange={(e) => setNewQuiz({ ...newQuiz, stage: e.target.value as StageType })}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2 text-xs text-slate-900 dark:text-white"
                >
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <select
                  value={newQuiz.gradeNumber}
                  onChange={(e) => setNewQuiz({ ...newQuiz, gradeNumber: Number(e.target.value) })}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2 text-xs text-slate-900 dark:text-white"
                >
                  {[1, 2, 3, 4, 5, 6].map((g) => (
                    <option key={g} value={g}>الصف {g}</option>
                  ))}
                </select>
                <select
                  value={newQuiz.subjectId}
                  onChange={(e) => setNewQuiz({ ...newQuiz, subjectId: e.target.value })}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2 text-xs text-slate-900 dark:text-white"
                >
                  <option value="">المادة</option>
                  {quizSubjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>{sub.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={newQuiz.durationMinutes}
                  onChange={(e) => setNewQuiz({ ...newQuiz, durationMinutes: Number(e.target.value) })}
                  placeholder="المدة (دقائق)"
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-3">
                {newQuiz.questions.map((q, qIdx) => (
                  <div
                    key={q.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-primary-600 dark:text-gold-400">
                        السؤال {qIdx + 1}
                      </span>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="نص السؤال..."
                      value={q.question}
                      onChange={(e) => updateQuizQuestion(qIdx, { question: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-xs text-slate-900 dark:text-white"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name={`correct_${q.id}`}
                            checked={q.correctAnswerIndex === optIdx}
                            onChange={() => updateQuizQuestion(qIdx, { correctAnswerIndex: optIdx })}
                          />
                          <input
                            type="text"
                            required
                            placeholder={`الخيار ${optIdx + 1}`}
                            value={opt}
                            onChange={(e) => {
                              const nextOpts = [...q.options];
                              nextOpts[optIdx] = e.target.value;
                              updateQuizQuestion(qIdx, { options: nextOpts });
                            }}
                            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                      ))}
                    </div>
                    <input
                      type="text"
                      placeholder="شرح الإجابة الصحيحة (يظهر للطالب بعد الحل - اختياري)"
                      value={q.explanation || ''}
                      onChange={(e) => updateQuizQuestion(qIdx, { explanation: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 text-[11px] text-slate-700 dark:text-slate-300"
                    />
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() =>
                    setNewQuiz((prev) => ({
                      ...prev,
                      questions: [
                        ...prev.questions,
                        {
                          id: `q_${Date.now()}`,
                          question: '',
                          options: ['', '', '', ''],
                          correctAnswerIndex: 0,
                          explanation: '',
                        },
                      ],
                    }))
                  }
                  className="w-full rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-primary-500"
                >
                  + إضافة سؤال آخر
                </button>
              </div>

              <button
                type="submit"
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white py-3 text-xs font-bold shadow"
              >
                <Save className="h-4 w-4" />
                <span>نشر الاختبار</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
