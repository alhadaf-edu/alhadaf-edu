'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { SUBSCRIPTION_PLANS, hasActiveSubscription } from '@/lib/subscriptions';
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
} from 'lucide-react';

export default function PricingPage() {
  const { user, profile, updateUserProfile } = useAuth();
  const isSubscribed = hasActiveSubscription(profile);

  const [codeInput, setCodeInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [redeemSuccess, setRedeemSuccess] = useState('');
  const [redeemError, setRedeemError] = useState('');

  // Request subscription modal state
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('STC Pay / تحويل بنكي (السعودية)');
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestSentUrl, setRequestSentUrl] = useState('');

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
      setRedeemSuccess(`تم تفعيل باقة «${data.subscription.planName}» على حسابك بنجاح!`);
      setCodeInput('');
    } catch {
      setRedeemError('حدث خطأ في الاتصال بالخادم، حاول مرة أخرى.');
    } finally {
      setRedeeming(false);
    }
  };

  const handleRequestPlan = async (planId: SubscriptionPlanId) => {
    if (planId === 'free') return;
    setSelectedPlanId(planId);
    setRequestSentUrl('');
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlanId || !profile) return;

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
      });
      const data = await res.json();
      if (data?.botUrl) {
        setRequestSentUrl(data.botUrl);
      }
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
            <span>باقات واشتراكات منصة الهَدَّاف</span>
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
          {/* Active Subscription Banner */}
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
                      ? 'يمكنك الترقية في أي وقت باستخدام كود التفعيل أو طلب باقة عبر بوت تيليجرام.'
                      : 'سجّل دخولك أولاً لتفعيل اشتراكك أو الاستفادة من الباقات المدفوعة.'}
                  </p>
                </div>
              )}
            </div>

            {!user && (
              <Link
                href="/auth/login"
                className="mt-4 inline-flex items-center justify-center rounded-xl bg-primary-600 hover:bg-primary-700 text-white px-4 py-2.5 text-xs font-bold transition-colors"
              >
                تسجيل الدخول / إنشاء حساب
              </Link>
            )}
          </div>

          {/* Activation Code Redemption Box */}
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
                onChange={(e) => setCodeInput(e.target.value)}
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-xs font-mono font-bold text-slate-900 dark:text-white focus:border-primary-500 focus:outline-none uppercase"
                dir="ltr"
              />
              <button
                type="submit"
                disabled={redeeming}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-600 to-indigo-700 hover:from-primary-700 hover:to-indigo-800 text-white px-6 py-3 text-xs font-bold shadow-md transition-all disabled:opacity-50 cursor-pointer"
              >
                {redeeming ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جاري التفعيل...</span>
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

        {/* Plans Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {SUBSCRIPTION_PLANS.map((plan) => {
            const isCurrent = profile?.subscription?.planId === plan.id && isSubscribed;

            return (
              <div
                key={plan.id}
                className={`relative rounded-3xl border p-6 flex flex-col justify-between transition-all duration-300 ${
                  plan.highlighted
                    ? 'border-gold-500 bg-gradient-to-b from-amber-50/70 via-white to-white dark:from-[#242045] dark:via-slate-900 dark:to-slate-900 shadow-2xl scale-[1.01]'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm hover:shadow-xl'
                }`}
              >
                {plan.badge && (
                  <span className="absolute -top-3 right-6 rounded-full bg-gold-500 text-slate-950 px-3 py-0.5 text-[10px] font-black shadow">
                    {plan.badge}
                  </span>
                )}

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

      {/* Modal: Request Subscription via Payment / Telegram Bot */}
      {selectedPlanId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-primary-500" />
                <span>طلب اشتراك في باقة</span>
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
            ) : requestSentUrl ? (
              <div className="space-y-4 text-center py-2">
                <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
                <p className="text-xs font-bold text-slate-800 dark:text-white">
                  تم تسجيل طلب الاشتراك! أرسل صورة التحويل إلى بوت تيليجرام لاستلام كود التفعيل فوراً:
                </p>
                <a
                  href={requestSentUrl}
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
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="STC Pay / تحويل بنكي (السعودية)">STC Pay / تحويل بنكي (السعودية)</option>
                    <option value="فودافون كاش / إنستاباي (مصر)">فودافون كاش / إنستاباي (مصر)</option>
                    <option value="تحويل دولي / أونلاين">تحويل دولي / أونلاين</option>
                  </select>
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  بعد تسجيل الطلب، ستتواصل مع البوت الرسمي لإرسال إيصال الدفع والحصول على كود التفعيل لتفعيله من هذه الصفحة فوراً.
                </p>

                <button
                  type="submit"
                  disabled={requestLoading}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white py-3 text-xs font-bold shadow-md"
                >
                  {requestLoading ? 'جاري تسجيل الطلب...' : 'تأكيد الطلب والمتابعة للبوت'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
