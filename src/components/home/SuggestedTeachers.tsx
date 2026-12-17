'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { useLessons } from '@/context/LessonsContext';
import { ARAB_COUNTRIES } from '@/lib/curriculumData';
import { TeacherProfileData } from '@/types';
import { BookOpenCheck, ArrowLeft, Video, Award } from 'lucide-react';

export default function SuggestedTeachers() {
  const { profile, isAdmin } = useAuth();
  const { selectedCountry } = useLessons();
  const [teachers, setTeachers] = useState<TeacherProfileData[]>([]);
  const [loading, setLoading] = useState(true);

  const countryCode = (!isAdmin && profile?.country) ? profile.country : selectedCountry;
  const countryInfo = ARAB_COUNTRIES.find((c) => c.code === countryCode) || ARAB_COUNTRIES[0];

  useEffect(() => {
    fetch(`/api/teachers?country=${encodeURIComponent(isAdmin ? 'all' : countryCode)}`, {
      cache: 'no-store',
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && Array.isArray(d.teachers)) {
          setTeachers(d.teachers.slice(0, 4));
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [countryCode, isAdmin]);

  if (loading || teachers.length === 0) {
    return null;
  }

  return (
    <section className="my-10 rounded-3xl border border-[#E0E3FD] dark:border-[#373261] bg-white dark:bg-[#242045]/70 p-6 sm:p-8 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 px-3 py-1 text-xs font-bold mb-1.5">
            <BookOpenCheck className="h-3.5 w-3.5" />
            <span>معلمون مقترحون لك — {countryInfo.flag} {countryInfo.shortName}</span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white font-heading">
            احجز حصتك الخاصة مع نخبة المعلمين
          </h3>
        </div>

        <Link
          href="/teachers"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#4F5DE4] hover:bg-[#3d49cb] text-white px-4 py-2 text-xs font-bold shadow transition-colors"
        >
          <span>عرض كل المعلمين</span>
          <ArrowLeft className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {teachers.map((t) => (
          <Link
            key={t.uid}
            href={`/teachers/${t.uid}`}
            className="group rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/80 p-4 hover:border-[#4F5DE4] hover:shadow-lg transition-all flex flex-col justify-between gap-3"
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black text-base overflow-hidden">
                  {t.photoURL ? (
                    <img src={t.photoURL} alt={t.displayName} className="h-full w-full object-cover" />
                  ) : (
                    t.displayName.charAt(0)
                  )}
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-black text-slate-900 dark:text-white truncate group-hover:text-[#4F5DE4] transition-colors">
                    أ/ {t.displayName}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Award className="h-3 w-3 text-gold-500" />
                    <span>خبرة {t.experienceYears} سنوات</span>
                  </p>
                </div>
              </div>

              {t.subjects.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {t.subjects.slice(0, 3).map((sub, i) => (
                    <span
                      key={i}
                      className="rounded-lg bg-primary-50 dark:bg-slate-800 text-primary-700 dark:text-gold-400 px-2 py-0.5 text-[10px] font-bold"
                    >
                      {sub}
                    </span>
                  ))}
                </div>
              )}

              <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                {t.bio || 'معلم متخصص في شرح المناهج الدراسية بأسلوب مبسط وتفاعلي.'}
              </p>
            </div>

            <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px]">
              <span className="font-black text-emerald-600 dark:text-emerald-400">
                {t.sessionPriceSAR} ر.س / الحصة
              </span>
              {t.demoVideos?.length > 0 && (
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Video className="h-3 w-3" />
                  {t.demoVideos.length} فيديو
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
