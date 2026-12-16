'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';

function TelegramCallbackContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { loginWithTelegram } = useAuth();

  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const token = searchParams.get('token');
    if (!token) {
      setStatus('error');
      setErrorMsg('رابط الدخول غير مكتمل. يرجى العودة والمحاولة مجدداً.');
      return;
    }

    let cancelled = false;

    const verifyAndLogin = async () => {
      try {
        const res = await fetch('/api/auth/telegram/verify-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const data = await res.json();

        if (!res.ok || !data?.verified || !data?.user) {
          if (!cancelled) {
            setStatus('error');
            setErrorMsg(data?.error || 'انتهت صلاحية رابط الدخول أو أنه غير صالح.');
          }
          return;
        }

        await loginWithTelegram(data.user, true);

        if (!cancelled) {
          setStatus('success');
          setTimeout(() => {
            router.push('/curriculum');
          }, 800);
        }
      } catch (err: any) {
        if (!cancelled) {
          setStatus('error');
          setErrorMsg(err?.message || 'حدث خطأ أثناء تسجيل الدخول بحساب تيليجرام.');
        }
      }
    };

    verifyAndLogin();

    return () => {
      cancelled = true;
    };
  }, [searchParams, loginWithTelegram, router]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-2xl text-center space-y-4">
        {status === 'verifying' && (
          <>
            <Loader2 className="h-12 w-12 text-[#24A1DE] animate-spin mx-auto" />
            <h1 className="text-lg font-black text-slate-900 dark:text-white">
              جاري تأكيد الدخول عبر Telegram...
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              يتم الآن جلب اسمك الحقيقي ومزامنة حسابك في منصة الهَدَّاف.
            </p>
          </>
        )}

        {status === 'success' && (
          <>
            <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
            <h1 className="text-lg font-black text-slate-900 dark:text-white">
              تم تسجيل الدخول بنجاح!
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              جاري تحويلك إلى المنصة الآن...
            </p>
          </>
        )}

        {status === 'error' && (
          <>
            <AlertCircle className="h-12 w-12 text-rose-500 mx-auto" />
            <h1 className="text-lg font-black text-slate-900 dark:text-white">
              تعذر إتمام الدخول
            </h1>
            <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
            <div className="pt-2">
              <Link
                href="/auth/login"
                className="inline-flex items-center justify-center rounded-xl bg-[#24A1DE] hover:bg-[#1E88BE] text-white px-5 py-2.5 text-xs font-bold transition-colors"
              >
                العودة لصفحة تسجيل الدخول
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function TelegramCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex items-center justify-center">
          <Loader2 className="h-10 w-10 text-[#24A1DE] animate-spin" />
        </div>
      }
    >
      <TelegramCallbackContent />
    </Suspense>
  );
}
