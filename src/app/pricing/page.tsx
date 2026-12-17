'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { SUBSCRIPTION_PLANS, SubscriptionPlan, hasActiveSubscription } from '@/lib/subscriptions';
import { SubscriptionPlanId } from '@/types';
import IslamicPattern from '@/components/layout/IslamicPattern';
import {
  Crown,
  CheckCircle2,
  KeyRound,
  Sparkles,
  Send,
  ShieldCheck,
  AlertCircle,
  Loader2,
  CreditCard,
  Copy,
  Lock,
} from 'lucide-react';

type PaymentMethodKey = 'stcpay' | 'bank_sa' | 'vodafone_cash' | 'wepay' | 'instapay';

interface PaymentResponse {
  requestId: string;
  planName: string;
  priceSAR: number;
  priceEGP: number;
  botUrl: string;
  paymentDetails: {
    methodLabel: string;
    accountLabel: string;
    accountValue: string;
    accountHolder: string;
  };
}

export default function PricingPage() {
  const { user, profile, isStudent, isTeacher, isAdmin, loading: authLoading, updateUserProfile } = useAuth();
  const isSubscribed = hasActiveSubscription(profile);

  const [plans, setPlans] = useState<SubscriptionPlan[]>(SUBSCRIPTION_PLANS);
  const [codeInput, setCodeInput] = useState('');

  useEffect(() => {
    fetch('/api/plans', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.plans) && d.plans.length > 0) {
          setPlans(d.plans);
        }
      })
      .catch(() => {});
  }, []);
  const [redeeming, setRedeeming] = useState(false);
  const [redeemedDone, setRedeemedDone] = useState(false);
  const [redeemSuccess, setRedeemSuccess] = useState('');
  const [redeemError, setRedeemError] = useState('');

  // Request subscription modal state
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodKey>('stcpay');
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestError, setRequestError] = useState('');
  const [paymentStep, setPaymentStep] = useState<PaymentResponse | null>(null);
  const [copiedField, setCopiedField] = useState(false);

  if (authLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <Loader2 className="h-10 w-10 text-primary-600 animate-spin" />
      </div>
    );
  }

  // Restrict Subscriptions Page to Students & Super Admin Only
  if (user && !isStudent && !isAdmin) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-xl space-y-4">
          <Lock className="h-12 w-12 text-gold-500 mx-auto" />
          <h1 className="text-lg font-black text-slate-900 dark:text-white">
            صفحة الاشتراكات مخصصة للطلاب فقط
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            أنت مسجل حالياً بحساب {isTeacher ? 'معلم' : 'إدارة'}، ولا تحتاج إلى اشتراك لتصفح المنصة.
          </p>
          <Link
            href={isTeacher ? '/teacher' : '/curriculum'}
            className="inline-flex items-center justify-center rounded-xl bg-primary-600 hover:bg-primary-700 text-white px-5 py-2.5 text-xs font-bold transition-colors"
          >
            العودة إلى لوحتك
          </Link>
        </div>
      </div>
    );
  }

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setRedeemError('');
    setRedeemSuccess('');

    if (!user || !profile) {
      setRedeemError('يرجى تسجيل الدخول أولاً لتفعيل الاشتراك على حسابك.');
      return;
    }

    const clean = codeInput.trim().toUpperCase();
    if (!clean) {
      setRedeemError('يرجى كتابة كود التفعيل.');
      return;
    }

    setRedeeming(true);
    try {
      const res = await fetch('/api/subscriptions/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: clean,
          uid: profile.uid,
          telegramId: profile.telegramId,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data?.ok || !data?.subscription) {
        setRedeemError(data?.error || 'تعذر تفعيل الكود.');
        return;
      }

      await updateUserProfile({ subscription: data.subscription });
      setRedeemedDone(true);
      setRedeemSuccess(`تم تفعيل باقة «${data.subscription.planName}» على حسابك بنجاح!`);
      setCodeInput('');
    } catch {
      setRedeemError('حدث خطأ في الاتصال بالخادم، حاول مرة أخرى.');
    } finally {
      setRedeeming(false);
    }
  };

  const handleRequestPlan = (planId: SubscriptionPlanId) => {
    if (planId === 'free') return;
    setSelectedPlanId(planId);
    setPaymentStep(null);
    setRequestError('');
    setCopiedField(false);
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlanId || !profile) return;

    setRequestError('');
    setRequestLoading(true);
    try {
      const res = await fetch('/api/subscriptions/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: profile.uid,
          userName: profile.displayName,
          phoneNumber: profile.phoneNumber || '',
          planId: selectedPlanId,
          paymentMethod,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setRequestError(data?.error || 'تعذر إنشاء طلب الدفع. حاول مرة أخرى.');
        return;
      }
      setPaymentStep(data as PaymentResponse);
    } catch {
      setRequestError('انتهت مهلة الاتصال بالخادم، يرجى المحاولة مرة أخرى.');
    } finally {
      setRequestLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950/60 pb-20">
      {/* Hero Banner */}
      <div className="relative overflow-hidden bg-gradient-to-br from-[#1A1736] via-[#242045] to-[#2A254D] text-white py-14 sm:py-16 border-b border-[#4F5DE4]/20">
        <IslamicPattern variant="stars" opacity={0.07} />
        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-gold-500/20 text-gold-400 border border-gold-500/30 px-4 py-1 text-xs font-black">
            <Crown className="h-4 w-4" />
            <span>باقات واشتراكات الطلاب — منصة الهَدَّاف</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black font-heading">
            اختر الباقة المناسبة لتفوقك الدراسي
          </h1>
          <p className="text-xs sm:text-sm text-[#d0d5f9] max-w-2xl mx-auto">
            افتح جميع الدروس، المذكرات والملخصات بصيغة PDF، الاختبارات التفاعلية الشاملة، والحصص المباشرة.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 sm:px-6 -mt-8 relative z-20 space-y-10">
        {/* Active Subscription Status or Activation Code Card */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-black text-primary-600 dark:text-gold-400 mb-2">
                <ShieldCheck className="h-4 w-4" />
                <span>حالة اشتراكك الحالي</span>
              </div>
              {isSubscribed && profile?.subscription ? (
                <div className="space-y-2">
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">
                    {profile.subscription.planName} ✅
                  </h2>
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                    اشتراكك فعّال ويمكنك الوصول إلى جميع المزايا المدفوعة.
                  </p>
                  {profile.subscription.expiresAt && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      ساري حتى:{' '}
                      {new Date(profile.subscription.expiresAt).toLocaleDateString('ar-EG', {
                        year: 'numeric',
                        month: 'long',
                        day: 'numeric',
                      })}
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">
                    الباقة المجانية
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {user
                      ? 'اختر الباقة المناسبة بالأسفل، أو أدخل كود التفعيل الذي حصلت عليه بعد التحويل.'
                      : 'سجّل دخولك بحساب طالب أولاً لتفعيل اشتراكك أو الاستفادة من الباقات المدفوعة.'}
                  </p>
                </div>
              )}
            </div>

            {!user && (
              <Link
                href="/auth/login"
                className="mt-4 inline-flex items-center justify-center rounded-xl bg-primary-600 hover:bg-primary-700 text-white px-4 py-2.5 text-xs font-bold transition-colors"
              >
                تسجيل الدخول / إنشاء حساب طالب
              </Link>
            )}
          </div>

          <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl">
            <div className="flex items-center gap-2 text-xs font-black text-slate-900 dark:text-white mb-2">
              <KeyRound className="h-4 w-4 text-gold-500" />
              <span>هل لديك كود تفعيل؟ فعّل باقتك فوراً</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              أدخل كود التفعيل الذي حصلت عليه بعد التحويل (مثال: <span className="font-mono">ALH-TM-XXXX-XXXX</span>) وسيتم فتح اشتراكك مباشرة.
            </p>

            <form onSubmit={handleRedeemCode} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                placeholder="ALH-TM-XXXX-XXXX"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value);
                  if (redeemedDone) setRedeemedDone(false);
                }}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-xs font-mono font-bold text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none uppercase"
                dir="ltr"
              />
              <button
                type="submit"
                disabled={redeeming}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-xs font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer text-white ${
                  redeemedDone
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-gradient-to-r from-primary-600 to-indigo-700 hover:from-primary-700 hover:to-indigo-800'
                }`}
              >
                {redeeming ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري التفعيل...</span>
                  </>
                ) : redeemedDone ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>تم التفعيل ✓</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>تفعيل الكود الآن</span>
                  </>
                )}
              </button>
            </form>

            {redeemSuccess && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{redeemSuccess}</span>
              </div>
            )}

            {redeemError && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs font-bold text-rose-700 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{redeemError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Admin Quick Action */}
        {isAdmin && (
          <div className="rounded-2xl border border-gold-500/40 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-xs font-bold text-amber-800 dark:text-gold-300">
              👑 أنت تتصفح كمشرف عام: يمكنك تعديل الأسعار أو إضافة باقات جديدة ومراجعة الإيصالات من لوحة الإدارة.
            </p>
            <Link
              href="/admin?tab=subscriptions"
              className="rounded-xl bg-gold-500 hover:bg-gold-600 text-slate-950 px-4 py-2 text-xs font-black shadow shrink-0"
            >
              إدارة الباقات والإيصالات
            </Link>
          </div>
        )}

        {/* Plans Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {plans.map((plan) => {
            const activePlanId = isSubscribed && profile?.subscription?.planId ? profile.subscription.planId : 'free';
            const isCurrent = plan.id === activePlanId;

            return (
              <div
                key={plan.id}
                className={`relative rounded-3xl p-6 flex flex-col justify-between transition-all duration-300 ${
                  isCurrent
                    ? 'border-2 border-[#F57005] ring-2 ring-[#F57005]/20 bg-gradient-to-b from-amber-50/80 via-white to-white dark:from-[#242045] dark:via-slate-900 dark:to-slate-900 shadow-2xl scale-[1.02]'
                    : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:shadow-xl'
                }`}
              >
                {isCurrent ? (
                  <span className="absolute -top-3 right-6 rounded-full bg-[#F57005] text-white px-3 py-0.5 text-[10px] font-black shadow">
                    باقتك الحالية ✓
                  </span>
                ) : plan.badge ? (
                  <span className="absolute -top-3 right-6 rounded-full bg-gold-500 text-slate-950 px-3 py-0.5 text-[10px] font-black shadow">
                    {plan.badge}
                  </span>
                ) : null}

                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white font-heading">
                    {plan.name}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {plan.description}
                  </p>

                  <div className="mt-5 pb-5 border-b border-slate-100 dark:border-slate-800">
                    {plan.priceSAR === 0 ? (
                      <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                        مجاناً
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-2xl font-black text-slate-900 dark:text-white">
                            {plan.priceSAR} ر.س
                          </span>
                          <span className="text-xs text-slate-400">/ {plan.priceEGP} ج.م</span>
                        </div>
                        <p className="text-[11px] font-bold text-primary-600 dark:text-gold-400">
                          {plan.periodLabel}
                        </p>
                      </div>
                    )}
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                    {plan.features.map((feat, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4">
                  {plan.id === 'free' ? (
                    <Link
                      href="/curriculum"
                      className="w-full inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-750 transition-colors"
                    >
                      تصفح الدروس المجانية
                    </Link>
                  ) : isCurrent ? (
                    <div className="w-full rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 py-2.5 text-center text-xs font-black">
                      باقتك الحالية ✓
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRequestPlan(plan.id)}
                      className={`w-full rounded-xl py-2.5 text-xs font-black shadow-md transition-all cursor-pointer ${
                        plan.highlighted
                          ? 'bg-gold-500 hover:bg-gold-600 text-slate-950'
                          : 'bg-primary-600 hover:bg-primary-700 text-white'
                      }`}
                    >
                      اشترك في {plan.name}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Modal: 2-Step Protected Payment Flow */}
      {selectedPlanId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-primary-500" />
                <span>{paymentStep ? 'بيانات التحويل والدفع الآمن' : 'الخطوة 1: اختر وسيلة الدفع'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPlanId(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                ✕
              </button>
            </div>

            {!user ? (
              <div className="space-y-3 text-center py-2">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  يرجى تسجيل الدخول بحسابك أولاً حتى نتمكن من ربط الاشتراك برقم هاتفك.
                </p>
                <Link
                  href="/auth/login"
                  className="inline-flex items-center justify-center rounded-xl bg-primary-600 text-white px-5 py-2.5 text-xs font-bold"
                >
                  الانتقال لتسجيل الدخول
                </Link>
              </div>
            ) : paymentStep ? (
              <div className="space-y-4 py-1">
                <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3.5 text-xs space-y-1">
                  <p className="font-black text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>تم تسجيل طلبك رقم: {paymentStep.requestId}</span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-300">
                    الباقة: <strong>{paymentStep.planName}</strong> — المبلغ:{' '}
                    <strong>{paymentStep.priceSAR} ر.س</strong> ({paymentStep.priceEGP} ج.م)
                  </p>
                </div>

                {/* Receiving Number / Account Box */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5">
                  <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    {paymentStep.paymentDetails.methodLabel} — {paymentStep.paymentDetails.accountLabel}:
                  </p>

                  {paymentStep.paymentDetails.accountValue ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2.5">
                      <span className="font-mono text-sm font-black text-primary-600 dark:text-gold-400" dir="ltr">
                        {paymentStep.paymentDetails.accountValue}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(paymentStep.paymentDetails.accountValue);
                          setCopiedField(true);
                          setTimeout(() => setCopiedField(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary-50 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-primary-600 dark:text-gold-400"
                      >
                        <Copy className="h-3 w-3" />
                        <span>{copiedField ? 'تم النسخ' : 'نسخ'}</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-amber-600 dark:text-gold-400">
                      اضغط على زر البوت بالأسفل للحصول على رقم التحويل المباشر وتأكيد الدفع فوراً.
                    </p>
                  )}

                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    اسم المستلم: <strong className="text-slate-800 dark:text-white">{paymentStep.paymentDetails.accountHolder}</strong>
                  </p>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed text-center">
                  بعد التحويل، أرسل صورة الإيصال ورقم الطلب إلى البوت الرسمي لاستلام كود التفعيل وتفعيله مباشرة:
                </p>

                <a
                  href={paymentStep.botUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#24A1DE] hover:bg-[#1E88BE] text-white py-3 text-xs font-bold shadow-md"
                >
                  <Send className="h-4 w-4" />
                  <span>إرسال الإيصال عبر @AlhadaafEduBot</span>
                </a>
              </div>
            ) : (
              <form onSubmit={handleSubmitRequest} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    اختر وسيلة الدفع المناسبة:
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodKey)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <option value="stcpay">STC Pay (السعودية)</option>
                    <option value="bank_sa">تحويل بنكي — آيبان (السعودية)</option>
                    <option value="vodafone_cash">فودافون كاش (مصر)</option>
                    <option value="wepay">WE Pay — وي باي (مصر)</option>
                    <option value="instapay">إنستاباي InstaPay (مصر)</option>
                  </select>
                </div>

                {requestError && (
                  <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-2.5 text-xs font-bold text-rose-600 dark:text-rose-400">
                    {requestError}
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  عند المتابعة سيظهر لك رقم الحساب/المحفظة المعتمد للتحويل مع رقم طلب محمي لربطه باشتراكك.
                </p>

                <button
                  type="submit"
                  disabled={requestLoading}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white py-3 text-xs font-bold shadow-md disabled:opacity-50"
                >
                  {requestLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>جاري تجهيز بيانات الدفع...</span>
                    </>
                  ) : (
                    <span>المتابعة وعرض بيانات التحويل</span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
