'use client';

import React, { Suspense, useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useLessons } from '@/context/LessonsContext';
import IslamicPattern from '@/components/layout/IslamicPattern';
import { ARAB_COUNTRIES, getStagesForCountry, getSubjectsForCountry } from '@/lib/curriculumData';
import { auth } from '@/lib/firebase';
import { CountryCode, StageType, TeacherPayoutMethod, TelegramUser } from '@/types';
import {
  User,
  Mail,
  Lock,
  UserPlus,
  AlertCircle,
  Globe2,
  GraduationCap,
  BookOpenCheck,
  CheckCircle2,
  LogIn,
  Loader2,
} from 'lucide-react';

const BOT_USERNAME = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || 'AlhadaafEduBot').replace(/^@/, '');

function createSessionId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${time}${rand}`;
}

function RegisterPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { registerWithTelegramPhone, user, isTeacher, isAdmin, loading: authLoading } = useAuth();
  const { setSelectedCountry } = useLessons();

  const [accountType, setAccountType] = useState<'student' | 'teacher'>('student');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [country, setCountry] = useState<CountryCode>('sa');
  const [stage, setStage] = useState<StageType>('middle');
  const [gradeNumber, setGradeNumber] = useState<number>(1);
  const [teacherStages, setTeacherStages] = useState<StageType[]>(['middle']);
  const [teacherGrades, setTeacherGrades] = useState<number[]>([1]);
  const [teacherSubjects, setTeacherSubjects] = useState<string[]>([]);
  const [customSubjectInput, setCustomSubjectInput] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<TeacherPayoutMethod>('stcpay');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [payoutHolderName, setPayoutHolderName] = useState('');
  const [agreedToCharter, setAgreedToCharter] = useState(false);

  // Telegram Bot Phone Verification State
  const [verifiedTgUser, setVerifiedTgUser] = useState<TelegramUser | null>(null);
  const [waitingBot, setWaitingBot] = useState(false);
  const [botUrl, setBotUrl] = useState('');
  const [sessionId, setSessionId] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Close registration screen immediately if already signed in
  useEffect(() => {
    if (!authLoading && user) {
      router.replace(isAdmin ? '/admin' : isTeacher ? '/teacher' : '/curriculum');
    }
  }, [authLoading, user, isAdmin, isTeacher, router]);

  // Handle direct return from Telegram Bot via ?tg_token=...
  useEffect(() => {
    const tgToken = searchParams.get('tg_token');
    if (!tgToken) return;

    let cancelled = false;
    const verifyToken = async () => {
      try {
        const res = await fetch('/api/auth/telegram/verify-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: tgToken }),
        });
        const data = await res.json();
        if (!cancelled && res.ok && data?.verified && data?.user) {
          const tgUser = data.user as TelegramUser;
          setVerifiedTgUser(tgUser);
          setWaitingBot(false);
          const tgName = `${tgUser.first_name || ''} ${tgUser.last_name || ''}`.trim();
          if (tgName && !name.trim()) {
            setName(tgName);
          }
        }
      } catch {}
    };

    verifyToken();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  // Poll Firestore session while waiting for user to share phone in @AlhadaafEduBot
  useEffect(() => {
    if (!waitingBot || !sessionId || verifiedTgUser) return;

    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/auth/telegram/session?id=${encodeURIComponent(sessionId)}`);
        const data = await res.json();
        if (active && data?.status === 'verified' && data?.user) {
          const tgUser = data.user as TelegramUser;
          setVerifiedTgUser(tgUser);
          setWaitingBot(false);
          const tgName = `${tgUser.first_name || ''} ${tgUser.last_name || ''}`.trim();
          if (tgName) {
            setName((prev) => prev.trim() || tgName);
          }
        }
      } catch {}
    };

    const intervalId = setInterval(poll, 2000);
    const timeoutId = setTimeout(() => {
      if (active) setWaitingBot(false);
    }, 240000);

    return () => {
      active = false;
      clearInterval(intervalId);
      clearTimeout(timeoutId);
    };
  }, [waitingBot, sessionId, verifiedTgUser]);

  const stages = getStagesForCountry(country);

  const handleCountryChange = (code: CountryCode) => {
    setCountry(code);
    const newStages = getStagesForCountry(code);
    setStage(newStages[0]?.id || 'secondary');
    setGradeNumber(1);
  };

  const handleStartTelegramVerification = () => {
    setError('');
    const newSessionId = createSessionId();
    const url = `https://t.me/${BOT_USERNAME}?start=verify_${newSessionId}`;

    setSessionId(newSessionId);
    setBotUrl(url);
    setWaitingBot(true);

    // Open synchronously so browsers never block it
    window.open(url, '_blank', 'noopener,noreferrer');

    fetch('/api/auth/telegram/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: newSessionId }),
    }).catch(() => {});
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!verifiedTgUser || !verifiedTgUser.phone_number) {
      setError('يرجى التحقق من رقم هاتفك أولاً عبر بوت تيليجرام (@AlhadaafEduBot).');
      return;
    }

    if (password.length < 6) {
      setError('كلمة المرور يجب أن تكون 6 خانات على الأقل.');
      return;
    }

    if (password !== confirmPassword) {
      setError('كلمتا المرور غير متطابقتين، يرجى التأكد منهما.');
      return;
    }

    if (accountType === 'teacher') {
      if (teacherStages.length === 0) {
        setError('يرجى اختيار مرحلة دراسية واحدة على الأقل.');
        return;
      }
      if (teacherGrades.length === 0) {
        setError('يرجى اختيار صف دراسي واحد على الأقل.');
        return;
      }
      if (teacherSubjects.length === 0) {
        setError('يرجى اختيار أو إضافة مادة دراسية واحدة على الأقل.');
        return;
      }
      if (!payoutAccount.trim()) {
        setError('يرجى إدخال رقم حساب استلام المستحقات المالية (STC Pay / فودافون كاش / آيبان).');
        return;
      }
    }

    if (!agreedToCharter) {
      setError('يرجى قراءة وثيقة الالتزام والموافقة على بنودها للمتابعة.');
      return;
    }

    setLoading(true);
    try {
      await registerWithTelegramPhone({
        name: name.trim(),
        email: email.trim() || undefined,
        password,
        phoneNumber: verifiedTgUser.phone_number,
        telegramUser: verifiedTgUser,
        accountType,
        country,
        stage: accountType === 'teacher' ? (teacherStages[0] || stage) : stage,
        gradeNumber: accountType === 'teacher' ? (teacherGrades[0] || gradeNumber) : gradeNumber,
      });

      if (accountType === 'teacher') {
        const currentUser = auth?.currentUser;
        if (!currentUser) throw new Error('تم إنشاء الحساب لكن تعذر التحقق منه لحفظ ملف المعلم. سجّل الدخول ثم أعد المحاولة.');
        const response = await fetch('/api/teachers', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${await currentUser.getIdToken()}`,
          },
          body: JSON.stringify({
            uid: currentUser.uid,
            accountType: 'teacher',
            displayName: name.trim(),
            photoURL: verifiedTgUser.photo_url || '',
            country,
            stages: teacherStages,
            grades: teacherGrades,
            subjects: teacherSubjects,
            telegramId: verifiedTgUser.id,
            payoutMethod,
            payoutAccount: payoutAccount.trim(),
            payoutHolderName: payoutHolderName.trim() || name.trim(),
            agreedToCharter: true,
            agreedToCharterAt: new Date().toISOString(),
          }),
        });
        const teacherResult = await response.json();
        if (!response.ok || !teacherResult?.ok) {
          throw new Error(teacherResult?.error || 'تعذر حفظ ملف المعلم بعد إنشاء الحساب.');
        }
      }

      setSelectedCountry(country);
      router.replace(accountType === 'teacher' ? '/teacher?tab=profile' : '/curriculum');
    } catch (err: any) {
      console.error('Registration error:', err);
      if (err.code === 'auth/email-already-in-use') {
        setError('هذا الرقم أو البريد مسجل بالفعل! يمكنك تسجيل الدخول مباشرة برقم هاتفك وكلمة المرور.');
      } else if (err.code === 'auth/weak-password') {
        setError('كلمة المرور ضعيفة، يرجى إدخال 6 خانات على الأقل.');
      } else {
        setError(err.message || 'حدث خطأ أثناء إنشاء الحساب.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen py-10 flex items-center justify-center bg-slate-50/70 dark:bg-slate-950/70 relative">
      <IslamicPattern variant="stars" opacity={0.05} />

      <div className="relative w-full max-w-lg px-4 sm:px-6">
        <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-7 sm:p-9 shadow-2xl backdrop-blur-xl">
          {/* Header */}
          <div className="text-center mb-6">
            <Link href="/" className="inline-block group mb-2.5">
              <div className="relative mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border-2 border-gold-500/40 bg-slate-950 p-1 shadow-glow transition-transform duration-300 group-hover:scale-105">
                <Image
                  src="/logo.png"
                  alt="شعار منصة الهَدَّاف"
                  width={56}
                  height={56}
                  className="object-contain"
                  priority
                />
              </div>
            </Link>
            <h1 className="text-xl font-black text-slate-900 dark:text-white font-heading">
              إنشاء حساب جديد في «الهَدَّاف»
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              تحقق من رقمك عبر بوت تيليجرام وأنشئ كلمة مرور للدخول لاحقاً في أي وقت
            </p>
          </div>

          {/* Mode Switcher: Login vs Register */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-1.5 mb-6">
            <Link
              href="/auth/login"
              className="flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-gold-400 transition-colors"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>تسجيل الدخول</span>
            </Link>
            <div className="flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 py-2.5 text-xs font-black text-primary-600 dark:text-gold-400 shadow-sm">
              <UserPlus className="h-3.5 w-3.5" />
              <span>إنشاء حساب جديد</span>
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="mb-5 flex items-center gap-2 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3.5 text-xs text-rose-700 dark:text-rose-300 animate-scale-in">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleRegister} className="space-y-4">
            {/* 1. Account Type: Student or Teacher */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                نوع الحساب:
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setAccountType('student')}
                  className={`flex items-center justify-center gap-2 rounded-2xl border-2 py-3 px-3 text-xs font-bold transition-all cursor-pointer ${
                    accountType === 'student'
                      ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 hover:border-primary-300'
                  }`}
                >
                  <GraduationCap className="h-4 w-4" />
                  <span>حساب طالب</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAccountType('teacher')}
                  className={`flex items-center justify-center gap-2 rounded-2xl border-2 py-3 px-3 text-xs font-bold transition-all cursor-pointer ${
                    accountType === 'teacher'
                      ? 'border-gold-500 bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-gold-400 shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-400 hover:border-gold-400'
                  }`}
                >
                  <BookOpenCheck className="h-4 w-4" />
                  <span>حساب معلم</span>
                </button>
              </div>
            </div>

            {/* 2. Telegram Bot Phone Verification */}
            <div className="rounded-2xl border border-[#24A1DE]/30 bg-[#24A1DE]/5 dark:bg-[#24A1DE]/10 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800 dark:text-white">
                  التحقق برقم الهاتف عبر بوت تيليجرام:
                </span>
                {verifiedTgUser && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 px-2.5 py-0.5 text-[10px] font-black">
                    <CheckCircle2 className="h-3 w-3" />
                    تم التحقق
                  </span>
                )}
              </div>

              {verifiedTgUser ? (
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 p-3 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {verifiedTgUser.photo_url ? (
                      <img
                        src={verifiedTgUser.photo_url}
                        alt={verifiedTgUser.first_name}
                        className="h-10 w-10 rounded-full object-cover border border-emerald-300 shrink-0"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 font-black shrink-0">
                        {(verifiedTgUser.first_name || 'م').charAt(0)}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {verifiedTgUser.first_name} {verifiedTgUser.last_name || ''}
                      </p>
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono truncate" dir="ltr">
                        {verifiedTgUser.phone_number}
                        {verifiedTgUser.username ? ` • @${verifiedTgUser.username}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartTelegramVerification}
                    className="text-[11px] font-bold text-[#24A1DE] hover:underline shrink-0"
                  >
                    تغيير
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleStartTelegramVerification}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#24A1DE] hover:bg-[#1E88BE] text-white py-2.5 px-4 text-xs font-bold shadow-md shadow-[#24A1DE]/20 transition-all cursor-pointer"
                  >
                    <svg className="h-4 w-4 fill-current shrink-0" viewBox="0 0 24 24">
                      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
                    </svg>
                    <span>التحقق بواسطة بوت تيليجرام (@{BOT_USERNAME})</span>
                  </button>

                  {waitingBot && botUrl && (
                    <div className="rounded-xl bg-white dark:bg-slate-900 border border-[#24A1DE]/30 p-3 text-center space-y-1.5 animate-fade-in">
                      <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        داخل البوت اضغط «بدء (Start)» ثم «📱 مشاركة رقم هاتفي للتحقق»
                      </p>
                      <a
                        href={botUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block text-[11px] font-bold text-[#24A1DE] underline"
                      >
                        إعادة فتح @{BOT_USERNAME} في تيليجرام
                      </a>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 3. Full Name */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                الاسم الكامل:
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  placeholder="محمد أحمد علي"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 py-2.5 pr-10 pl-3 text-xs text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
                />
                <User className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
              </div>
            </div>

            {/* 4. Country Selector (Dropdown) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5 flex items-center gap-1.5">
                <Globe2 className="h-3.5 w-3.5 text-primary-500" />
                <span>الدولة والمنهج:</span>
              </label>
              <select
                value={country}
                onChange={(e) => handleCountryChange(e.target.value as CountryCode)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 py-2.5 px-3 text-xs font-bold text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
              >
                {ARAB_COUNTRIES.filter(c => c.code !== 'general').map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 5. Stage & Grade (Student single-select vs Teacher multi-select) */}
            {accountType === 'student' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    المرحلة الدراسية:
                  </label>
                  <select
                    value={stage}
                    onChange={(e) => { setStage(e.target.value as StageType); setGradeNumber(1); }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 py-2.5 px-3 text-xs text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
                  >
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    الصف الدراسي:
                  </label>
                  <select
                    value={gradeNumber}
                    onChange={(e) => setGradeNumber(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 py-2.5 px-3 text-xs text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
                  >
                    {Array.from({ length: stages.find(s => s.id === stage)?.gradesCount || 3 }, (_, i) => i + 1).map((g) => (
                      <option key={g} value={g}>الصف {g === 1 ? 'الأول' : g === 2 ? 'الثاني' : g === 3 ? 'الثالث' : g === 4 ? 'الرابع' : g === 5 ? 'الخامس' : 'السادس'}</option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-3 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    المراحل الدراسية التي تدرسها (اختر مرحلة أو أكثر):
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
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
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
                    الصفوف الدراسية التي تدرسها (اختر صفاً أو أكثر):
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
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          الصف {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    المواد الدراسية التي تدرسها:
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {Array.from(
                      new Set(
                        (teacherStages.length > 0 ? teacherStages : stages.map((s) => s.id)).flatMap((st) =>
                          getSubjectsForCountry(country, st, 1).map((sub) => sub.name)
                        )
                      )
                    ).map((subName) => {
                      const active = teacherSubjects.includes(subName);
                      return (
                        <button
                          key={subName}
                          type="button"
                          onClick={() =>
                            setTeacherSubjects((prev) =>
                              prev.includes(subName) ? prev.filter((x) => x !== subName) : [...prev, subName]
                            )
                          }
                          className={`rounded-xl px-2.5 py-1 text-[11px] font-bold border transition-all ${
                            active
                              ? 'bg-primary-600 text-white border-primary-600 shadow-sm'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {subName}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customSubjectInput}
                      onChange={(e) => setCustomSubjectInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const val = customSubjectInput.trim();
                          if (val && !teacherSubjects.includes(val)) {
                            setTeacherSubjects((prev) => [...prev, val]);
                          }
                          setCustomSubjectInput('');
                        }
                      }}
                      placeholder="أضف مادة أخرى (مثال: قدرات / تحصيل)..."
                      className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = customSubjectInput.trim();
                        if (val && !teacherSubjects.includes(val)) {
                          setTeacherSubjects((prev) => [...prev, val]);
                        }
                        setCustomSubjectInput('');
                      }}
                      className="rounded-xl bg-slate-900 dark:bg-slate-700 text-white px-3 py-2 text-xs font-bold hover:opacity-90"
                    >
                      إضافة
                    </button>
                  </div>

                  {teacherSubjects.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {teacherSubjects.map((sub) => (
                        <span
                          key={sub}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 px-2 py-0.5 text-[11px] font-bold"
                        >
                          {sub}
                          <button
                            type="button"
                            onClick={() => setTeacherSubjects((prev) => prev.filter((x) => x !== sub))}
                            className="hover:text-rose-500 font-black"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Teacher Payout Method */}
                <div className="pt-3 border-t border-emerald-200/60 dark:border-emerald-800/40 space-y-2.5">
                  <label className="block text-xs font-black text-emerald-800 dark:text-emerald-300">
                    💳 بيانات استلام مستحقاتك المالية (لتحويل أجر الحصص / الدفع الشهري):
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      value={payoutMethod}
                      onChange={(e) => setPayoutMethod(e.target.value as TeacherPayoutMethod)}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      <option value="stcpay">STC Pay (السعودية)</option>
                      <option value="bank_sa">تحويل بنكي — آيبان IBAN (السعودية)</option>
                      <option value="vodafone_cash">فودافون كاش (مصر)</option>
                      <option value="wepay">WE Pay — وي باي (مصر)</option>
                      <option value="instapay">إنستاباي InstaPay (مصر)</option>
                    </select>
                    <input
                      type="text"
                      value={payoutHolderName}
                      onChange={(e) => setPayoutHolderName(e.target.value)}
                      placeholder="اسم صاحب الحساب / المحفظة"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <input
                    type="text"
                    value={payoutAccount}
                    onChange={(e) => setPayoutAccount(e.target.value)}
                    placeholder="رقم الجوال / المحفظة / رقم الآيبان IBAN أو حساب إنستاباي"
                    dir="ltr"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 py-2 px-3 text-xs text-slate-900 dark:text-white"
                  />
                  <p className="text-[10px] text-slate-500">
                    يمكنك تعديل وسيلة استلام المستحقات في أي وقت من لوحة المعلم ← ملفي الشخصي.
                  </p>
                </div>
              </div>
            )}

            {/* 6. Email (Optional) */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                البريد الإلكتروني (اختياري):
              </label>
              <div className="relative">
                <input
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 py-2.5 pr-10 pl-3 text-xs text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
                  dir="ltr"
                />
                <Mail className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
              </div>
            </div>

            {/* 7. Password & Confirm Password (Required) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  كلمة المرور:
                </label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="•••••••• (6 خانات+)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 py-2.5 pr-10 pl-3 text-xs text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
                  />
                  <Lock className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  تأكيد كلمة المرور:
                </label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="أعد كتابة كلمة المرور"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`w-full rounded-xl border bg-slate-50 dark:bg-slate-800/80 py-2.5 pr-10 pl-3 text-xs text-slate-900 dark:text-white focus:outline-none ${
                      confirmPassword && confirmPassword !== password
                        ? 'border-rose-500 focus:border-rose-500'
                        : 'border-slate-300 dark:border-slate-700 focus:border-primary-500'
                    }`}
                  />
                  <Lock className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
                </div>
              </div>
            </div>

            {/* 8. Platform Charter & Commitment Agreement (Student/Parent & Teacher) */}
            <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-amber-800 dark:text-gold-400">
                  📜 {accountType === 'teacher' ? 'وثيقة التزام المعلم (ميثاق المهنة)' : 'وثيقة التزام الطالب وولي الأمر'}
                </span>
                <span className="text-[10px] font-bold text-slate-500">إلزامية قبل التسجيل</span>
              </div>
              <div className="max-h-28 overflow-y-auto rounded-xl bg-white dark:bg-slate-900/90 border border-amber-100 dark:border-slate-800 p-2.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
                {accountType === 'teacher' ? (
                  <>
                    <p>1. أتعهد بتقديم شرح علمي أمين وبجودة عالية والالتزام التام بمواعيد الحصص المعتمدة مع الطلاب.</p>
                    <p>2. أتعهد بعدم طلب أو استلام أي مبالغ مالية من الطلاب أو أولياء الأمور خارج القنوات الرسمية لمنصة الهَدَّاف.</p>
                    <p>3. ألتزم باحترام خصوصية الطلاب وبياناتهم وعدم استخدامها خارج إطار الحصص التعليمية.</p>
                    <p>4. تُحتسب مستحقاتي المالية تلقائياً عن كل حصة مدفوعة وتُحوّل عبر وسيلة الاستلام المسجلة في ملفي (بالحصة أو تسوية شهرية).</p>
                  </>
                ) : (
                  <>
                    <p>1. أتعهد (كطالب أو ولي أمر) بالالتزام بآداب الحصة التعليمية واحترام المعلم والانضباط في المواعيد المحجوزة.</p>
                    <p>2. أتعهد بسداد رسوم الباقات أو الحصص الخاصة عبر القنوات الرسمية للمنصة فقط لضمان الحقوق.</p>
                    <p>3. ألتزم بعدم تسجيل أو نشر أو مشاركة المحتوى التعليمي المدفوع أو الحصص الخاصة خارج المنصة.</p>
                    <p>4. في حال الاعتذار عن حصة، يتم التنسيق المسبق مع المعلم وإدارة المنصة وفق سياسة الحجز.</p>
                  </>
                )}
              </div>
              <label className="flex items-start gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={agreedToCharter}
                  onChange={(e) => setAgreedToCharter(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                />
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  أقرّ بقراءة {accountType === 'teacher' ? 'وثيقة التزام المعلم' : 'وثيقة التزام الطالب وولي الأمر'} والموافقة الكاملة على جميع بنودها.
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading || !agreedToCharter}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-indigo-700 hover:from-primary-700 hover:to-indigo-800 text-white py-3 text-xs font-bold shadow-md transition-all disabled:opacity-50"
            >
              {loading ? (
                <span>جاري إنشاء الحساب...</span>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  <span>إنشاء الحساب الآن</span>
                </>
              )}
            </button>
          </form>

          {/* Footer Link */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
            <span>لديك حساب بالفعل؟ </span>
            <Link href="/auth/login" className="text-primary-600 dark:text-gold-400 font-bold hover:underline">
              سجّل الدخول الآن
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="h-10 w-10 text-primary-600 animate-spin" />
        </div>
      }
    >
      <RegisterPageContent />
    </Suspense>
  );
}
