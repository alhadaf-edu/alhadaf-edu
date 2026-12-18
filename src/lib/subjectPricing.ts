import { SUBJECTS } from '@/lib/curriculumData';
import { SubjectSessionPrice, TeacherProfileData } from '@/types';

export const SUBJECT_PRICES_STORE_KEY = 'subject_session_prices';

export function normalizeSubjectName(subject: string): string {
  return subject.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export function buildSubjectPrices(
  teachers: TeacherProfileData[],
  savedPrices: SubjectSessionPrice[]
): SubjectSessionPrice[] {
  const subjects = new Map<string, string>();
  const savedBySubject = new Map<string, SubjectSessionPrice>();

  for (const subject of SUBJECTS) {
    subjects.set(normalizeSubjectName(subject.name), subject.name);
  }
  for (const teacher of teachers) {
    for (const subject of teacher.subjects || []) {
      const normalized = normalizeSubjectName(subject);
      if (normalized) subjects.set(normalized, subject.trim());
    }
  }
  for (const price of savedPrices) {
    const normalized = normalizeSubjectName(price.subject || '');
    if (normalized) {
      subjects.set(normalized, price.subject.trim());
      savedBySubject.set(normalized, price);
    }
  }

  return Array.from(subjects.entries()).map(([normalized, subject]) => {
    const saved = savedBySubject.get(normalized);
    if (saved) return { ...saved, subject };

    return {
      subject,
      priceSAR: 50,
      priceEGP: 150,
      teacherPayoutSAR: 40,
      teacherPayoutEGP: 120,
    };
  });
}
