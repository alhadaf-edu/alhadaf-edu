export type CountryCode = 'sa' | 'eg' | 'ae' | 'kw' | 'jo' | 'qa' | 'om' | 'bh' | 'dz' | 'ma' | 'iq' | 'general';

export interface CountryInfo {
  code: CountryCode;
  id?: CountryCode;
  name: string;
  shortName: string;
  demonym: string;
  flag: string;
  description?: string;
  activeCurriculumsCount?: number;
  vision: string;
  mission: string;
  examHighlight: string;
  examTagline: string;
  academicYear: string;
  isActive?: boolean;
}

export type StageType = 'elementary' | 'middle' | 'secondary' | 'qudurat' | 'tahsili' | 'primary' | 'general';

export interface StageInfo {
  id: StageType;
  name: string;
  description: string;
  iconName: string;
  color: string;
  gradesCount: number;
  country?: CountryCode;
}

export interface GradeInfo {
  id: string;
  name: string;
  stage: StageType;
  gradeNumber: number;
  stageNameAr: string;
  description: string;
  iconName: string;
  country?: CountryCode;
}

export interface SubjectInfo {
  id: string;
  name: string;
  code: string;
  stage: StageType;
  grades: number[];
  color: string;
  iconName: string;
  description: string;
  term?: 'term1' | 'term2' | 'term3';
  country?: CountryCode;
}

export interface Question {
  id: string;
  question: string;
  imageUrl?: string;
  options: string[];
  correctAnswerIndex: number;
  explanation?: string;
  points?: number;
}

export interface Quiz {
  id: string;
  title: string;
  description?: string;
  lessonId?: string;
  stage: StageType;
  gradeNumber: number;
  subjectId: string;
  country?: CountryCode;
  questions: Question[];
  durationMinutes?: number;
  passingScore?: number;
  isPremium?: boolean;
  createdBy?: string;
  createdByName?: string;
  createdAt: string;
}

export interface QuizResult {
  quizId: string;
  quizTitle: string;
  score: number;
  totalQuestions: number;
  percentage: number;
  passed: boolean;
  completedAt: string;
  userAnswers: number[];
}

export interface LessonAttachment {
  id: string;
  title: string;
  url: string;
  size?: string;
  type?: 'pdf' | 'doc' | 'image' | 'file';
  uploadedAt?: string;
}

