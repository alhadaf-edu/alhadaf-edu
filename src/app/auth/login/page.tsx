'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import IslamicPattern from '@/components/layout/IslamicPattern';
import { Phone, Lock, LogIn, AlertCircle, UserPlus } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { loginWithIdentifier, user, isTeacher, isAdmin, loading: authLoading } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Close login screen immediately if already signed in
  useEffect(() => {
    if (!authLoading && user) {
      router.replace(isAdmin ? '/admin' : isTeacher ? '/teacher' : '/curriculum');
    }
  }, [authLoading, user, isAdmin, isTeacher, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await loginWithIdentifier(identifier.trim(), password, rememberMe);
    } catch (err: any) {
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password') {
        setError('رقم الهاتف / البريد الإلكتروني أو كلمة المرور غير صحيحة.');
      } else if (err.code === 'auth/too-many-requests') {
        setError('تم تعليق الحساب مؤقتاً بسبب محاولات متكررة. حاول لاحقاً.');
      } else {
        setError(err.message || 'حدث خطأ أثناء تسجيل الدخول.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen py-14 flex items-center justify-center bg-slate-50/70 dark:bg-slate-950/70 relative">
      <IslamicPattern variant="stars" opacity={0.05} />

      <div className="relative w-full max-w-md px-4 sm:px-6">
        <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-8 shadow-2xl backdrop-blur-xl">
          {/* Logo & Header */}
          <div className="text-center mb-6">
            <Link href="/" className="inline-block group mb-3">
              <div className="relative mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-3xl border-2 border-gold-500/40 bg-slate-950 p-1.5 shadow-glow transition-transform duration-300 group-hover:scale-105">
                <Image
                  src="/logo.png"
                  alt="شعار منصة الهَدَّاف"
                  width={72}
                  height={72}
                  className="object-contain"
                  priority
                />
              </div>
            </Link>
            <h1 className="text-2xl font-black text-slate-900 dark:text-white font-heading">
              منصة «الهَدَّاف» التعليمية
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              سجّل دخولك برقم تيليجرام المسجّل به أو بريدك الإلكتروني
            </p>
          </div>

          {/* Mode Switcher: Login vs Register */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-1.5 mb-6">
            <div className="flex items-center justify-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 py-2.5 text-xs font-black text-primary-600 dark:text-gold-400 shadow-sm">
              <LogIn className="h-3.5 w-3.5" />
              <span>تسجيل الدخول</span>
            </div>
            <Link
              href="/auth/register"
              className="flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-primary-600 dark:hover:text-gold-400 transition-colors"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>إنشاء حساب جديد</span>
            </Link>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="mb-5 flex items-center gap-2 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3.5 text-xs text-rose-700 dark:text-rose-300 animate-scale-in">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                رقم هاتف تيليجرام أو البريد الإلكتروني:
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  placeholder="+966566010888 أو name@example.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 py-2.5 pr-10 pl-3 text-xs text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
                  dir="ltr"
                />
                <Phone className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                كلمة المرور:
              </label>
              <div className="relative">
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 py-2.5 pr-10 pl-3 text-xs text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none"
                />
                <Lock className="absolute right-3 top-3 h-4 w-4 text-slate-400" />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-primary-600 focus:ring-primary-500 h-4 w-4"
                />
                <span>تذكرني على هذا الجهاز</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-indigo-700 hover:from-primary-700 hover:to-indigo-800 text-white py-3 text-xs font-bold shadow-md transition-all disabled:opacity-50"
            >
              {loading ? (
                <span>جاري تسجيل الدخول...</span>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  <span>تسجيل الدخول</span>
                </>
              )}
            </button>
          </form>

          {/* Footer */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
            <span>تستخدم المنصة لأول مرة؟ </span>
            <Link href="/auth/register" className="text-primary-600 dark:text-gold-400 font-bold hover:underline">
              أنشئ حساباً جديداً الآن
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
