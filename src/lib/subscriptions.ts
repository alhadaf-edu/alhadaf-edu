import { SubscriptionPlanId, UserProfile } from '@/types';

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  name: string;
  badge?: string;
  priceSAR: number;
  priceEGP: number;
  durationDays: number;
  periodLabel: string;
  description: string;
  features: string[];
  highlighted?: boolean;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    name: 'الباقة المجانية',
    priceSAR: 0,
    priceEGP: 0,
    durationDays: 0,
    periodLabel: 'مجاناً للأبد',
    description: 'للتجربة والاستكشاف والبدء في الدروس الأساسية',
    features: [
      'مشاهدة الدروس الأساسية المفتوحة',
      'تجربة الاختبارات التفاعلية المجانية',
      'حفظ الدروس المفضلة ومتابعة التقدم',
    ],
  },
  {
    id: 'monthly',
    name: 'الباقة الشهرية',
    priceSAR: 49,
    priceEGP: 150,
    durationDays: 30,
    periodLabel: 'شهرياً (30 يوماً)',
    description: 'وصول كامل لكل دروس ومذكرات واختبارات منهجك لمدة شهر',
    features: [
      'فتح جميع الدروس والشروحات المميزة',
      'تحميل كل مذكرات وملخصات PDF',
      'جميع الاختبارات التفاعلية وبنك الأسئلة',
      'دخول الحصص المباشرة التفاعلية',
    ],
  },
  {
    id: 'term',
    name: 'باقة الفصل الدراسي',
    badge: 'الأكثر توفيراً',
    priceSAR: 119,
    priceEGP: 360,
    durationDays: 120,
    periodLabel: 'فصل دراسي كامل (4 أشهر)',
    description: 'تغطية شاملة للفصل الدراسي مع المراجعات والاختبارات النهائية',
    highlighted: true,
    features: [
      'كل مميزات الباقة الشهرية طوال الفصل الدراسي',
      'مراجعات ليلة الامتحان والاختبارات التراكمية',
      'أولوية المشاركة في الحصص المباشرة',
      'دعم ومتابعة مباشرة عبر بوت المنصة',
    ],
  },
  {
    id: 'annual',
    name: 'باقة التفوق السنوية',
    badge: 'أفضل قيمة',
    priceSAR: 279,
    priceEGP: 850,
    durationDays: 365,
    periodLabel: 'عام دراسي كامل (12 شهراً)',
    description: 'اشتراك سنوي شامل لجميع الفصول الدراسية والمراجعات',
    features: [
      'وصول غير محدود لمدة عام كامل',
      'جميع المذكرات وبنوك الأسئلة والاختبارات',
      'كافة الحصص المباشرة والمراجعات النهائية',
      'شهادات إتمام وإنجاز للمتفوقين',
    ],
  },
];

export function getPlanById(planId: SubscriptionPlanId): SubscriptionPlan {
  return SUBSCRIPTION_PLANS.find((p) => p.id === planId) || SUBSCRIPTION_PLANS[0];
}

export function hasActiveSubscription(profile?: UserProfile | null): boolean {
  if (!profile) return false;
  const role = String(profile.role || '').toLowerCase();
  if (role === 'superadmin' || role === 'super_admin' || role === 'moderator' || role === 'country_supervisor') {
    return true;
  }
  const sub = profile.subscription;
  if (!sub || sub.status !== 'active' || sub.planId === 'free') {
    return false;
  }
  if (!sub.expiresAt) return true;
  return new Date(sub.expiresAt).getTime() > Date.now();
}

export function generateActivationCodeString(planId: SubscriptionPlanId): string {
  const prefix = planId === 'annual' ? 'YR' : planId === 'term' ? 'TM' : 'MO';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `ALH-${prefix}-${part(4)}-${part(4)}`;
}
