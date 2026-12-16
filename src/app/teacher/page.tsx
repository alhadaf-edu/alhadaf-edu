'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useLessons } from '@/context/LessonsContext';
import { ARAB_COUNTRIES, getStagesForCountry, getSubjectsForCountry } from '@/lib/curriculumData';
import { extractYouTubeId } from '@/lib/youtube';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { CountryCode, Lesson, Question, Quiz, StageType } from '@/types';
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
} from 'lucide-react';

export default function TeacherDashboardPage() {
  const { user, profile, isTeacher, isAdmin, loading: authLoading } = useAuth();
  const { lessons, quizzes, addLesson, deleteLesson, addQuiz, deleteQuiz } = useLessons();

  const [activeTab, setActiveTab] = useState<'lessons' | 'quizzes'>('lessons');
  const [notice, setNotice] = useState('');

  // Teacher's locked country
  const teacherCountry: CountryCode = (profile?.country || 'sa') as CountryCode;
  const countryInfo = ARAB_COUNTRIES.find((c) => c.code === teacherCountry) || ARAB_COUNTRIES[0];
  const stages = getStagesForCountry(teacherCountry);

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

  const showNotice = (msg: string) => {
    setNotice(msg);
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
          <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-4 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Tabs */}
        <div className="flex rounded-2xl bg-white dark:bg-slate-900 p-1.5 border border-slate-200 dark:border-slate-800 gap-2 max-w-md">
          <button
            type="button"
            onClick={() => setActiveTab('lessons')}
            className={`flex-1 flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all ${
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
            className={`flex-1 flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition-all ${
              activeTab === 'quizzes'
                ? 'bg-primary-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <HelpCircle className="h-4 w-4" />
            <span>اختباراتي ({myQuizzes.length})</span>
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
