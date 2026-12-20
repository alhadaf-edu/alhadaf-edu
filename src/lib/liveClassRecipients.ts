import { readJsonStore } from '@/lib/cloudinaryStore';
import { BookingRequest, LiveClass } from '@/types';
import { normalizeSubjectName } from '@/lib/subjectPricing';

export interface LiveClassStudentRecipient {
  uid: string;
  name: string;
  telegramId?: number;
}

export const DELETED_LIVE_CLASSES_STORE_KEY = 'live_classes_deleted';

export interface LiveClassDeletionState {
  deletedIds: string[];
  deletedBefore?: string;
}

export async function readLiveClassDeletionState(): Promise<LiveClassDeletionState> {
  const saved = await readJsonStore<LiveClassDeletionState | string[]>(
    DELETED_LIVE_CLASSES_STORE_KEY,
    { deletedIds: [] }
  );
  return Array.isArray(saved)
    ? { deletedIds: saved }
    : {
        deletedIds: Array.isArray(saved?.deletedIds) ? saved.deletedIds : [],
        deletedBefore: saved?.deletedBefore,
      };
}

export function isLiveClassMarkedDeleted(
  liveClass: LiveClass,
  state: LiveClassDeletionState
): boolean {
  if (
    (liveClass as LiveClass & { isDeleted?: boolean }).isDeleted ||
    String(liveClass.status).toLowerCase() === 'deleted' ||
    state.deletedIds.includes(liveClass.id)
  ) {
    return true;
  }
  if (!state.deletedBefore) return false;
  const createdAt = new Date(liveClass.createdAt).getTime();
  const deletedBefore = new Date(state.deletedBefore).getTime();
  return !Number.isFinite(createdAt) || createdAt <= deletedBefore;
}

export async function getLiveClassRoster(
  subjectName: string,
  teacherUid?: string
): Promise<LiveClassStudentRecipient[]> {
  const bookings = await readJsonStore<BookingRequest[]>('bookings_requests', []);
  const unique = new Map<string, LiveClassStudentRecipient>();

  for (const booking of bookings) {
    if (
      booking.status !== 'active_paid' ||
      normalizeSubjectName(booking.subject) !== normalizeSubjectName(subjectName) ||
      (teacherUid && booking.teacherUid !== teacherUid)
    ) {
      continue;
    }
    unique.set(booking.studentUid, {
      uid: booking.studentUid,
      name: booking.studentName,
      telegramId: booking.studentTelegramId,
    });
  }

  return Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

export function getLiveClassRecipients(
  liveClass: LiveClass,
  roster: LiveClassStudentRecipient[]
): LiveClassStudentRecipient[] {
  const allowedIds = new Set(liveClass.recipientStudentIds || []);
  if (liveClass.audienceMode === 'teacher_students' || liveClass.audienceMode === 'selected_students') {
    return roster.filter((student) => allowedIds.has(student.uid));
  }
  return [];
}

export function canJoinLiveClass(
  liveClass: LiveClass,
  user: { uid: string; role: string; country: string; gradeNumber?: number; stage?: string }
): boolean {
  if (isLiveClassManager(liveClass, user)) return true;

  if (user.role !== 'STUDENT') return false;
  if (liveClass.studentAccessMode === 'guest') return false;

  if (liveClass.audienceMode === 'selected_students' || liveClass.audienceMode === 'teacher_students') {
    return (liveClass.recipientStudentIds || []).includes(user.uid);
  }
  return (
    (user.country === liveClass.countryId || liveClass.countryId === 'general') &&
    (!user.gradeNumber || user.gradeNumber === liveClass.gradeNumber) &&
    (!user.stage || user.stage === liveClass.stage)
  );
}

export function isLiveClassManager(
  liveClass: LiveClass,
  user: { uid: string; role: string; country: string }
): boolean {
  return (
    user.role === 'SUPER_ADMIN' ||
    (user.role === 'TEACHER' && user.uid === liveClass.supervisorId) ||
    (user.role === 'COUNTRY_SUPERVISOR' && user.country === liveClass.countryId)
  );
}
