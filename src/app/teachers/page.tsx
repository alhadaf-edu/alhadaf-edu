'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useLessons } from '@/context/LessonsContext';
import { ARAB_COUNTRIES } from '@/lib/curriculumData';
import { TeacherProfileData } from '@/types';
import IslamicPattern from '@/components/layout/IslamicPattern';
import { BookOpenCheck, Search, Award, Video, ArrowLeft, Loader2 } from 'lucide-react';

export default function TeachersDirectoryPage() {
  const { profile, isAdmin, isModerator } = useAuth();
  const { selectedCountry } = useLessons();

  const [teachers, setTeachers] = useState<TeacherProfileData[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const isPrivileged = isAdmin || isModerator;
  const countryCode = (!isAdmin && profile?.country) ? profile.country : selectedCountry;
  const countryInfo = ARAB_COUNTRIES.find((c) => c.code === countryCode) || ARAB_COUNTRIES[0];

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({
      country: isAdmin ? 'all' : countryCode,
    });
    if (isPrivileged) {
      params.set('includeHidden', '1');
    } else if (profile?.uid) {
      params.set('studentUid', profile.uid);
    }
    fetch(`/api/teachers?${params.toString()}`, {
      cache: 'no-store',
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.teachers)) {
          setTeachers(d.teachers);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [countryCode, isAdmin, isPrivileged, profile?.uid]);

  const filtered = teachers.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.displayName.toLowerCase().includes(q) ||
      t.bio.toLowerCase().includes(q) ||
      t.subjects.some((s) => s.toLowerCase().includes(q))
    );
  });

  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-slate-950/60 pb-20">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#1A1736] via-[#242045] to-[#2A254D] text-white py-14 border-b border-[#4F5DE4]/20">
        <IslamicPattern variant="stars" opacity={0.07} />
        <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 text-center space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-4 py-1 text-xs font-black">
            <BookOpenCheck className="h-4 w-4" />
            <span>نخبة معلمي منصة الهَدَّاف — {countryInfo.flag} {isAdmin ? 'جميع الدول' : countryInfo.name}</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-black font-heading">
            اختر معلمك واحجز حصتك الخاصة
          </h1>
          <p className="text-xs sm:text-sm text-[#d0d5f9] max-w-2xl mx-auto">
            تصفح ملفات المعلمين، شاهد شروحاتهم التعريفية، واحجز معهم حصصاً تفاعلية مباشرة.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 sm:px-6 -mt-6 relative z-20 space-y-6">
        {/* Search Bar */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-lg">
          <div className="relative">
            <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم المعلم أو المادة الدراسية (مثال: الرياضيات، الفيزياء...)"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-2.5 pr-10 pl-4 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#4F5DE4]"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="h-10 w-10 text-[#4F5DE4] animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center space-y-2">
            <BookOpenCheck className="h-12 w-12 text-slate-300 mx-auto" />
            <h2 className="text-base font-black text-slate-800 dark:text-white">
              لا يوجد معلمون مسجلون في هذا المنهج حالياً
            </h2>
            <p className="text-xs text-slate-500">
              عند تسجيل المعلمين وإكمال ملفاتهم الشخصية سيظهرون هنا تلقائياً للطلاب.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((t) => {
              const tCountry = ARAB_COUNTRIES.find((c) => c.code === t.country);
              return (
                <div
                  key={t.uid}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black text-xl overflow-hidden">
                        {t.photoURL ? (
                          <img src={t.photoURL} alt={t.displayName} className="h-full w-full object-cover" />
                        ) : (
                          t.displayName.charAt(0)
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-black text-slate-900 dark:text-white truncate">
                          أ/ {t.displayName}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <span>{tCountry?.flag || '🌐'} {tCountry?.shortName}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Award className="h-3.5 w-3.5 text-gold-500" />
                            {t.experienceYears} سنوات خبرة
                          </span>
                        </p>
                      </div>
                    </div>

                    {t.subjects.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {t.subjects.map((sub, i) => (
                          <span
                            key={i}
                            className="rounded-xl bg-primary-50 dark:bg-slate-800 text-primary-700 dark:text-gold-400 px-2.5 py-1 text-[11px] font-bold"
                          >
                            {sub}
                          </span>
                        ))}
                      </div>
                    )}

                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                      {t.bio || 'معلم متخصص في تقديم الدروس التفاعلية والمراجعات الشاملة.'}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-end text-xs">
                      {t.demoVideos?.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Video className="h-3.5 w-3.5" />
                          {t.demoVideos.length} فيديو تعريفي
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/teachers/${t.uid}`}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#4F5DE4] hover:bg-[#3d49cb] text-white py-2.5 text-xs font-bold shadow transition-colors"
                    >
                      <span>عرض الملف وحجز حصة</span>
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
