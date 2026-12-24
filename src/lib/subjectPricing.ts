import { SUBJECTS } from '@/lib/curriculumData';
import { SubjectSessionPrice, TeacherProfileData } from '@/types';

export const SUBJECT_PRICES_STORE_KEY = 'subject_session_prices';
export const ALL_SUBJECTS_LABEL = 'جميع المواد';

export function normalizeSubjectName(subject: string): string {
  return subject.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function buildSubjectPrices(
  teachers: TeacherProfileData[],
  savedPrices: SubjectSessionPrice[],
  teacherUid?: string
): SubjectSessionPrice[] {
  const subjects = new Map<string, string>();
  const savedBySubject = new Map<string, SubjectSessionPrice>();
  const selectedTeacher = teacherUid ? teachers.find((teacher) => teacher.uid === teacherUid) : undefined;

  if (teacherUid) {
    for (const subject of selectedTeacher?.subjects || []) {
      const normalized = normalizeSubjectName(subject);
      if (normalized) subjects.set(normalized, subject.trim());
    }
    if (selectedTeacher?.enableAllSubjectsPricing) {
      subjects.set(normalizeSubjectName(ALL_SUBJECTS_LABEL), ALL_SUBJECTS_LABEL);
    }
  } else {
    for (const subject of SUBJECTS) {
      subjects.set(normalizeSubjectName(subject.name), subject.name);
    }
    for (const teacher of teachers) {
      for (const subject of teacher.subjects || []) {
        const normalized = normalizeSubjectName(subject);
        if (normalized) subjects.set(normalized, subject.trim());
      }
    }
  }

  for (const price of savedPrices) {
    const normalized = normalizeSubjectName(price.subject || '');
    if (!normalized) continue;

    if (!teacherUid) {
      if (!price.teacherUid) {
        subjects.set(normalized, price.subject.trim());
        savedBySubject.set(normalized, price);
      }
      continue;
    }

    if (price.teacherUid === teacherUid) {
      savedBySubject.set(normalized, price);
    } else if (!price.teacherUid && !savedBySubject.has(normalized)) {
      savedBySubject.set(normalized, price);
    }
  }

  return Array.from(subjects.entries()).map(([normalized, subject]) => {
    const saved = savedBySubject.get(normalized);
    if (saved) return { ...saved, ...(teacherUid ? { teacherUid } : {}), subject };

    return {
      subject,
      ...(teacherUid ? { teacherUid } : {}),
      priceSAR: 50,
      priceEGP: 150,
      teacherPayoutSAR: 40,
      teacherPayoutEGP: 120,
    };
  });
}