export interface Lesson {
  id: string;
  title: string;
  description: string;
  stage: StageType;
  gradeNumber: number;
  subjectId: string;
  subjectName: string;
  country?: CountryCode;
  term: 1 | 2 | 3;
  unitTitle?: string;
  youtubeId: string;
  youtubeUrl: string;
  thumbnailUrl?: string;
  duration?: string;
  pdfUrl?: string;
  pdfTitle?: string;
  attachments?: LessonAttachment[];
  summaryNotes?: string[];
  keyPoints?: string[];
  quiz?: Quiz;
  viewsCount: number;
  likesCount: number;
  featured?: boolean;
  isPremium?: boolean;
  createdBy?: string;
  createdByName?: string;
  updatedBy?: string;
  updatedByName?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface YouTubeVideo {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: string;
  duration?: string;
  viewCount?: string;
  playlistId?: string;
  playlistTitle?: string;
}

export interface Comment {
  id: string;
  lessonId: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  content: string;
  createdAt: string;
  likes: number;
  isApproved: boolean;
  replyTo?: string;
}

export type UserRole = 'superadmin' | 'moderator' | 'student' | 'teacher' | 'SUPER_ADMIN' | 'COUNTRY_SUPERVISOR' | 'TEACHER' | 'STUDENT';
export type UserStatus = 'active' | 'banned' | 'warned';

export interface TelegramUser {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  phone_number?: string;
  auth_date: number;
  hash?: string;
}

export interface UserProfile {
  uid: string;
  id?: string;
  email: string;
  authEmail?: string;
  displayName: string;
  name?: string;
  photoURL?: string;
  phoneNumber?: string;
  phoneDigits?: string;
  telegramId?: number;
  telegramUsername?: string;
  telegramVerified?: boolean;
  accountType?: 'student' | 'teacher';
  role: UserRole;
  status?: UserStatus;
  assignedCountry?: CountryCode;
  countryId?: CountryCode;
  country?: CountryCode;
  gradeNumber?: number;
  gradeId?: number | string;
  stage?: StageType;
  savedLessons?: string[];
  completedLessons?: string[];
  xpPoints?: number;
  quizHistory?: QuizResult[];
  subscription?: SubscriptionInfo;
  createdAt: string;
  warnMessage?: string;
}

export type SubscriptionPlanId = 'free' | 'monthly' | 'term' | 'annual';

export interface SubscriptionInfo {
  planId: SubscriptionPlanId;
  planName: string;
  status: 'active' | 'expired' | 'none';
  startedAt?: string;
  expiresAt?: string;
  activationCode?: string;
}

export interface ActivationCode {
  code: string;
  planId: SubscriptionPlanId;
  durationDays: number;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  targetUid?: string;
  targetName?: string;
  createdAt: string;
  createdBy?: string;
  note?: string;
}

export type LiveClassStatus = 'scheduled' | 'live' | 'ended' | 'cancelled' | 'SCHEDULED' | 'LIVE' | 'ENDED' | 'CANCELLED';
export type LiveClassStudentAccessMode = 'account' | 'guest';

export interface LiveClassAttendee {
  id?: string;
  userId: string;
  name?: string;
  userName: string;
  userRole: UserRole;
  role?: UserRole;
  userCountry?: CountryCode;
  country?: CountryCode;
  joinedAt: string;
  leftAt?: string;
  durationMinutes?: number;
  isHost?: boolean;
}

export interface LiveClass {
  id: string;
  title: string;
  description?: string;
  countryId: CountryCode;
  stage: StageType;
  gradeNumber: number;
  subjectId: string;
  subjectName: string;
  unitTitle?: string;
  lessonId?: string;
  scheduledAt: string;
  startedAt?: string;
  endedAt?: string;
  status: LiveClassStatus;
  roomName: string;
  supervisorId: string;
  supervisorName: string;
  supervisorEmail: string;
  supervisorCountry: CountryCode;
  audienceMode?: 'all_students' | 'teacher_students' | 'selected_students';
  recipientStudentIds?: string[];
  studentAccessMode?: LiveClassStudentAccessMode;
  guestInviteTokenHash?: string;
  attendeesCount?: number;
  attendees?: LiveClassAttendee[];
  createdAt: string;
  updatedAt?: string;
}

export interface LiveKitTokenResponse {
  token: string;
  roomName: string;
  serverUrl: string;
  identity: string;
  name: string;
  role: UserRole;
  canPublish: boolean;
  canSubscribe: boolean;
  canPublishData: boolean;
  isRoomAdmin: boolean;
}

export interface AdSettings {
  headerBanner: boolean;
  sidebarSticky: boolean;
  inArticle: boolean;
  preRollBanner: boolean;
  footerBanner: boolean;
  adClient: string;
}

export interface TeacherDemoVideo {
  id: string;
  title: string;
  youtubeUrl: string;
  youtubeId: string;
}

export type TeacherPayoutMethod = 'stcpay' | 'bank_sa' | 'vodafone_cash' | 'wepay' | 'instapay';

export interface TeacherProfileData {
  uid: string;
  displayName: string;
  photoURL?: string;
  country: CountryCode;
  bio: string;
  stages?: StageType[];
  grades?: number[];
  subjects: string[];
  experienceYears: number;
  sessionPriceSAR: number;
  sessionPriceEGP: number;
  teacherPayoutSAR?: number;
  teacherPayoutEGP?: number;
  demoVideos: TeacherDemoVideo[];
  telegramId?: number;
  payoutMethod?: TeacherPayoutMethod;
  payoutAccount?: string;
  payoutHolderName?: string;
  agreedToCharter?: boolean;
  agreedToCharterAt?: string;
  visibilityMode?: 'all' | 'selected' | 'hidden';
  visibleToStudentIds?: string[];
  hiddenFromStudentIds?: string[];
  enableAllSubjectsPricing?: boolean;
  updatedAt: string;
}

export interface SubjectSessionPrice {
  subject: string;
  teacherUid?: string;
  priceSAR: number;
  priceEGP: number;
  teacherPayoutSAR: number;
  teacherPayoutEGP: number;
  updatedAt?: string;
}

export interface TeacherPayout {
  id: string;
  teacherUid: string;
  teacherName: string;
  payoutMode: 'per_session' | 'monthly';
  amountSAR: number;
  amountEGP: number;
  payoutMethod?: string;
  payoutAccount?: string;
  note?: string;
  paidBy: string;
  createdAt: string;
}

export type BookingStatus =
  | 'pending_teacher'
  | 'approved_awaiting_payment'
  | 'active_paid'
  | 'rejected';

export interface BookingRequest {
  id: string;
  studentUid: string;
  studentName: string;
  studentPhone?: string;
  studentTelegramId?: number;
  teacherUid: string;
  teacherName: string;
  subject: string;
  notes?: string;
  status: BookingStatus;
  scheduledAt?: string;
  teacherNote?: string;
  meetingUrl?: string;
  priceSAR: number;
  priceEGP: number;
  teacherPayoutSAR?: number;
  teacherPayoutEGP?: number;
  paymentMethod?: string;
  unlockedSubjects?: string[];
  allSubjectsUnlocked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt: string;
}

export interface DirectMessage {
  id: string;
  bookingId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'student' | 'teacher';
  text: string;
  createdAt: string;
}

export interface TeacherPost {
  id: string;
  teacherUid: string;
  teacherName: string;
  teacherPhoto?: string;
  content: string;
  youtubeUrl?: string;
  youtubeId?: string;
  attachmentUrl?: string;
  visibility: 'public' | 'private';
  likes: number;
  createdAt: string;
}