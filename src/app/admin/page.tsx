'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLessons } from '@/context/LessonsContext';
import { STAGES, SUBJECTS, ARAB_COUNTRIES, getStagesForCountry, getSubjectsForCountry } from '@/lib/curriculumData';
import { Lesson, Quiz, Question, StageType, CountryCode, UserProfile, UserRole, UserStatus, ActivationCode, SubscriptionPlanId, SubjectSessionPrice, TeacherProfileData } from '@/types';
import { SUBSCRIPTION_PLANS, SubscriptionPlan, generateActivationCodeString, getPlanById } from '@/lib/subscriptions';
import { extractYouTubeId } from '@/lib/youtube';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, setDoc, deleteDoc, updateDoc } from 'firebase/firestore';
import IslamicPattern from '@/components/layout/IslamicPattern';
import { 
  ShieldCheck, 
  BookOpen, 
  Video, 
  Radio, 
  HelpCircle, 
  TrendingUp, 
  Plus, 
  Trash2, 
  Edit3, 
  RefreshCw, 
  Check, 
  Eye, 
  FileText, 
  Save, 
  X,
  ExternalLink,
  Sparkles,
  Globe2,
  Filter,
  Sliders,
  CheckCircle2,
  Link2,
  Users,
  UserCog,
  UserX,
  AlertTriangle,
  Ban,
  Crown,
  ShieldOff,
  Mail,
  Calendar,
  Search,
  ChevronDown,
  KeyRound,
  Copy
} from 'lucide-react';
import Link from 'next/link';

export default function AdminDashboardPage() {
  const { user, isAdmin, isModerator, profile, loading: authLoading } = useAuth();
  const { 
    lessons, 
    quizzes, 
    addLesson, 
    updateLesson, 
    deleteLesson, 
    syncWithYouTube, 
    selectedCountry,
    syncMode,
    setSyncMode 
  } = useLessons();

  const [activeTab, setActiveTab] = useState<'overview' | 'lessons' | 'quizzes' | 'live_classes' | 'youtube' | 'subscriptions' | 'teachers_mgmt' | 'users'>('overview');
  
  // Country isolation filter in Admin Dashboard ('all' or specific CountryCode)
  const [adminCountry, setAdminCountry] = useState<CountryCode | 'all'>('all');

  // Lesson modal state
  const [editingLesson, setEditingLesson] = useState<Partial<Lesson> | null>(null);
  const [isLessonModalOpen, setIsLessonModalOpen] = useState(false);

  // YouTube Sync state
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncResultModal, setSyncResultModal] = useState<{ isOpen: boolean; success: boolean; message: string } | null>(null);

  // File upload state for lesson modal
  const [uploadingPdf, setUploadingPdf] = useState(false);

  // ─── USER MANAGEMENT STATE ────────────────────────────────────────────────
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [usersSearch, setUsersSearch] = useState('');
  const [usersRoleFilter, setUsersRoleFilter] = useState<UserRole | 'all'>('all');
  const [assignModeratorUser, setAssignModeratorUser] = useState<UserProfile | null>(null);
  const [assignedCountryForMod, setAssignedCountryForMod] = useState<CountryCode>('sa');
  const [userActionMsg, setUserActionMsg] = useState('');

  const [usersLoading, setUsersLoading] = useState(false);
  const [usersLoadError, setUsersLoadError] = useState('');

  // ─── TEACHER MANAGEMENT & VISIBILITY STATE ────────────────────────────────
  const [teacherMgmtNotice, setTeacherMgmtNotice] = useState('');
  const [editingTeacher, setEditingTeacher] = useState<TeacherProfileData | null>(null);
  const [teacherEditForm, setTeacherEditForm] = useState<{
    displayName: string;
    bio: string;
    experienceYears: number;
    subjectsText: string;
    payoutMethod: string;
    payoutAccount: string;
    payoutHolderName: string;
  }>({
    displayName: '',
    bio: '',
    experienceYears: 1,
    subjectsText: '',
    payoutMethod: 'stcpay',
    payoutAccount: '',
    payoutHolderName: '',
  });
  const [savingTeacherEdit, setSavingTeacherEdit] = useState(false);
  const [visibilityTeacher, setVisibilityTeacher] = useState<TeacherProfileData | null>(null);
  const [visibilityModeInput, setVisibilityModeInput] = useState<'all' | 'selected' | 'hidden'>('all');
  const [visibleStudentIdsInput, setVisibleStudentIdsInput] = useState<string[]>([]);
  const [hiddenStudentIdsInput, setHiddenStudentIdsInput] = useState<string[]>([]);
  const [savingVisibility, setSavingVisibility] = useState(false);

  // ─── SUBSCRIPTIONS & ACTIVATION CODES STATE ─────────────────────────────
  const [activationCodes, setActivationCodes] = useState<ActivationCode[]>([]);
  const [newCodePlan, setNewCodePlan] = useState<SubscriptionPlanId>('term');
  const [newCodeMaxUses, setNewCodeMaxUses] = useState<number>(1);
  const [newCodeNote, setNewCodeNote] = useState('');
  const [newCodeTargetUid, setNewCodeTargetUid] = useState('');
  const [generatingCode, setGeneratingCode] = useState(false);
  const [codeError, setCodeError] = useState('');
  const [copiedCode, setCopiedCode] = useState('');

  // Subscription Requests & Receipts State
  const [subRequests, setSubRequests] = useState<any[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(false);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState('');
  const [requestActionNotice, setRequestActionNotice] = useState('');
  const [selectedReqPlan, setSelectedReqPlan] = useState<Record<string, SubscriptionPlanId>>({});
  const [selectedReqUid, setSelectedReqUid] = useState<Record<string, string>>({});
  const [adminBookings, setAdminBookings] = useState<any[]>([]);
  const [teacherSummaries, setTeacherSummaries] = useState<any[]>([]);
  const [activePayoutTeacher, setActivePayoutTeacher] = useState<any | null>(null);
  const [modalPayoutMode, setModalPayoutMode] = useState<'per_session' | 'monthly'>('per_session');
  const [modalAmountSAR, setModalAmountSAR] = useState('');
  const [modalAmountEGP, setModalAmountEGP] = useState('');
  const [modalPayoutNote, setModalPayoutNote] = useState('');
  const [sendingPayout, setSendingPayout] = useState(false);
  const [copiedPayoutAcc, setCopiedPayoutAcc] = useState(false);
  const [subjectPrices, setSubjectPrices] = useState<SubjectSessionPrice[]>([]);
  const [subjectPricesLoading, setSubjectPricesLoading] = useState(false);
  const [subjectPricesSaving, setSubjectPricesSaving] = useState(false);
  const [subjectPricesMessage, setSubjectPricesMessage] = useState('');
  const [pricingTeachers, setPricingTeachers] = useState<TeacherProfileData[]>([]);
  const [selectedPricingTeacherUid, setSelectedPricingTeacherUid] = useState('');

  const fetchTeacherPayouts = useCallback(async () => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail) return;
    try {
      const res = await fetch(`/api/teacher-payouts?adminEmail=${encodeURIComponent(callerEmail)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.teachersSummary)) {
        setTeacherSummaries(data.teachersSummary);
      }
    } catch {}
  }, [user?.email, profile?.email]);

  const fetchAdminBookings = useCallback(async () => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail) return;
    try {
      const res = await fetch(`/api/bookings?adminEmail=${encodeURIComponent(callerEmail)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.bookings)) {
        setAdminBookings(data.bookings);
      }
    } catch {}
  }, [user?.email, profile?.email]);

  // Dynamic Plans Editor State
  const [editablePlans, setEditablePlans] = useState<SubscriptionPlan[]>(SUBSCRIPTION_PLANS);
  const [savingPlans, setSavingPlans] = useState(false);
  const [plansSavedMsg, setPlansSavedMsg] = useState('');

  // Read ?tab=subscriptions query param
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const t = params.get('tab');
      if (t === 'subscriptions') setActiveTab('subscriptions');
    }
  }, []);

  const fetchSubscriptionRequests = useCallback(async () => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail) return;
    setRequestsLoading(true);
    try {
      const res = await fetch(`/api/admin/subscription-requests?adminEmail=${encodeURIComponent(callerEmail)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.requests)) {
        setSubRequests(data.requests);
      }
    } catch {} finally {
      setRequestsLoading(false);
    }
  }, [user?.email, profile?.email]);

  const fetchEditablePlans = useCallback(async () => {
    try {
      const res = await fetch('/api/plans', { cache: 'no-store' });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.plans)) {
        setEditablePlans(data.plans);
      }
    } catch {}
  }, []);

  const fetchSubjectPrices = useCallback(async (requestedTeacherUid?: string) => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail && !user) return;
    setSubjectPricesLoading(true);
    try {
      const idToken = user ? await user.getIdToken().catch(() => '') : '';
      const teacherCountryParam = isAdmin ? 'all' : (profile?.assignedCountry || profile?.country || 'all');
      const teachersResponse = await fetch(
        `/api/teachers?country=${encodeURIComponent(teacherCountryParam)}&includeHidden=1`,
        { cache: 'no-store' }
      );
      const teachersData = await teachersResponse.json();
      if (!teachersResponse.ok || !teachersData?.ok || !Array.isArray(teachersData.teachers)) {
        throw new Error(teachersData?.error || 'تعذر تحميل قائمة المعلمين.');
      }
      const teachers = teachersData.teachers as TeacherProfileData[];
      setPricingTeachers(teachers);
      const teacherUid = requestedTeacherUid || selectedPricingTeacherUid || teachers[0]?.uid || '';
      const effectiveUid = (teacherUid && teachers.some((t) => t.uid === teacherUid)) ? teacherUid : (teachers[0]?.uid || '');
      if (!effectiveUid) {
        setSelectedPricingTeacherUid('');
        setSubjectPrices([]);
        setSubjectPricesMessage('لا يوجد معلمون مسجلون لتخصيص أسعار المواد لهم.');
        return;
      }
      setSelectedPricingTeacherUid(effectiveUid);
      const res = await fetch(
        `/api/admin/subject-pricing?adminEmail=${encodeURIComponent(callerEmail)}&teacherUid=${encodeURIComponent(effectiveUid)}`,
        {
          cache: 'no-store',
          headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
        }
      );
      const data = await res.json();
      if (!res.ok || !data?.ok || !Array.isArray(data.prices)) {
        setSubjectPricesMessage(data?.error || 'تعذر تحميل أسعار المواد.');
        return;
      }
      setSubjectPrices(data.prices);
      setSubjectPricesMessage('');
    } catch {
      setSubjectPricesMessage('تعذر الاتصال بالخادم لتحميل أسعار المواد.');
    } finally {
      setSubjectPricesLoading(false);
    }
  }, [user, profile?.email, profile?.assignedCountry, profile?.country, isAdmin, selectedPricingTeacherUid]);

  const saveSubjectPrices = async () => {
    const adminEmail = user?.email || profile?.email || '';
    if ((!adminEmail && !user) || !selectedPricingTeacherUid) return;
    setSubjectPricesSaving(true);
    setSubjectPricesMessage('');
    try {
      const idToken = user ? await user.getIdToken().catch(() => '') : '';
      const res = await fetch('/api/admin/subject-pricing', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          adminEmail,
          teacherUid: selectedPricingTeacherUid,
          prices: subjectPrices,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setSubjectPricesMessage(data?.error || 'تعذر حفظ أسعار المواد.');
        return;
      }
      setSubjectPrices(data.prices);
      setSubjectPricesMessage('تم حفظ أسعار المواد ومستحقات هذا المعلم بنجاح.');
    } catch {
      setSubjectPricesMessage('تعذر الاتصال بالخادم أثناء حفظ الأسعار.');
    } finally {
      setSubjectPricesSaving(false);
    }
  };

  const handleRequestAction = async (reqItem: any, action: 'approve' | 'activate_direct' | 'reject') => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail) return;
    const chosenPlan = selectedReqPlan[reqItem.id] || reqItem.planId || 'term';
    const chosenUid = selectedReqUid[reqItem.id] || reqItem.uid || '';
    try {
      const res = await fetch('/api/admin/subscription-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminEmail: callerEmail,
          requestId: reqItem.id,
          action,
          planId: chosenPlan,
          uid: chosenUid,
          chatId: reqItem.chatId,
          telegramId: reqItem.telegramId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setRequestActionNotice(`⚠️ ${data?.error || 'تعذر تنفيذ الإجراء.'}`);
        setTimeout(() => setRequestActionNotice(''), 6000);
        return;
      }
      if (data.bookingActivated) {
        setRequestActionNotice('✅ تم اعتماد دفع الحصة وتفعيلها وإشعار الطالب والمعلم.');
        fetchAdminBookings();
      } else if (action === 'activate_direct') {
        setRequestActionNotice(
          `✅ تم تفعيل اشتراك الطالب مباشرة بدون كود!${data.sentToTelegram ? ' (تم إشعار الطالب عبر البوت)' : ''}`
        );
      } else if (action === 'approve') {
        setRequestActionNotice(
          `✅ تمت الموافقة وتوليد الكود: ${data.code}${data.sentToTelegram ? ' (تم إرساله للطالب على تيليجرام!)' : ''}`
        );
      } else {
        setRequestActionNotice('تم رفض الطلب.');
      }
      setTimeout(() => setRequestActionNotice(''), 6000);
      fetchSubscriptionRequests();
      fetchActivationCodes();
    } catch {
      setRequestActionNotice('⚠️ حدث خطأ في الاتصال بالخادم.');
    }
  };

  const handleSavePlans = async () => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail) return;
    setSavingPlans(true);
    setPlansSavedMsg('');
    try {
      const res = await fetch('/api/plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminEmail: callerEmail, plans: editablePlans }),
      });
      const data = await res.json();
      if (data?.ok) {
        setPlansSavedMsg('✅ تم حفظ الباقات وتحديث صفحة الاشتراكات بنجاح!');
        setTimeout(() => setPlansSavedMsg(''), 4000);
      }
    } finally {
      setSavingPlans(false);
    }
  };

  const fetchActivationCodes = useCallback(async () => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail) return;
    try {
      const res = await fetch(`/api/admin/activation-codes?adminEmail=${encodeURIComponent(callerEmail)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.codes)) {
        setActivationCodes(data.codes);
      }
    } catch {}
  }, [user?.email, profile?.email]);

  useEffect(() => {
    if (activeTab === 'teachers_mgmt' && (isAdmin || isModerator)) {
      fetchSubjectPrices();
    }
    if (activeTab === 'subscriptions' && isAdmin) {
      fetchActivationCodes();
      fetchSubscriptionRequests();
      fetchEditablePlans();
      fetchAdminBookings();
      fetchTeacherPayouts();
    }
  }, [activeTab, isAdmin, isModerator, fetchActivationCodes, fetchSubscriptionRequests, fetchEditablePlans, fetchAdminBookings, fetchTeacherPayouts, fetchSubjectPrices]);

  const handleGenerateCode = async () => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail) return;
    setCodeError('');
    setGeneratingCode(true);
    try {
      const targetUser = allUsers.find((u) => u.uid === newCodeTargetUid);
      const res = await fetch('/api/admin/activation-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminEmail: callerEmail,
          planId: newCodePlan,
          maxUses: Math.max(1, Number(newCodeMaxUses) || 1),
          note: newCodeNote.trim(),
          targetUid: targetUser?.uid || '',
          targetName: targetUser?.displayName || '',
          createdBy: profile?.displayName || 'المشرف العام',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.code) {
        setCodeError(data?.error || 'تعذر توليد الكود، حاول مرة أخرى.');
        return;
      }
      setActivationCodes((prev) => [data.code, ...prev]);
      setNewCodeNote('');
      setNewCodeTargetUid('');
    } catch {
      setCodeError('حدث خطأ في الاتصال بالخادم أثناء توليد الكود.');
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleToggleCodeActive = async (codeObj: ActivationCode) => {
    const callerEmail = user?.email || profile?.email || '';
    if (!callerEmail) return;
    const nextActive = !codeObj.isActive;
    try {
      const res = await fetch('/api/admin/activation-codes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminEmail: callerEmail,
          code: codeObj.code,
          isActive: nextActive,
        }),
      });
      if (res.ok) {
        setActivationCodes((prev) =>
          prev.map((c) => (c.code === codeObj.code ? { ...c, isActive: nextActive } : c))
        );
      }
    } catch {}
  };

  const ALL_USERS_KEY = 'alhadaf_all_users_v1';

  const loadUsers = useCallback(async () => {
    // 1. Instant: load from localStorage first (0ms)
    try {
      const raw = localStorage.getItem(ALL_USERS_KEY);
      const cachedList: UserProfile[] = raw ? JSON.parse(raw) : [];
      if (cachedList.length > 0) setAllUsers(cachedList);
    } catch {}

    setUsersLoading(true);
    setUsersLoadError('');

    try {
      if (isAdmin) {
        if (!user) throw new Error('تعذر التحقق من جلسة المشرف. سجّل الدخول مرة أخرى.');
        const token = await user.getIdToken();
        const res = await fetch('/api/admin/users', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok || !data?.ok || !Array.isArray(data.users)) {
          throw new Error(data?.error || 'تعذر جلب الحسابات من Firebase.');
        }
        setAllUsers(data.users);
        try { localStorage.setItem(ALL_USERS_KEY, JSON.stringify(data.users)); } catch {}
        return;
      }

      // Moderators can only see profiles available through their client Firestore access.
      if (!db) return;
      const querySnapshot = await getDocs(collection(db, 'users'));
      if (!querySnapshot.empty) {
        const list: UserProfile[] = [];
        querySnapshot.forEach(docSnap => list.push({ ...docSnap.data(), uid: docSnap.id } as UserProfile));
        const teachersResponse = await fetch('/api/teachers?country=all', { cache: 'no-store' });
        const teachersData = await teachersResponse.json();
        const teacherUids = new Set<string>(
          teachersResponse.ok && teachersData?.ok && Array.isArray(teachersData.teachers)
            ? teachersData.teachers.map((teacher: TeacherProfileData) => teacher.uid)
            : []
        );
        const normalizedUsers = list.map((item) => (
          teacherUids.has(item.uid) ||
          String(item.accountType || '').toLowerCase() === 'teacher' ||
          String(item.role || '').toLowerCase() === 'teacher'
        )
          ? { ...item, role: 'teacher' as const, accountType: 'teacher' as const }
          : item
        );
        setAllUsers(normalizedUsers);
        try { localStorage.setItem(ALL_USERS_KEY, JSON.stringify(normalizedUsers)); } catch {}
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'تعذر تحديث الحسابات من Firebase.';
      setUsersLoadError(message);
      console.warn('Admin users refresh failed:', error);
    } finally {
      setUsersLoading(false);
    }
  }, [isAdmin, user]);

  useEffect(() => {
    if (isAdmin || isModerator) loadUsers();
  }, [isAdmin, isModerator, loadUsers]);

  const saveAllUsers = async (list: UserProfile[]) => {
    try {
      localStorage.setItem(ALL_USERS_KEY, JSON.stringify(list));
      list.forEach(u => {
        localStorage.setItem(`alhadaf_user_${u.uid}`, JSON.stringify(u));
      });
      setAllUsers([...list]);
    } catch {}
  };

  const handleAssignModerator = async () => {
    if (!assignModeratorUser) return;
    const targetUser = assignModeratorUser;
    const country = assignedCountryForMod;
    const countryName = ARAB_COUNTRIES.find(c => c.code === country)?.name || country;

    // 1. Close modal and set feedback IMMEDIATELY
    setAssignModeratorUser(null);

    // 2. Update local state and localStorage
    const updated = allUsers.map(u => 
      u.uid === targetUser.uid
        ? { ...u, role: 'moderator' as UserRole, assignedCountry: country }
        : u
    );
    saveAllUsers(updated);
    setUserActionMsg(`✅ تم تعيين ${targetUser.displayName} مشرفاً على ${countryName} بنجاح`);
    setTimeout(() => setUserActionMsg(''), 4000);

    // 3. Persist to Firestore in background
    if (db) {
      try {
        await setDoc(doc(db, 'users', targetUser.uid), {
          role: 'moderator',
          assignedCountry: country,
        }, { merge: true });
      } catch (err) {
        console.warn('Firestore update role error:', err);
      }
    }
  };

  const handleRevokeModerator = async (uid: string) => {
    const updated = allUsers.map(u =>
      u.uid === uid ? { ...u, role: 'student' as UserRole, assignedCountry: undefined } : u
    );
    saveAllUsers(updated);
    setUserActionMsg('تم إلغاء صفة المشرف وتحويل الحساب إلى طالب');
    setTimeout(() => setUserActionMsg(''), 4000);

    if (db) {
      try {
        await setDoc(doc(db, 'users', uid), {
          role: 'student',
          assignedCountry: null as any,
        }, { merge: true });
      } catch (err) {
        console.warn('Firestore revoke role error:', err);
      }
    }
  };

  const handleWarnUser = async (uid: string) => {
    const warnMsg = prompt('اكتب رسالة التنبيه للمستخدم:');
    if (!warnMsg) return;
    const updated = allUsers.map(u =>
      u.uid === uid ? { ...u, status: 'warned' as UserStatus, warnMessage: warnMsg } : u
    );
    saveAllUsers(updated);
    setUserActionMsg('تم إرسال التنبيه للمستخدم');
    setTimeout(() => setUserActionMsg(''), 4000);

    if (db) {
      try {
        await setDoc(doc(db, 'users', uid), {
          status: 'warned',
          warnMessage: warnMsg,
        }, { merge: true });
      } catch (err) {
        console.warn('Firestore warn user error:', err);
      }
    }
  };

  const handleBanUser = async (uid: string, name: string) => {
    if (!confirm(`هل تريد حظر المستخدم "${name}" نهائياً؟`)) return;
    const updated = allUsers.map(u =>
      u.uid === uid ? { ...u, status: 'banned' as UserStatus } : u
    );
    saveAllUsers(updated);
    setUserActionMsg(`تم حظر المستخدم "${name}"`);
    setTimeout(() => setUserActionMsg(''), 4000);

    if (db) {
      try {
        await setDoc(doc(db, 'users', uid), {
          status: 'banned',
        }, { merge: true });
      } catch (err) {
        console.warn('Firestore ban user error:', err);
      }
    }
  };

  const handleUnbanUser = async (uid: string) => {
    const updated = allUsers.map(u =>
      u.uid === uid ? { ...u, status: 'active' as UserStatus, warnMessage: undefined } : u
    );
    saveAllUsers(updated);
    setUserActionMsg('تم إلغاء الحظر وتفعيل الحساب');
    setTimeout(() => setUserActionMsg(''), 4000);

    if (db) {
      try {
        await setDoc(doc(db, 'users', uid), {
          status: 'active',
          warnMessage: null as any,
        }, { merge: true });
      } catch (err) {
        console.warn('Firestore unban user error:', err);
      }
    }
  };

  const handleDeleteUser = async (uid: string, name: string, email?: string) => {
    if (!confirm(`هل تريد حذف المستخدم "${name}" نهائياً؟ لا يمكن التراجع.`)) return;
    const updated = allUsers.filter(u => u.uid !== uid);
    saveAllUsers(updated);
    try { localStorage.removeItem(`alhadaf_user_${uid}`); } catch {}

    let msg = `جاري حذف "${name}"...`;
    setUserActionMsg(msg);

    // 1. Delete immediately from Firebase Authentication via Server Admin API (never wait on client Firestore!)
    try {
      const res = await fetch('/api/admin/delete-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid,
          email: email || '',
          adminEmail: user?.email || profile?.email || '',
        }),
      });
      const data = await res.json();
      if (res.ok && data?.authDeleted) {
        msg = `✅ تم حذف "${name}" نهائياً من الموقع ومن Firebase Authentication.`;
      } else if (data?.needsServiceAccount) {
        msg = `⚠️ تم حذف "${name}" من لوحة الإدارة فقط (مفتاح الخدمة غير مضبوط).`;
      } else {
        msg = `⚠️ ${data?.error || 'تعذر حذف الحساب من Firebase Authentication.'}`;
      }
    } catch {
      msg = `⚠️ حدث خطأ في الاتصال أثناء حذف "${name}" من Firebase.`;
    }

    // 2. Best-effort non-blocking cleanup in client Firestore
    if (db) {
      deleteDoc(doc(db, 'users', uid)).catch(() => {});
    }

    setUserActionMsg(msg);
    setTimeout(() => setUserActionMsg(''), 6000);
  };

  const filteredUsers = allUsers.filter(u => {
    const q = usersSearch.toLowerCase();
    const matchSearch = usersSearch === '' || 
      u.displayName?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.phoneNumber?.toLowerCase().includes(q);
    const matchRole = usersRoleFilter === 'all' || u.role === usersRoleFilter;
    return matchSearch && matchRole;
  });

  const moderators = allUsers.filter(u => u.role === 'moderator');
  // ─────────────────────────────────────────────────────────────────────────

  // Block only if still loading AND admin status not yet determined
  if (authLoading && !isAdmin && !isModerator) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-amber-500 border-t-transparent" />
      </div>
    );
  }

  // Admin / Moderator protection
  if (!authLoading && !isAdmin && !isModerator) {
    return (
      <div className="min-h-screen py-20 flex items-center justify-center bg-slate-50/60 dark:bg-slate-950/40">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center max-w-md mx-4 shadow-xl">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 mb-4">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            منطقة المشرفين فقط
          </h2>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            هذه الصفحة مخصصة لمديري ومشرفي منصة الهَدَّاف التعليمية.
          </p>
          <Link
            href="/auth/login"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white px-6 py-2.5 text-xs font-bold shadow"
          >
            تسجيل الدخول كمشرف
          </Link>
        </div>
      </div>
    );
  }

  // If moderator, lock adminCountry to their assigned country
  const effectiveCountry: CountryCode | 'all' = isModerator && profile?.assignedCountry
    ? profile.assignedCountry
    : adminCountry;

  // Filter lessons & quizzes by effectiveCountry (respects moderator restriction)
  const filteredLessons = lessons.filter(l => {
    if (effectiveCountry === 'all') return true;
    return (l.country || 'sa') === effectiveCountry;
  });

  const filteredQuizzes = quizzes.filter(q => {
    if (effectiveCountry === 'all') return true;
    return (q.country || 'sa') === effectiveCountry;
  });

  const activeCountryInfo = effectiveCountry !== 'all' 
    ? ARAB_COUNTRIES.find(c => c.code === effectiveCountry)
    : null;

  // --- Handlers for Lessons ---
  const handleOpenAddLesson = () => {
    const targetCountry: CountryCode = (isModerator && profile?.assignedCountry) 
      ? profile.assignedCountry 
      : (adminCountry === 'all' ? 'sa' : adminCountry);
    const stages = getStagesForCountry(targetCountry);
    const subjects = getSubjectsForCountry(targetCountry, stages[0]?.id, 1);
    
    const authorEmail = profile?.email || user?.email || 'المشرف';
    const authorName = profile?.displayName || (isModerator ? 'مشرف المنهج' : 'المشرف العام');

    setEditingLesson({
      id: `lesson_${Date.now()}`,
      title: '',
      description: '',
      stage: stages[0]?.id || 'secondary',
      gradeNumber: 1,
      subjectId: subjects[0]?.id || 'physics-sec',
      subjectName: subjects[0]?.name || 'الفيزياء',
      country: targetCountry,
      term: 1,
      unitTitle: 'الوحدة الأولى',
      youtubeUrl: '',
      youtubeId: '',
      thumbnailUrl: '',
      duration: '20 دقيقة',
      pdfUrl: '',
      pdfTitle: '',
      viewsCount: 100,
      likesCount: 15,
      createdBy: authorEmail,
      createdByName: authorName,
      createdAt: new Date().toISOString(),
    });
    setIsLessonModalOpen(true);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLesson || !editingLesson.title) return;

    const ytId = extractYouTubeId(editingLesson.youtubeUrl || '') || editingLesson.youtubeId || 'hHAHtNUyHPM';
    const targetCountry: CountryCode = (isModerator && profile?.assignedCountry)
      ? profile.assignedCountry
      : (editingLesson.country || (adminCountry === 'all' ? 'sa' : adminCountry));
      
    const subObj = getSubjectsForCountry(targetCountry, editingLesson.stage, Number(editingLesson.gradeNumber) || 1).find(s => s.id === editingLesson.subjectId);
    const subjectName = subObj ? subObj.name : (editingLesson.subjectName || 'عام');

    const authorEmail = profile?.email || user?.email || 'المشرف';
    const authorName = profile?.displayName || (isModerator ? 'مشرف المنهج' : 'المشرف العام');

    const fullLesson: Lesson = {
      id: editingLesson.id || `lesson_${Date.now()}`,
      title: editingLesson.title,
      description: editingLesson.description || '',
      stage: editingLesson.stage || 'secondary',
      gradeNumber: Number(editingLesson.gradeNumber) || 1,
      subjectId: editingLesson.subjectId || 'physics-sec',
      subjectName,
      country: targetCountry,
      term: Number(editingLesson.term) as any || 1,
      unitTitle: editingLesson.unitTitle || 'الوحدة الأولى',
      youtubeId: ytId,
      youtubeUrl: editingLesson.youtubeUrl || `https://www.youtube.com/watch?v=${ytId}`,
      thumbnailUrl: editingLesson.thumbnailUrl || `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      duration: editingLesson.duration || '20 دقيقة',
      pdfUrl: editingLesson.pdfUrl,
      pdfTitle: editingLesson.pdfTitle,
      viewsCount: editingLesson.viewsCount || 50,
      likesCount: editingLesson.likesCount || 5,
      createdBy: editingLesson.createdBy || authorEmail,
      createdByName: editingLesson.createdByName || authorName,
      updatedBy: authorEmail,
      updatedByName: authorName,
      createdAt: editingLesson.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const exists = lessons.some(l => l.id === fullLesson.id);
    if (exists) {
      await updateLesson(fullLesson.id, fullLesson);
    } else {
      await addLesson(fullLesson);
    }

    setIsLessonModalOpen(false);
    setEditingLesson(null);
  };

  const handleDeleteLesson = async (id: string) => {
    if (confirm('هل أنت متأكد من حذف هذا الدرس نهائياً من المنصة؟')) {
      await deleteLesson(id);
    }
  };

  // --- Handlers for Cloudinary Uploads ---
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingLesson) return;
    setUploadingPdf(true);
    try {
      const res = await uploadToCloudinary(file, 'alhadaf_summaries');
      setEditingLesson({
        ...editingLesson,
        pdfUrl: res.url,
        pdfTitle: file.name,
      });
    } catch (err) {
      console.error(err);
    } finally {
      setUploadingPdf(false);
    }
  };

  // --- Handlers for YouTube Sync مع نافذة تأكيد OK وحفظ دائم بقاعدة البيانات ---
  const handleSyncYouTube = async () => {
    setSyncing(true);
    setSyncMessage('جاري مزامنة القناة وحفظ الدروس في قاعدة البيانات...');
    try {
      const res = await syncWithYouTube();
      setSyncMessage(res.message);
      setSyncResultModal({
        isOpen: true,
        success: res.success,
        message: res.success 
          ? `${res.message}\n\nتم حفظ وتثبيت كافة الدروس رسمياً في قاعدة بيانات الموقع لجميع الزوار والطلاب بنجاح.`
          : res.message
      });
      // Also trigger browser alert for accessibility
      try {
        if (res.success) {
          window.alert(`🎉 ${res.message}\n\nتم حفظ وتثبيت كافة الدروس رسمياً في قاعدة بيانات الموقع.`);
        } else {
          window.alert(`⚠️ تنبيه: ${res.message}`);
        }
      } catch {}
    } catch (err: any) {
      const errMsg = 'حدث خطأ أثناء الاتصال بقناة اليوتيوب، يرجى إعادة المحاولة لاحقاً.';
      setSyncMessage(errMsg);
      setSyncResultModal({
        isOpen: true,
        success: false,
        message: errMsg
      });
      try { window.alert(errMsg); } catch {}
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="min-h-screen py-10 bg-slate-50/60 dark:bg-slate-950/40">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        {/* Admin Header */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-950 via-primary-950 to-indigo-950 text-white p-6 sm:p-8 shadow-xl mb-8 border border-slate-800">
          <IslamicPattern variant="stars" opacity={0.06} />
          
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 text-gold-400 border border-gold-400/30 px-3 py-0.5 text-xs font-black mb-2">
                <ShieldCheck className="h-4 w-4" />
                <span>لوحة التحكم الرئيسية للمشرف</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black font-heading text-white">
                إدارة منصة الهَدَّاف التعليمية
              </h1>
              <p className="text-xs text-slate-300 mt-1">
                مرحباً بك ({user?.email}) • خيارات النشر والتحكم في وضع المزامنة وإضافة الفيديوهات
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {syncMode === 'auto' && (
                <button
                  onClick={handleSyncYouTube}
                  disabled={syncing}
                  className="flex items-center gap-2 rounded-2xl bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 text-xs font-bold shadow transition-all disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
                  <span>{syncing ? 'جاري المزامنة...' : 'مزامنة فيديوهات YouTube'}</span>
                </button>
              )}

              <button
                onClick={handleOpenAddLesson}
                className="flex items-center gap-2 rounded-2xl bg-gold-500 hover:bg-gold-600 text-slate-950 px-5 py-2.5 text-xs font-black shadow-lg hover:shadow-gold-500/20 transition-all scale-105"
              >
                <Plus className="h-4.5 w-4.5" />
                <span>إضافة درس وتخصيص فيديو احترافي</span>
              </button>
            </div>
          </div>
        </div>

        {/* 🎛️ SYNC MODE TOGGLE CARD (التبديل بين المزامنة التلقائية والوضع اليدوي) */}
        <div className="mb-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                <Sliders className="h-4.5 w-4.5 text-primary-600 dark:text-gold-400" />
                <span>وضع إضافة ونشر الفيديوهات على المنصة:</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                اختر طريقة جلب وتعيين فيديوهات الدروس للمناهج والدول.
              </p>
            </div>

            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl shrink-0">
              <button
                onClick={() => setSyncMode('manual')}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
                  syncMode === 'manual'
                    ? 'bg-amber-500 text-slate-950 shadow font-black'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                <Link2 className="h-4 w-4" />
                <span>✍️ الوضع اليدوي وتخصيص الفيديوهات (موصى به)</span>
              </button>

              <button
                onClick={() => setSyncMode('auto')}
                className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all ${
                  syncMode === 'auto'
                    ? 'bg-primary-600 text-white shadow font-black'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                <RefreshCw className="h-4 w-4" />
                <span>⚡ المزامنة التلقائية لقناة YouTube</span>
              </button>
            </div>
          </div>

          {syncMode === 'manual' ? (
            <div className="mt-4 flex items-center gap-2 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3.5 text-xs font-bold text-amber-800 dark:text-amber-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-600" />
              <span>الوضع اليدوي مفعّل: تتيح لك شاشة الإضافة الاحترافية وضع روابط الفيديوهات مباشرة للمناهج والدول والمراحل والمواد بكل حرية ودقة.</span>
            </div>
          ) : (
            <div className="mt-4 flex items-center gap-2 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 p-3.5 text-xs font-bold text-blue-800 dark:text-blue-200">
              <RefreshCw className="h-4 w-4 shrink-0 text-blue-600" />
              <span>وضع المزامنة التلقائية مفعّل: يتم سحب وتصنيف فيديوهات قناة YouTube تلقائياً بحسب العناوين.</span>
            </div>
          )}
        </div>

        {/* Sync Message Alert */}
        {syncMessage && (
          <div className="mb-6 flex items-center gap-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-4 text-xs font-bold text-emerald-800 dark:text-emerald-200 animate-fade-in">
            <Check className="h-4 w-4 shrink-0" />
            <span>{syncMessage}</span>
          </div>
        )}

        {/* 🌍 COUNTRY ISOLATION SWITCHER (فصل وإدارة المناهج حسب الدولة) */}
        <div className="mb-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-xs font-black text-slate-700 dark:text-slate-200">
              <Globe2 className="h-4 w-4 text-primary-600 dark:text-gold-400" />
              <span>تخصيص لوحة التحكم حسب المنهج والدولة:</span>
            </div>
            {activeCountryInfo && (
              <span className="text-xs font-bold text-primary-600 dark:text-gold-400">
                يتم عرض بيانات: {activeCountryInfo.flag} {activeCountryInfo.name}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setAdminCountry('all')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                adminCountry === 'all'
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
              }`}
            >
              <span>🌐 كافة الدول والمناهج ({lessons.length})</span>
            </button>
            {ARAB_COUNTRIES.map((c) => {
              const cCount = lessons.filter(l => (l.country || 'sa') === c.code).length;
              return (
                <button
                  key={c.code}
                  onClick={() => setAdminCountry(c.code)}
                  className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                    adminCountry === c.code
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  <span className="text-sm">{c.flag}</span>
                  <span>{c.name.replace('المملكة العربية ', '').replace('جمهورية ', '').replace('دولة ', '').replace('سلطنة ', '')} ({cCount})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex rounded-2xl bg-white dark:bg-slate-900 p-1.5 border border-slate-200/80 dark:border-slate-800 mb-6 shadow-sm overflow-x-auto gap-1">
          {[
            { id: 'overview', label: 'الرؤية الشاملة', icon: TrendingUp, adminOnly: false },
            { id: 'lessons', label: `الدروس والفيديوهات (${filteredLessons.length})`, icon: Video, adminOnly: false },
            { id: 'live_classes', label: 'الحصص المباشرة والصفوف', icon: Radio, adminOnly: false },
            { id: 'quizzes', label: `الاختبارات (${filteredQuizzes.length})`, icon: HelpCircle, adminOnly: false },
            { id: 'youtube', label: 'YouTube', icon: RefreshCw, adminOnly: true },
            { id: 'teachers_mgmt', label: `إدارة المعلمين والتسعير (${pricingTeachers.length})`, icon: BookOpen, adminOnly: false },
            { id: 'subscriptions', label: 'الاشتراكات والأكواد', icon: KeyRound, adminOnly: true },
            { id: 'users', label: `المستخدمون والمشرفون (${allUsers.length})`, icon: Users, adminOnly: true },
          ].filter(t => !t.adminOnly || isAdmin).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex-1 flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                activeTab === tab.id
                  ? tab.id === 'users'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-primary-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <tab.icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* --- TAB 1: OVERVIEW & STATS --- */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600">
                    <Video className="h-6 w-6" />
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                    {adminCountry === 'all' ? 'الكل' : activeCountryInfo?.flag}
                  </span>
                </div>
                <div className="text-3xl font-black text-slate-900 dark:text-white font-heading">
                  {filteredLessons.length}
                </div>
                <div className="text-xs font-bold text-slate-500 mt-1">
                  الدروس المرفوعة {adminCountry !== 'all' ? `لـ ${activeCountryInfo?.name}` : 'كلياً'}
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 dark:bg-amber-950/60 text-amber-600">
                    <HelpCircle className="h-6 w-6" />
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                    {adminCountry === 'all' ? 'الكل' : activeCountryInfo?.flag}
                  </span>
                </div>
                <div className="text-3xl font-black text-slate-900 dark:text-white font-heading">
                  {filteredQuizzes.length}
                </div>
                <div className="text-xs font-bold text-slate-500 mt-1">
                  الاختبارات التفاعلية المخصصة
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600">
                    <FileText className="h-6 w-6" />
                  </div>
                  <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full">PDF</span>
                </div>
                <div className="text-3xl font-black text-slate-900 dark:text-white font-heading">
                  {filteredLessons.filter(l => l.pdfUrl || l.pdfTitle).length}
                </div>
                <div className="text-xs font-bold text-slate-500 mt-1">
                  المذكرات والملخصات المرفوقة
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-purple-50 dark:bg-purple-950/60 text-purple-600">
                    <Eye className="h-6 w-6" />
                  </div>
                  <span className="text-[10px] font-bold text-purple-600 bg-purple-50 dark:bg-purple-950/60 px-2 py-0.5 rounded-full">مشاهدات</span>
                </div>
                <div className="text-3xl font-black text-slate-900 dark:text-white font-heading">
                  {filteredLessons.reduce((acc, curr) => acc + (curr.viewsCount || 0), 0).toLocaleString('ar-EG')}
                </div>
                <div className="text-xs font-bold text-slate-500 mt-1">
                  مجموع المشاهدات للدروس
                </div>
              </div>
            </div>
          </div>
        )}

        {/* --- TAB 2: LESSONS MANAGEMENT --- */}
        {activeTab === 'lessons' && (
          <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  قائمة الدروس والمقررات ({filteredLessons.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  إدارة، تعديل، أو إضافة شروحات وفيديوهات جديدة {adminCountry !== 'all' ? `لمنهج ${activeCountryInfo?.name}` : ''}
                </p>
              </div>

              <button
                onClick={handleOpenAddLesson}
                className="flex items-center gap-1.5 rounded-xl bg-gold-500 hover:bg-gold-600 text-slate-950 font-black px-4 py-2 text-xs shadow"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة وتخصيص فيديو لدرس</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 font-bold">
                    <th className="py-3 px-2">عنوان الدرس والفيديو</th>
                    <th className="py-3 px-2">الدولة / المنهج</th>
                    <th className="py-3 px-2">المرحلة والصف</th>
                    <th className="py-3 px-2">المادة</th>
                    <th className="py-3 px-2">رابط YouTube</th>
                    <th className="py-3 px-2 text-left">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                  {filteredLessons.map((lesson) => {
                    const cInfo = ARAB_COUNTRIES.find(c => c.code === (lesson.country || 'sa'));
                    return (
                      <tr key={lesson.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-2 font-bold text-slate-800 dark:text-slate-100 max-w-xs truncate">
                          {lesson.title}
                        </td>
                        <td className="py-3.5 px-2 font-bold">
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px]">
                            <span>{cInfo?.flag || '🇸🇦'}</span>
                            <span>{cInfo?.name.replace('المملكة العربية ', '').replace('جمهورية ', '') || 'السعودية'}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-2 text-slate-500">
                          {lesson.stage === 'elementary' ? 'الابتدائي' : lesson.stage === 'middle' ? 'الإعدادي/المتوسط' : 'الثانوي'} • الصف {lesson.gradeNumber}
                        </td>
                        <td className="py-3.5 px-2">
                          <span className="rounded-md bg-primary-50 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-primary-600 dark:text-gold-400">
                            {lesson.subjectName}
                          </span>
                        </td>
                        <td className="py-3.5 px-2 text-slate-500">
                          {lesson.youtubeId ? (
                            <a 
                              href={lesson.youtubeUrl || `https://www.youtube.com/watch?v=${lesson.youtubeId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-red-600 font-bold flex items-center gap-1 hover:underline"
                            >
                              <Video className="h-3.5 w-3.5" /> مشاهدة
                            </a>
                          ) : (
                            <span className="text-slate-400">غير مرتبط</span>
                          )}
                        </td>
                        <td className="py-3.5 px-2 text-left">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              onClick={() => { setEditingLesson(lesson); setIsLessonModalOpen(true); }}
                              className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800"
                              title="تعديل"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteLesson(lesson.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800"
                              title="حذف"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* --- TAB 3: QUIZZES MANAGEMENT --- */}
        {activeTab === 'quizzes' && (
          <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  إدارة بنك الاختبارات ({filteredQuizzes.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  إدارة الاختبارات والأسئلة التقييمية {adminCountry !== 'all' ? `لمنهج ${activeCountryInfo?.name}` : ''}
                </p>
              </div>

              <Link
                href="/quizzes"
                className="flex items-center gap-1.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-bold px-4 py-2 text-xs shadow"
              >
                <Plus className="h-4 w-4" />
                <span>إضافة اختبار وتحديد الأسئلة</span>
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredQuizzes.map((quiz) => {
                const cInfo = ARAB_COUNTRIES.find(c => c.code === (quiz.country || 'sa'));
                return (
                  <div key={quiz.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm">{cInfo?.flag || '🇸🇦'}</span>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white">{quiz.title}</h4>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {quiz.questions?.length || 0} أسئلة • المدة: {quiz.durationMinutes || 15} دقيقة
                      </p>
                    </div>

                    <Link href={`/quizzes/${quiz.id}`} className="text-xs font-bold text-primary-600 dark:text-gold-400 hover:underline">
                      معاينة الاختبار
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* --- TAB 4: YOUTUBE SYNC & MODE --- */}
        {activeTab === 'youtube' && (
          <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm space-y-6">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Video className="h-5 w-5 text-red-600" />
                <span>مزامنة قناة YouTube الرسمية</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                سحب وتصنيف الفيديوهات بحسب عناوين الشروحات والدول والمناهج.
              </p>
            </div>

            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">معرف القناة (Channel ID):</h4>
                <p className="text-xs text-slate-500 font-mono">UCb9BGNPlPd2dzg9lJsIaFYQ</p>
              </div>
              <a
                href="https://www.youtube.com/channel/UCb9BGNPlPd2dzg9lJsIaFYQ"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-bold text-red-600 hover:underline flex items-center gap-1"
              >
                <span>فتح القناة على YouTube</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {syncMessage && (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2.5 animate-fade-in shadow-xs">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="leading-relaxed">{syncMessage}</span>
              </div>
            )}

            <button
              onClick={handleSyncYouTube}
              disabled={syncing}
              className="flex items-center gap-2 rounded-xl bg-red-600 hover:bg-red-700 text-white px-6 py-3 text-xs font-bold shadow transition-all disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'جاري فحص ومزامنة الفيديوهات وقوائم التشغيل...' : 'بدء المزامنة وحفظ التحديثات الآن'}</span>
            </button>
          </div>
        )}

        {activeTab === 'teachers_mgmt' && (isAdmin || isModerator) && (
          <div className="space-y-6">
            {teacherMgmtNotice && (
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {teacherMgmtNotice}
              </div>
            )}

            {/* 1. Full Teacher Pages Management */}
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">
                    إدارة صفحات المعلمين والتحكم في الظهور للطلاب
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    يمكنك تعديل بيانات أي معلم، حذف صفحته، أو تحديد من يراها ومن تُخفى عنه من الطلاب، وتُحدّث التعديلات فوراً.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchSubjectPrices()}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  تحديث القائمة
                </button>
              </div>

              {pricingTeachers.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">لا يوجد معلمون مسجلون حالياً.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-right text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-bold">المعلم</th>
                        <th className="px-4 py-3 font-bold">المواد</th>
                        <th className="px-4 py-3 font-bold">حالة الظهور للطلاب</th>
                        <th className="px-4 py-3 font-bold">خيار جميع المواد</th>
                        <th className="px-4 py-3 font-bold">الإجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pricingTeachers.map((teacher) => {
                        const visMode = teacher.visibilityMode || 'all';
                        return (
                          <tr key={teacher.uid}>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2.5">
                                <div className="h-9 w-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black overflow-hidden shrink-0">
                                  {teacher.photoURL ? (
                                    <img src={teacher.photoURL} alt={teacher.displayName} className="h-full w-full object-cover" />
                                  ) : (
                                    teacher.displayName.charAt(0)
                                  )}
                                </div>
                                <div>
                                  <p className="font-black text-slate-900 dark:text-white">أ/ {teacher.displayName}</p>
                                  <p className="text-[11px] text-slate-500">خبرة {teacher.experienceYears} سنوات</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300 max-w-xs">
                              {(teacher.subjects || []).join('، ') || '—'}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-black ${
                                visMode === 'hidden'
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                                  : visMode === 'selected'
                                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-gold-400'
                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                              }`}>
                                {visMode === 'hidden'
                                  ? 'مخفي عن الجميع'
                                  : visMode === 'selected'
                                    ? `لطلاب محددين (${(teacher.visibleToStudentIds || []).length})`
                                    : (teacher.hiddenFromStudentIds || []).length > 0
                                      ? `ظاهر (ما عدا ${teacher.hiddenFromStudentIds?.length})`
                                      : 'ظاهر لجميع الطلاب'}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={async () => {
                                  const callerEmail = user?.email || profile?.email || '';
                                  const idToken = user ? await user.getIdToken().catch(() => '') : '';
                                  const nextVal = !teacher.enableAllSubjectsPricing;
                                  const res = await fetch('/api/teachers', {
                                    method: 'PATCH',
                                    headers: {
                                      'Content-Type': 'application/json',
                                      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
                                    },
                                    body: JSON.stringify({
                                      adminEmail: callerEmail,
                                      uid: teacher.uid,
                                      enableAllSubjectsPricing: nextVal,
                                    }),
                                  });
                                  const d = await res.json();
                                  if (d?.ok) {
                                    setTeacherMgmtNotice(`✅ تم ${nextVal ? 'تفعيل' : 'إلغاء'} خيار «جميع المواد» للمعلم أ/ ${teacher.displayName}`);
                                    await fetchSubjectPrices(teacher.uid);
                                  }
                                }}
                                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border ${
                                  teacher.enableAllSubjectsPricing
                                    ? 'bg-primary-600 text-white border-primary-600'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {teacher.enableAllSubjectsPricing ? 'مفعّل ✓' : 'تفعيل جميع المواد'}
                              </button>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedPricingTeacherUid(teacher.uid);
                                    void fetchSubjectPrices(teacher.uid);
                                  }}
                                  className="rounded-lg bg-primary-50 dark:bg-primary-950/40 text-primary-600 dark:text-gold-400 px-2.5 py-1.5 text-[11px] font-bold"
                                >
                                  تسعير المواد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTeacher(teacher);
                                    setTeacherEditForm({
                                      displayName: teacher.displayName || '',
                                      bio: teacher.bio || '',
                                      experienceYears: teacher.experienceYears || 1,
                                      subjectsText: (teacher.subjects || []).join('، '),
                                      payoutMethod: teacher.payoutMethod || 'stcpay',
                                      payoutAccount: teacher.payoutAccount || '',
                                      payoutHolderName: teacher.payoutHolderName || '',
                                    });
                                  }}
                                  className="rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 text-[11px] font-bold"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVisibilityTeacher(teacher);
                                    setVisibilityModeInput(teacher.visibilityMode || 'all');
                                    setVisibleStudentIdsInput(teacher.visibleToStudentIds || []);
                                    setHiddenStudentIdsInput(teacher.hiddenFromStudentIds || []);
                                  }}
                                  className="rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-gold-400 px-2.5 py-1.5 text-[11px] font-bold"
                                >
                                  الظهور
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!window.confirm(`هل أنت متأكد من حذف صفحة المعلم أ/ ${teacher.displayName} نهائياً؟`)) return;
                                    const callerEmail = user?.email || profile?.email || '';
                                    const idToken = user ? await user.getIdToken().catch(() => '') : '';
                                    const res = await fetch(
                                      `/api/teachers?uid=${encodeURIComponent(teacher.uid)}&adminEmail=${encodeURIComponent(callerEmail)}`,
                                      {
                                        method: 'DELETE',
                                        headers: idToken ? { Authorization: `Bearer ${idToken}` } : {},
                                      }
                                    );
                                    const d = await res.json();
                                    if (d?.ok) {
                                      setTeacherMgmtNotice(`🗑️ تم حذف صفحة المعلم أ/ ${teacher.displayName} بنجاح.`);
                                      await fetchSubjectPrices();
                                    } else {
                                      setTeacherMgmtNotice(d?.error || 'تعذر حذف صفحة المعلم.');
                                    }
                                  }}
                                  className="rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 px-2.5 py-1.5 text-[11px] font-bold"
                                >
                                  حذف
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* 2. Teacher Subject & All-Subjects Pricing */}
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">
                    تسعير الحصص للمعلم (مواد محددة أو جميع المواد)
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    اختر المعلم لتحديد سعر الطالب ومستحق المعلم لكل مادة (أو خيار «جميع المواد» بعد تفعيله). يظهر السعر المحدد لكل طرف بدون تداخل.
                  </p>
                  <label className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                    المعلم:
                    <select
                      value={selectedPricingTeacherUid}
                      onChange={(event) => {
                        setSelectedPricingTeacherUid(event.target.value);
                        void fetchSubjectPrices(event.target.value);
                      }}
                      disabled={subjectPricesLoading || pricingTeachers.length === 0}
                      className="min-w-60 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-slate-900 dark:text-white"
                    >
                      {pricingTeachers.length === 0 && <option value="">لا يوجد معلمون مسجلون</option>}
                      {pricingTeachers.map((teacher) => (
                        <option key={teacher.uid} value={teacher.uid}>{teacher.displayName}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={saveSubjectPrices}
                  disabled={subjectPricesSaving || subjectPricesLoading || !selectedPricingTeacherUid || subjectPrices.length === 0}
                  className="rounded-xl bg-primary-600 px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {subjectPricesSaving ? 'جارٍ حفظ الأسعار...' : 'حفظ أسعار المواد'}
                </button>
              </div>

              {subjectPricesMessage && (
                <p className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800 p-3 text-xs font-bold text-slate-700 dark:text-slate-200">
                  {subjectPricesMessage}
                </p>
              )}

              {subjectPricesLoading ? (
                <p className="py-12 text-center text-sm text-slate-500">جارٍ تحميل المواد والأسعار...</p>
              ) : (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full min-w-[760px] text-right text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-bold">المادة</th>
                        <th className="px-4 py-3 font-bold">السعر للطالب (ر.س / ج.م)</th>
                        <th className="px-4 py-3 font-bold">مستحق المعلم (ر.س / ج.م)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {subjectPrices.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="px-4 py-8 text-center text-slate-500">
                            اختر معلمًا لديه مواد مسجلة لتعديل أسعارها.
                          </td>
                        </tr>
                      ) : subjectPrices.map((price, index) => (
                        <tr key={price.subject}>
                          <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                            {price.subject}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <label className="sr-only" htmlFor={`student-sar-${index}`}>سعر الطالب بالريال</label>
                              <input
                                id={`student-sar-${index}`}
                                type="number"
                                min="0"
                                step="1"
                                value={price.priceSAR}
                                onChange={(e) => setSubjectPrices((current) => current.map((item, i) =>
                                  i === index ? { ...item, priceSAR: Number(e.target.value) } : item
                                ))}
                                className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                              />
                              <span>ر.س</span>
                              <label className="sr-only" htmlFor={`student-egp-${index}`}>سعر الطالب بالجنيه</label>
                              <input
                                id={`student-egp-${index}`}
                                type="number"
                                min="0"
                                step="1"
                                value={price.priceEGP}
                                onChange={(e) => setSubjectPrices((current) => current.map((item, i) =>
                                  i === index ? { ...item, priceEGP: Number(e.target.value) } : item
                                ))}
                                className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5"
                              />
                              <span>ج.م</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <label className="sr-only" htmlFor={`teacher-sar-${index}`}>مستحق المعلم بالريال</label>
                              <input
                                id={`teacher-sar-${index}`}
                                type="number"
                                min="0"
                                step="1"
                                value={price.teacherPayoutSAR}
                                onChange={(e) => setSubjectPrices((current) => current.map((item, i) =>
                                  i === index ? { ...item, teacherPayoutSAR: Number(e.target.value) } : item
                                ))}
                                className="w-24 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-slate-800 px-2 py-1.5"
                              />
                              <span>ر.س</span>
                              <label className="sr-only" htmlFor={`teacher-egp-${index}`}>مستحق المعلم بالجنيه</label>
                              <input
                                id={`teacher-egp-${index}`}
                                type="number"
                                min="0"
                                step="1"
                                value={price.teacherPayoutEGP}
                                onChange={(e) => setSubjectPrices((current) => current.map((item, i) =>
                                  i === index ? { ...item, teacherPayoutEGP: Number(e.target.value) } : item
                                ))}
                                className="w-24 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-slate-800 px-2 py-1.5"
                              />
                              <span>ج.م</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Edit Teacher Modal */}
            {editingTeacher && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
                <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 my-8">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      تعديل صفحة المعلم: أ/ {editingTeacher.displayName}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setEditingTeacher(null)}
                      className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">الاسم:</label>
                      <input
                        type="text"
                        value={teacherEditForm.displayName}
                        onChange={(e) => setTeacherEditForm((p) => ({ ...p, displayName: e.target.value }))}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">سنوات الخبرة:</label>
                      <input
                        type="number"
                        min={1}
                        value={teacherEditForm.experienceYears}
                        onChange={(e) => setTeacherEditForm((p) => ({ ...p, experienceYears: Number(e.target.value) || 1 }))}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">المواد (افصل بينها بفاصلة):</label>
                      <input
                        type="text"
                        value={teacherEditForm.subjectsText}
                        onChange={(e) => setTeacherEditForm((p) => ({ ...p, subjectsText: e.target.value }))}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">النبذة التعريفية:</label>
                      <textarea
                        rows={3}
                        value={teacherEditForm.bio}
                        onChange={(e) => setTeacherEditForm((p) => ({ ...p, bio: e.target.value }))}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">وسيلة الاستلام:</label>
                        <select
                          value={teacherEditForm.payoutMethod}
                          onChange={(e) => setTeacherEditForm((p) => ({ ...p, payoutMethod: e.target.value }))}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 font-bold"
                        >
                          <option value="stcpay">STC Pay</option>
                          <option value="bank_sa">تحويل بنكي (آيبان)</option>
                          <option value="vodafone_cash">فودافون كاش</option>
                          <option value="wepay">WE Pay</option>
                          <option value="instapay">إنستاباي</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">رقم الحساب / المحفظة:</label>
                        <input
                          type="text"
                          value={teacherEditForm.payoutAccount}
                          onChange={(e) => setTeacherEditForm((p) => ({ ...p, payoutAccount: e.target.value }))}
                          dir="ltr"
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5"
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={savingTeacherEdit}
                    onClick={async () => {
                      setSavingTeacherEdit(true);
                      try {
                        const callerEmail = user?.email || profile?.email || '';
                        const idToken = user ? await user.getIdToken().catch(() => '') : '';
                        const subjects = teacherEditForm.subjectsText.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
                        const res = await fetch('/api/teachers', {
                          method: 'PATCH',
                          headers: {
                            'Content-Type': 'application/json',
                            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
                          },
                          body: JSON.stringify({
                            adminEmail: callerEmail,
                            uid: editingTeacher.uid,
                            displayName: teacherEditForm.displayName,
                            bio: teacherEditForm.bio,
                            experienceYears: teacherEditForm.experienceYears,
                            subjects,
                            payoutMethod: teacherEditForm.payoutMethod,
                            payoutAccount: teacherEditForm.payoutAccount,
                            payoutHolderName: teacherEditForm.payoutHolderName,
                          }),
                        });
                        const d = await res.json();
                        if (d?.ok) {
                          setTeacherMgmtNotice(`✅ تم حفظ تعديلات أ/ ${teacherEditForm.displayName} وتحديث صفحته فوراً.`);
                          setEditingTeacher(null);
                          await fetchSubjectPrices(editingTeacher.uid);
                        } else {
                          setTeacherMgmtNotice(d?.error || 'تعذر حفظ التعديلات.');
                        }
                      } finally {
                        setSavingTeacherEdit(false);
                      }
                    }}
                    className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-3 text-xs font-black shadow"
                  >
                    {savingTeacherEdit ? 'جارٍ الحفظ...' : 'حفظ التعديلات فوراً'}
                  </button>
                </div>
              </div>
            )}

            {/* Visibility Control Modal */}
            {visibilityTeacher && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
                <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 my-8">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      التحكم في ظهور صفحة أ/ {visibilityTeacher.displayName} للطلاب
                    </h3>
                    <button
                      type="button"
                      onClick={() => setVisibilityTeacher(null)}
                      className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="space-y-3 text-xs">
                    <label className="block font-bold text-slate-700 dark:text-slate-300">نطاق الظهور:</label>
                    <select
                      value={visibilityModeInput}
                      onChange={(e) => setVisibilityModeInput(e.target.value as 'all' | 'selected' | 'hidden')}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 font-bold"
                    >
                      <option value="all">ظاهر لجميع طلاب المنهج (مع إمكانية الاستثناء)</option>
                      <option value="selected">ظاهر لطلاب محددين فقط</option>
                      <option value="hidden">مخفي عن جميع الطلاب</option>
                    </select>

                    {visibilityModeInput !== 'hidden' && (
                      <div className="space-y-2">
                        <label className="block font-bold text-slate-700 dark:text-slate-300">
                          {visibilityModeInput === 'selected'
                            ? 'اختر الطلاب المسموح لهم برؤية المعلم:'
                            : 'اختر الطلاب المخفي عنهم هذا المعلم (اختياري):'}
                        </label>
                        <div className="max-h-52 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5">
                          {allUsers.filter((u) => u.role === 'student').length === 0 ? (
                            <p className="text-slate-400 text-center py-4">لا توجد قائمة طلاب محملة بعد (افتح تبويب المستخدمين أو أعد المحاولة).</p>
                          ) : (
                            allUsers.filter((u) => u.role === 'student').map((student) => {
                              const list = visibilityModeInput === 'selected' ? visibleStudentIdsInput : hiddenStudentIdsInput;
                              const checked = list.includes(student.uid);
                              return (
                                <label key={student.uid} className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => {
                                      if (visibilityModeInput === 'selected') {
                                        setVisibleStudentIdsInput((prev) =>
                                          checked ? prev.filter((id) => id !== student.uid) : [...prev, student.uid]
                                        );
                                      } else {
                                        setHiddenStudentIdsInput((prev) =>
                                          checked ? prev.filter((id) => id !== student.uid) : [...prev, student.uid]
                                        );
                                      }
                                    }}
                                  />
                                  <span className="font-bold text-slate-800 dark:text-slate-200">{student.displayName}</span>
                                  <span className="text-[10px] text-slate-400 mr-auto">{student.phoneNumber || student.email}</span>
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={savingVisibility}
                    onClick={async () => {
                      setSavingVisibility(true);
                      try {
                        const callerEmail = user?.email || profile?.email || '';
                        const idToken = user ? await user.getIdToken().catch(() => '') : '';
                        const res = await fetch('/api/teachers', {
                          method: 'PATCH',
                          headers: {
                            'Content-Type': 'application/json',
                            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
                          },
                          body: JSON.stringify({
                            adminEmail: callerEmail,
                            uid: visibilityTeacher.uid,
                            visibilityMode: visibilityModeInput,
                            visibleToStudentIds: visibleStudentIdsInput,
                            hiddenFromStudentIds: hiddenStudentIdsInput,
                          }),
                        });
                        const d = await res.json();
                        if (d?.ok) {
                          setTeacherMgmtNotice(`✅ تم تحديث صلاحيات ظهور أ/ ${visibilityTeacher.displayName} للطلاب.`);
                          setVisibilityTeacher(null);
                          await fetchSubjectPrices(visibilityTeacher.uid);
                        } else {
                          setTeacherMgmtNotice(d?.error || 'تعذر حفظ إعدادات الظهور.');
                        }
                      } finally {
                        setSavingVisibility(false);
                      }
                    }}
                    className="w-full rounded-xl bg-primary-600 hover:bg-primary-700 text-white py-3 text-xs font-black shadow"
                  >
                    {savingVisibility ? 'جارٍ الحفظ...' : 'حفظ إعدادات الظهور'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── TAB 5.5: SUBSCRIPTIONS & ACTIVATION CODES ─── */}
        {activeTab === 'subscriptions' && isAdmin && (
          <div className="space-y-6">
            {/* 0. Teacher Session Bookings Awaiting Payment / Confirmation */}
            {adminBookings.length > 0 && (
              <div className="rounded-3xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
                <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <Calendar className="h-5 w-5 text-emerald-500" />
                      <span>حجوزات الحصص الخاصة مع المعلمين ({adminBookings.length})</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      بعد موافقة المعلم وتحويل الطالب الرسوم، فعّل الحجز ليتمكن الطالب من التواصل مع المعلم.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-bold">الطالب</th>
                        <th className="px-4 py-3 font-bold">المعلم والمادة</th>
                        <th className="px-4 py-3 font-bold">الموعد</th>
                        <th className="px-4 py-3 font-bold">الحالة</th>
                        <th className="px-4 py-3 font-bold">إجراء</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {adminBookings.map((b) => (
                        <tr key={b.id}>
                          <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{b.studentName}</td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-primary-600 dark:text-gold-400">أ/ {b.teacherName}</p>
                            <p className="text-[11px] text-slate-500">{b.subject} ({b.priceSAR} ر.س)</p>
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {b.scheduledAt ? new Date(b.scheduledAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                              b.status === 'active_paid'
                                ? 'bg-emerald-100 text-emerald-700'
                                : b.status === 'approved_awaiting_payment'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-slate-100 text-slate-600'
                            }`}>
                              {b.status === 'active_paid' ? 'مفعّل ومدفوع' : b.status === 'approved_awaiting_payment' ? 'بانتظار الدفع' : b.status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {b.status === 'approved_awaiting_payment' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const callerEmail = user?.email || profile?.email || '';
                                  const res = await fetch('/api/bookings', {
                                    method: 'PATCH',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                      adminEmail: callerEmail,
                                      bookingId: b.id,
                                      action: 'activate_payment',
                                    }),
                                  });
                                  const d = await res.json();
                                  if (d?.ok) {
                                    setRequestActionNotice('✅ تم تفعيل حجز الحصة وإشعار الطالب والمعلم عبر المنصة وتيليجرام!');
                                    fetchAdminBookings();
                                  }
                                }}
                                className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-[11px] font-bold"
                              >
                                تفعيل الحجز بعد الدفع
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 0.5 Teacher Earnings & Payouts (Per-Session / Monthly) */}
            {teacherSummaries.length > 0 && (
              <div className="rounded-3xl border border-amber-200 dark:border-amber-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
                <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      💰 مستحقات المعلمين وصرف الأرباح (بالحصة / الدفع الشهري)
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      يُحسب إجمالي أجر المعلم تلقائياً من الحصص المدفوعة مع عرض وسيلة الاستلام المسجلة.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-bold">المعلم</th>
                        <th className="px-4 py-3 font-bold">الحصص / المكتسب</th>
                        <th className="px-4 py-3 font-bold">المتبقي للصرف</th>
                        <th className="px-4 py-3 font-bold">إجراء الصرف</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {teacherSummaries.map((t) => (
                        <tr key={t.uid}>
                          <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">أ/ {t.displayName}</td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-emerald-600">{t.paidSessionsCount} حصة مدفوعة</p>
                            <p className="text-[11px] text-slate-500">{t.totalEarnedSAR} ر.س / {t.totalEarnedEGP} ج.م</p>
                          </td>
                          <td className="px-4 py-3 font-black text-[#F57005]">
                            {t.remainingSAR} ر.س / {t.remainingEGP} ج.م
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => {
                                setActivePayoutTeacher(t);
                                setModalPayoutMode('per_session');
                                setModalAmountSAR(String(t.remainingSAR || 0));
                                setModalAmountEGP(String(t.remainingEGP || 0));
                                setModalPayoutNote('');
                                setCopiedPayoutAcc(false);
                              }}
                              className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold shadow-xs"
                            >
                              عرض حساب الصرف وتحويل الأرباح
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Payout Modal showing Teacher's Account & Transfer Confirmation */}
            {activePayoutTeacher && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
                <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                    <h3 className="text-base font-black text-slate-900 dark:text-white">
                      حساب استلام أ/ {activePayoutTeacher.displayName}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActivePayoutTeacher(null)}
                      className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="rounded-2xl border border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-950/30 p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-bold">وسيلة الاستلام:</span>
                      <span className="font-black text-primary-700 dark:text-gold-400">
                        {activePayoutTeacher.payoutMethod || 'لم يحدد المعلم وسيلة بعد'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 font-bold">اسم صاحب الحساب:</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {activePayoutTeacher.payoutHolderName || activePayoutTeacher.displayName}
                      </span>
                    </div>
                    <div className="pt-1 border-t border-primary-200/60 dark:border-primary-800/40 flex items-center justify-between gap-2">
                      <span className="font-mono font-black text-sm text-slate-900 dark:text-white" dir="ltr">
                        {activePayoutTeacher.payoutAccount || 'لا يوجد رقم مسجل'}
                      </span>
                      {activePayoutTeacher.payoutAccount && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(activePayoutTeacher.payoutAccount);
                            setCopiedPayoutAcc(true);
                            setTimeout(() => setCopiedPayoutAcc(false), 2000);
                          }}
                          className="rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-primary-600"
                        >
                          {copiedPayoutAcc ? 'تم النسخ ✓' : 'نسخ الحساب'}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">نوع الصرف:</label>
                      <select
                        value={modalPayoutMode}
                        onChange={(e) => setModalPayoutMode(e.target.value as 'per_session' | 'monthly')}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 font-bold"
                      >
                        <option value="per_session">صرف أجر حصة</option>
                        <option value="monthly">تسوية شهرية</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">المبلغ (ر.س):</label>
                        <input
                          type="number"
                          value={modalAmountSAR}
                          onChange={(e) => setModalAmountSAR(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">المبلغ (ج.م):</label>
                        <input
                          type="number"
                          value={modalAmountEGP}
                          onChange={(e) => setModalAmountEGP(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">رقم المرجع / ملاحظة للمعلم (اختياري):</label>
                      <input
                        type="text"
                        placeholder="مثال: تم التحويل عبر STC Pay مرجع #1234"
                        value={modalPayoutNote}
                        onChange={(e) => setModalPayoutNote(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={sendingPayout}
                    onClick={async () => {
                      const callerEmail = user?.email || profile?.email || '';
                      setSendingPayout(true);
                      try {
                        const res = await fetch('/api/teacher-payouts', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            adminEmail: callerEmail,
                            teacherUid: activePayoutTeacher.uid,
                            payoutMode: modalPayoutMode,
                            amountSAR: Number(modalAmountSAR) || 0,
                            amountEGP: Number(modalAmountEGP) || 0,
                            note: modalPayoutNote,
                          }),
                        });
                        const d = await res.json();
                        if (d?.ok) {
                          setRequestActionNotice(`✅ تم تسجيل صرف مستحقات أ/ ${activePayoutTeacher.displayName} وإرسال إشعار له عبر المنصة وتيليجرام!`);
                          setActivePayoutTeacher(null);
                          fetchTeacherPayouts();
                        } else {
                          setRequestActionNotice(d?.error || 'تعذر تسجيل التحويل.');
                        }
                      } finally {
                        setSendingPayout(false);
                      }
                    }}
                    className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white py-3 text-xs font-black shadow"
                  >
                    {sendingPayout ? 'جاري تسجيل الصرف وإرسال الإشعار...' : 'تأكيد الصرف وإرسال إشعار للمعلم'}
                  </button>
                </div>
              </div>
            )}

            {/* 1. Subscription Requests & Payment Receipts */}
            <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <FileText className="h-5 w-5 text-[#24A1DE]" />
                    <span>طلبات الاشتراك وإيصالات الدفع ({subRequests.length})</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    راجع إيصالات الاشتراكات أو الحصص الخاصة. اعتماد إيصال الحصة يفعّل الحجز ويرسل إشعاراً للطرفين.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fetchSubscriptionRequests()}
                  disabled={requestsLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${requestsLoading ? 'animate-spin' : ''}`} />
                  <span>تحديث الطلبات</span>
                </button>
              </div>

              {requestActionNotice && (
                <div className="m-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  {requestActionNotice}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-bold">الطالب</th>
                      <th className="px-4 py-3 font-bold">الباقة / الملاحظة</th>
                      <th className="px-4 py-3 font-bold">الإيصال</th>
                      <th className="px-4 py-3 font-bold">الحالة</th>
                      <th className="px-4 py-3 font-bold">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {subRequests.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          لا توجد طلبات اشتراك أو إيصالات مرسلة حتى الآن.
                        </td>
                      </tr>
                    ) : (
                      subRequests.map((reqItem) => (
                        <tr key={reqItem.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="px-4 py-3">
                            <p className="font-bold text-slate-900 dark:text-white">{reqItem.userName || 'طالب'}</p>
                            <p className="text-[11px] text-slate-500" dir="ltr">
                              {reqItem.phoneNumber || (reqItem.telegramUsername ? `@${reqItem.telegramUsername}` : `TG:${reqItem.telegramId || '—'}`)}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-primary-600 dark:text-gold-400">
                              {reqItem.planName || reqItem.paymentMethod || 'طلب اشتراك / إيصال'}
                            </p>
                            {reqItem.requestType === 'booking_payment' && (
                              <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                حصة خاصة — {reqItem.amountSAR} ر.س / {reqItem.amountEGP} ج.م
                              </p>
                            )}
                            {reqItem.caption && (
                              <p className="text-[11px] text-slate-500">{reqItem.caption}</p>
                            )}
                            {reqItem.activationCode && (
                              <p className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400" dir="ltr">
                                {reqItem.activationCode}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {(reqItem.receiptUrl || reqItem.fileId) ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (reqItem.receiptUrl) {
                                    setReceiptPreviewUrl(reqItem.receiptUrl);
                                    return;
                                  }
                                  const callerEmail = user?.email || profile?.email || '';
                                  setReceiptPreviewUrl(
                                    `/api/admin/telegram-file?fileId=${encodeURIComponent(reqItem.fileId)}&adminEmail=${encodeURIComponent(callerEmail)}`
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#24A1DE]/15 text-[#24A1DE] hover:bg-[#24A1DE]/25 px-3 py-1.5 text-[11px] font-bold"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                <span>عرض الإيصال</span>
                              </button>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                              reqItem.status === 'approved'
                                ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                                : reqItem.status === 'rejected'
                                  ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'
                                  : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-gold-400'
                            }`}>
                              {reqItem.status === 'approved'
                                ? 'مقبول'
                                : reqItem.status === 'rejected'
                                  ? 'مرفوض'
                                  : reqItem.status === 'pending_review'
                                    ? 'الإيصال بانتظار المراجعة'
                                    : 'بانتظار المراجعة'}
                            </span>
                          </td>
                          <td className="px-4 py-3 space-y-1.5">
                            {reqItem.status !== 'approved' ? (
                              <>
                                {reqItem.requestType !== 'booking_payment' && (
                                <div className="flex flex-wrap gap-1.5">
                                  <select
                                    value={selectedReqPlan[reqItem.id] || reqItem.planId || 'term'}
                                    onChange={(e) =>
                                      setSelectedReqPlan((prev) => ({ ...prev, [reqItem.id]: e.target.value as SubscriptionPlanId }))
                                    }
                                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-white"
                                  >
                                    {editablePlans.filter((p) => p.id !== 'free').map((p) => (
                                      <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                  </select>

                                  {!reqItem.uid && (
                                    <select
                                      value={selectedReqUid[reqItem.id] || ''}
                                      onChange={(e) =>
                                        setSelectedReqUid((prev) => ({ ...prev, [reqItem.id]: e.target.value }))
                                      }
                                      className="max-w-[160px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-800 dark:text-white"
                                    >
                                      <option value="">تطابق تلقائي أو اختر طالباً</option>
                                      {allUsers.map((u) => (
                                        <option key={u.uid} value={u.uid}>
                                          {u.displayName} ({u.phoneNumber || u.email})
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </div>
                                )}

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleRequestAction(reqItem, 'activate_direct')}
                                    className="rounded-lg bg-primary-600 hover:bg-primary-700 text-white px-2.5 py-1 text-[11px] font-bold"
                                  >
                                    {reqItem.requestType === 'booking_payment'
                                      ? 'تأكيد دفع الحصة وتفعيلها'
                                      : 'تفعيل مباشر (بدون كود)'}
                                  </button>
                                  {reqItem.requestType !== 'booking_payment' && (
                                    <button
                                      type="button"
                                      onClick={() => handleRequestAction(reqItem, 'approve')}
                                      className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold"
                                    >
                                      إرسال كود
                                    </button>
                                  )}
                                  {reqItem.status !== 'rejected' && (
                                    <button
                                      type="button"
                                      onClick={() => handleRequestAction(reqItem, 'reject')}
                                      className="rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 px-2.5 py-1 text-[11px] font-bold"
                                    >
                                      رفض
                                    </button>
                                  )}
                                </div>
                              </>
                            ) : (
                              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                {reqItem.activatedDirectly ? 'تم التفعيل المباشر ✓' : 'تم إرسال الكود ✓'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Receipt Modal */}
            {receiptPreviewUrl && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
                onClick={() => setReceiptPreviewUrl('')}
              >
                <div
                  className="max-w-lg w-full rounded-3xl bg-white dark:bg-slate-900 p-4 space-y-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-black text-slate-900 dark:text-white">صورة الإيصال المرسل عبر البوت</h4>
                    <button type="button" onClick={() => setReceiptPreviewUrl('')} className="text-slate-400 hover:text-slate-600">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <img
                    src={receiptPreviewUrl}
                    alt="إيصال الدفع"
                    className="w-full max-h-[70vh] object-contain rounded-2xl border border-slate-200 dark:border-slate-800"
                  />
                </div>
              </div>
            )}

            {/* 2. Manage Subscription Plans (Add / Edit / Delete) */}
            <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                    <Sliders className="h-5 w-5 text-primary-500" />
                    <span>إدارة وتعديل باقات الاشتراك</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    عدّل الأسعار والمدد والمميزات أو أضف باقة جديدة لتظهر فوراً للطلاب في صفحة الاشتراكات.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditablePlans((prev) => [
                      ...prev,
                      {
                        id: 'monthly',
                        name: 'باقة جديدة',
                        priceSAR: 99,
                        priceEGP: 300,
                        durationDays: 60,
                        periodLabel: 'شهران (60 يوماً)',
                        description: 'وصف الباقة الجديدة',
                        features: ['فتح جميع الدروس والاختبارات'],
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white px-4 py-2 text-xs font-bold"
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة باقة</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {editablePlans.map((plan, idx) => (
                  <div key={idx} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={plan.name}
                        onChange={(e) => {
                          const next = [...editablePlans];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setEditablePlans(next);
                        }}
                        className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-xs font-black text-slate-900 dark:text-white"
                      />
                      {plan.id !== 'free' && (
                        <button
                          type="button"
                          onClick={() => setEditablePlans((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-rose-500 hover:text-rose-600 p-1"
                          title="حذف الباقة"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">السعر (ر.س)</label>
                        <input
                          type="number"
                          value={plan.priceSAR}
                          onChange={(e) => {
                            const next = [...editablePlans];
                            next[idx] = { ...next[idx], priceSAR: Number(e.target.value) };
                            setEditablePlans(next);
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">السعر (ج.م)</label>
                        <input
                          type="number"
                          value={plan.priceEGP}
                          onChange={(e) => {
                            const next = [...editablePlans];
                            next[idx] = { ...next[idx], priceEGP: Number(e.target.value) };
                            setEditablePlans(next);
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-0.5">المدة (أيام)</label>
                        <input
                          type="number"
                          value={plan.durationDays}
                          onChange={(e) => {
                            const next = [...editablePlans];
                            next[idx] = { ...next[idx], durationDays: Number(e.target.value) };
                            setEditablePlans(next);
                          }}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <input
                      type="text"
                      value={plan.periodLabel}
                      onChange={(e) => {
                        const next = [...editablePlans];
                        next[idx] = { ...next[idx], periodLabel: e.target.value };
                        setEditablePlans(next);
                      }}
                      placeholder="تسمية المدة (مثال: شهرياً)"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 text-xs text-slate-900 dark:text-white"
                    />

                    <textarea
                      rows={2}
                      value={plan.features.join('\n')}
                      onChange={(e) => {
                        const next = [...editablePlans];
                        next[idx] = { ...next[idx], features: e.target.value.split('\n') };
                        setEditablePlans(next);
                      }}
                      placeholder="مميزات الباقة (كل ميزة في سطر)"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 text-[11px] text-slate-700 dark:text-slate-200"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleSavePlans}
                  disabled={savingPlans}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 text-xs font-bold shadow"
                >
                  <Save className="h-4 w-4" />
                  <span>{savingPlans ? 'جاري الحفظ...' : 'حفظ تعديلات الباقات'}</span>
                </button>
                {plansSavedMsg && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{plansSavedMsg}</span>}
              </div>
            </div>

            {/* 3. Generate Activation Codes */}
            <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-gold-500" />
                  <span>توليد أكواد تفعيل الاشتراكات</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  أنشئ كود تفعيل للطلاب بعد استلام التحويل عبر البوت أو المحافظ الإلكترونية، ليقوم الطالب بتفعيله في صفحة الباقات.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">الباقة:</label>
                  <select
                    value={newCodePlan}
                    onChange={(e) => setNewCodePlan(e.target.value as SubscriptionPlanId)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    {editablePlans.filter((p) => p.id !== 'free').map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.durationDays} يوم)</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">تخصيص الكود لـ:</label>
                  <select
                    value={newCodeTargetUid}
                    onChange={(e) => setNewCodeTargetUid(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    <option value="">🌍 كود عام (لأي مستخدم يسجل)</option>
                    {allUsers.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} — {u.phoneNumber || u.email}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">عدد مرات الاستخدام:</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={newCodeMaxUses}
                    onChange={(e) => setNewCodeMaxUses(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">ملاحظة (اختياري):</label>
                  <input
                    type="text"
                    placeholder="اسم الطالب أو رقم الإيصال"
                    value={newCodeNote}
                    onChange={(e) => setNewCodeNote(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleGenerateCode}
                  disabled={generatingCode}
                  className="flex items-center justify-center gap-2 rounded-xl bg-gold-500 hover:bg-gold-600 text-slate-950 font-black py-2.5 px-4 text-xs shadow transition-all disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{generatingCode ? 'جاري التوليد...' : 'توليد كود جديد'}</span>
                </button>
              </div>
              {codeError && (
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{codeError}</p>
              )}
            </div>

            <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
              <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  أكواد التفعيل المُنشأة ({activationCodes.length})
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-bold">الكود</th>
                      <th className="px-4 py-3 font-bold">الباقة</th>
                      <th className="px-4 py-3 font-bold">مخصص لـ</th>
                      <th className="px-4 py-3 font-bold">الاستخدام</th>
                      <th className="px-4 py-3 font-bold">ملاحظة</th>
                      <th className="px-4 py-3 font-bold">الحالة</th>
                      <th className="px-4 py-3 font-bold">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activationCodes.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          لا توجد أكواد تفعيل بعد. اضغط «توليد كود جديد» للبدء.
                        </td>
                      </tr>
                    ) : (
                      activationCodes.map((c) => {
                        const plan = getPlanById(c.planId);
                        return (
                          <tr key={c.code} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                            <td className="px-4 py-3 font-mono font-black text-primary-600 dark:text-gold-400" dir="ltr">
                              {c.code}
                            </td>
                            <td className="px-4 py-3 font-bold text-slate-800 dark:text-slate-200">
                              {plan.name}
                            </td>
                            <td className="px-4 py-3 text-xs font-bold text-slate-600 dark:text-slate-300">
                              {c.targetName ? `👤 ${c.targetName}` : '🌍 كود عام'}
                            </td>
                            <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                              {c.usedCount} / {c.maxUses}
                            </td>
                            <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                              {c.note || '—'}
                            </td>
                            <td className="px-4 py-3">
                              <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                                c.isActive && c.usedCount < c.maxUses
                                  ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                              }`}>
                                {c.usedCount >= c.maxUses ? 'مستخدم بالكامل' : c.isActive ? 'فعّال' : 'معطّل'}
                              </span>
                            </td>
                            <td className="px-4 py-3 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(c.code);
                                  setCopiedCode(c.code);
                                  setTimeout(() => setCopiedCode(''), 2000);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200"
                              >
                                <Copy className="h-3 w-3" />
                                <span>{copiedCode === c.code ? 'تم النسخ' : 'نسخ'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleCodeActive(c)}
                                className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {c.isActive ? 'تعطيل' : 'تفعيل'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ─── TAB 6: USERS MANAGEMENT (شاشة إدارة المشتركين والمشرفين) ─── */}
        {activeTab === 'users' && isAdmin && (
          <div className="space-y-6">

            {/* Action Feedback Banner */}
            {userActionMsg && (
              <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 p-4 text-xs font-bold text-emerald-800 dark:text-emerald-200 animate-fade-in">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{userActionMsg}</span>
              </div>
            )}

            {/* 👑 MODERATORS PANEL */}
            <div className="rounded-3xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/30 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400">
                    <UserCog className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900 dark:text-white">مشرفو المناهج المعيّنون</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">يقتصر إشراف كل مشرف على منهج الدولة المخصصة له فقط</p>
                  </div>
                </div>
                <span className="text-xs font-black text-indigo-600 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-900/60 px-3 py-1 rounded-full">
                  {moderators.length} مشرف معتمد
                </span>
              </div>

              {moderators.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-xs rounded-2xl border border-dashed border-indigo-200 dark:border-indigo-800/60 bg-white/60 dark:bg-slate-900/40">
                  <Crown className="h-8 w-8 mx-auto mb-2 text-indigo-400 opacity-40" />
                  <p className="font-bold text-slate-600 dark:text-slate-400">لم يتم تعيين أي مشرف منهج حتى الآن.</p>
                  <p className="text-[11px] mt-1">اختر أي مشترك من الجدول أدناه واضغط على زر &quot;تعيين مشرف&quot; لتحديد دولته ومنهجه.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {moderators.map(mod => {
                    const cInfo = ARAB_COUNTRIES.find(c => c.code === mod.assignedCountry);
                    return (
                      <div key={mod.uid} className="rounded-2xl border border-indigo-200 dark:border-indigo-700/70 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3 shadow-xs">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 font-black text-sm shrink-0">
                            {mod.displayName?.charAt(0)?.toUpperCase() || 'M'}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-black text-slate-900 dark:text-white truncate">{mod.displayName}</p>
                            <p className="text-[10px] text-slate-400 truncate">{mod.email}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/60 rounded-xl px-3 py-2 border border-indigo-100 dark:border-indigo-800">
                          <span className="text-base">{cInfo?.flag || '🌐'}</span>
                          <span className="truncate">مشرف منهج: {cInfo?.name || mod.assignedCountry}</span>
                        </div>

                        <button
                          onClick={() => handleRevokeModerator(mod.uid)}
                          className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl py-1.5 transition-all border border-red-200 dark:border-red-800"
                        >
                          <ShieldOff className="h-3.5 w-3.5" />
                          <span>إلغاء صفة المشرف</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 📋 ALL SUBSCRIBERS TABLE */}
            <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
              <div className="p-5 border-b border-slate-100 dark:border-slate-800">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600">
                      <Users className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-black text-slate-900 dark:text-white">قائمة المشتركين والحسابات</h3>
                      <p className="text-xs text-slate-500">
                        {usersLoadError
                          ? `تعذر تأكيد العدد الحالي؛ آخر بيانات محفوظة: ${allUsers.length} حساب`
                          : `إجمالي ${allUsers.length} حساب مسجل بالمنصة`}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Search Input */}
                    <div className="relative min-w-[200px]">
                      <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="بحث بالاسم أو البريد..."
                        value={usersSearch}
                        onChange={e => setUsersSearch(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pr-9 pl-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30"
                      />
                    </div>

                    {/* Sync / Refresh from Firebase */}
                    <button
                      type="button"
                      onClick={() => loadUsers()}
                      disabled={usersLoading}
                      className="flex items-center gap-1.5 rounded-xl border border-primary-200 dark:border-primary-800 bg-primary-50 dark:bg-primary-950/40 px-3 py-2 text-xs font-bold text-primary-700 dark:text-gold-400 hover:bg-primary-100 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                      <span>{usersLoading ? 'جاري الجلب...' : 'تحديث من Firebase'}</span>
                    </button>

                    {/* Role Filter */}
                    <select
                      value={usersRoleFilter}
                      onChange={e => setUsersRoleFilter(e.target.value as any)}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none"
                    >
                      <option value="all">كل الأدوار ({allUsers.length})</option>
                      <option value="student">الطلاب</option>
                      <option value="teacher">المعلمون</option>
                      <option value="moderator">مشرفو المناهج</option>
                      <option value="superadmin">المشرف العام</option>
                    </select>

                    <button
                      onClick={loadUsers}
                      disabled={usersLoading}
                      className="flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 transition-all disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${usersLoading ? 'animate-spin' : ''}`} />
                      <span>{usersLoading ? 'جاري التحديث...' : 'تحديث'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {usersLoadError && (
                <div role="alert" className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                  تعذر تحديث قائمة الحسابات من Firebase: {usersLoadError}
                </div>
              )}

              {/* Table Body */}
              {filteredUsers.length === 0 ? (
                <div className="text-center py-16 text-slate-400">
                  <Users className="h-10 w-10 mx-auto mb-3 opacity-30" />
                  <p className="text-sm font-bold text-slate-600 dark:text-slate-400">لا توجد حسابات مطابقة لمعايير البحث</p>
                  <p className="text-xs text-slate-400 mt-1">يتم تسجيل وحفظ الحسابات تلقائياً عند قيام المستخدمين بالتسجيل في المنصة</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50">
                        <th className="px-4 py-3.5 text-right font-black text-slate-700 dark:text-slate-300">المشترك</th>
                        <th className="px-4 py-3.5 text-right font-black text-slate-700 dark:text-slate-300">المنهج / الدولة</th>
                        <th className="px-4 py-3.5 text-right font-black text-slate-700 dark:text-slate-300">الرتبة والدور</th>
                        <th className="px-4 py-3.5 text-right font-black text-slate-700 dark:text-slate-300">حالة الحساب</th>
                        <th className="px-4 py-3.5 text-right font-black text-slate-700 dark:text-slate-300">تاريخ التسجيل</th>
                        <th className="px-4 py-3.5 text-center font-black text-slate-700 dark:text-slate-300">إجراءات المشرف العام</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredUsers.map(u => {
                        const countryInfo = ARAB_COUNTRIES.find(c => c.code === u.country);
                        const isSuperAdmin = u.role === 'superadmin';
                        const isMod = u.role === 'moderator';
                        return (
                          <tr 
                            key={u.uid} 
                            className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                              u.status === 'banned' ? 'bg-red-50/30 dark:bg-red-950/10 opacity-70' : ''
                            }`}
                          >
                            {/* User details */}
                            <td className="px-4 py-3.5">
                              <div className="flex items-center gap-2.5">
                                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl font-black text-xs ${
                                  isSuperAdmin ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' :
                                  isMod ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300' :
                                  'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                                }`}>
                                  {u.displayName?.charAt(0)?.toUpperCase() || '?'}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-bold text-slate-900 dark:text-white truncate max-w-[150px]">{u.displayName || 'مشترك'}</p>
                                  <p className="text-[10px] text-slate-400 truncate max-w-[150px]">{u.email}</p>
                                  {u.warnMessage && (
                                    <p className="text-[10px] text-orange-600 font-bold mt-0.5 truncate max-w-[150px]">
                                      ⚠️ تنبيه: {u.warnMessage}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Country / Curriculum */}
                            <td className="px-4 py-3.5">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 bg-slate-100/70 dark:bg-slate-800 px-2.5 py-1 rounded-xl">
                                <span>{countryInfo?.flag || '🌐'}</span>
                                <span>{countryInfo?.shortName || u.country || 'عام'}</span>
                              </span>
                            </td>

                            {/* Role */}
                            <td className="px-4 py-3.5">
                              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black ${
                                isSuperAdmin ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 border border-amber-300/40' :
                                isMod ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300 border border-indigo-300/40' :
                                u.role === 'teacher' ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300' :
                                'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                              }`}>
                                {isSuperAdmin ? '👑 مشرف عام' :
                                 isMod ? `🛡️ مشرف: ${ARAB_COUNTRIES.find(c=>c.code===u.assignedCountry)?.shortName || u.assignedCountry}` :
                                 u.role === 'teacher' ? '👨‍🏫 معلم' :
                                 '🎓 طالب'}
                              </span>
                            </td>

                            {/* Status */}
                            <td className="px-4 py-3.5">
                              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black ${
                                u.status === 'banned' ? 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300' :
                                u.status === 'warned' ? 'bg-orange-100 dark:bg-orange-900/40 text-orange-800 dark:text-orange-300' :
                                'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300'
                              }`}>
                                {u.status === 'banned' ? '🚫 محظور' :
                                 u.status === 'warned' ? '⚠️ منبّه' :
                                 '✅ نشط'}
                              </span>
                            </td>

                            {/* Registration Date */}
                            <td className="px-4 py-3.5 text-[11px] text-slate-400">
                              {u.createdAt ? new Date(u.createdAt).toLocaleDateString('ar-EG', { year: 'numeric', month: 'short', day: 'numeric' }) : '—'}
                            </td>

                            {/* Actions */}
                            <td className="px-4 py-3.5">
                              {isSuperAdmin ? (
                                <span className="text-[10px] text-slate-400 italic block text-center">المشرف العام (محمي)</span>
                              ) : (
                                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                  {/* Assign as Moderator Button */}
                                  {!isMod ? (
                                    <button
                                      onClick={() => { setAssignModeratorUser(u); setAssignedCountryForMod(u.country || 'sa'); }}
                                      title="تعيين كمشرف وتحديد منهجه"
                                      className="flex items-center gap-1 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 px-2.5 py-1.5 text-[11px] font-black transition-all border border-indigo-200 dark:border-indigo-800"
                                    >
                                      <Crown className="h-3 w-3" />
                                      <span>تعيين مشرف</span>
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => handleRevokeModerator(u.uid)}
                                      title="إلغاء صلاحية الإشراف"
                                      className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 px-2.5 py-1.5 text-[11px] font-bold transition-all"
                                    >
                                      <ShieldOff className="h-3 w-3" />
                                      <span>إلغاء</span>
                                    </button>
                                  )}

                                  {/* Warn Button */}
                                  {u.status !== 'banned' && (
                                    <button
                                      onClick={() => handleWarnUser(u.uid)}
                                      title="إرسال تنبيه للمستخدم"
                                      className="flex items-center gap-1 rounded-xl bg-orange-50 dark:bg-orange-900/30 hover:bg-orange-100 text-orange-700 dark:text-orange-300 px-2.5 py-1.5 text-[11px] font-bold transition-all border border-orange-200 dark:border-orange-800"
                                    >
                                      <AlertTriangle className="h-3 w-3" />
                                      <span>تنبيه</span>
                                    </button>
                                  )}

                                  {/* Ban / Unban Button */}
                                  {u.status === 'banned' ? (
                                    <button
                                      onClick={() => handleUnbanUser(u.uid)}
                                      title="رفع الحظر عن الحساب"
                                      className="flex items-center gap-1 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 text-[11px] font-bold transition-all border border-emerald-200 dark:border-emerald-800"
                                    >
                                      <Check className="h-3 w-3" />
                                      <span>فك الحظر</span>
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => handleBanUser(u.uid, u.displayName || u.email)}
                                      title="حظر المشترك نهائياً"
                                      className="flex items-center gap-1 rounded-xl bg-red-50 dark:bg-red-900/30 hover:bg-red-100 text-red-700 dark:text-red-300 px-2.5 py-1.5 text-[11px] font-bold transition-all border border-red-200 dark:border-red-800"
                                    >
                                      <Ban className="h-3 w-3" />
                                      <span>حظر</span>
                                    </button>
                                  )}

                                  {/* Delete Button */}
                                  <button
                                    onClick={() => handleDeleteUser(u.uid, u.displayName || u.email, u.email)}
                                    title="حذف المشترك نهائياً"
                                    className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-red-50 hover:text-red-600 text-slate-500 px-2 py-1.5 text-[11px] font-bold transition-all"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* --- TAB: LIVE CLASSES MANAGEMENT --- */}
        {activeTab === 'live_classes' && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-3 w-3 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                    </span>
                    <h2 className="text-base font-black text-slate-900 dark:text-white">
                      إدارة الحصص المباشرة والصفوف الافتراضية
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    جدولة وإدارة الغرف الافتراضية، ومتابعة البث الحي للمشرفين في جميع الدول والمناهج.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <Link
                    href="/live-classes"
                    className="flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 text-xs font-black shadow-lg shadow-emerald-600/20 transition-all hover:scale-105"
                  >
                    <Radio className="h-4 w-4" />
                    <span>فتح مركز الحصص المباشرة</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {/* Quick Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6">
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-500">نظام الصلاحيات المطبّق:</span>
                  <div className="flex items-center gap-2 mt-1 font-extrabold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-4 w-4" />
                    <span>المشرف العام & مشرفو الدول</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    المشرف العام يدير جميع الدول، ومشرف الدولة يقتصر تحكمه على حصص دولته فقط.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-500">تقنية البث والاتصال:</span>
                  <div className="flex items-center gap-2 mt-1 font-extrabold text-indigo-600 dark:text-indigo-400">
                    <Video className="h-4 w-4" />
                    <span>WebRTC & LiveKit Cloud</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    بث صوت وفيديو تفاعلي فائق السرعة مع مشاركة الشاشة ومحادثة مباشرة.
                  </p>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-bold text-slate-500">الدخول السريع للغرفة:</span>
                  <div className="flex items-center gap-2 mt-1 font-extrabold text-amber-600 dark:text-amber-400">
                    <Sparkles className="h-4 w-4" />
                    <span>روابط مباشرة وتشفير Tokens</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    توليد مفاتيح صلاحيات فورية تمنع انتحال صفة المشرف أو تداخل الدول.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── 🛡️ ASSIGN CURRICULUM MODERATOR MODAL (مودال تعيين مشرف وتحديد دولته) ── */}
        {assignModeratorUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-6 relative">
              
              {/* Close Button */}
              <button
                onClick={() => setAssignModeratorUser(null)}
                className="absolute top-5 left-5 rounded-full p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>

              {/* Modal Header */}
              <div className="flex items-center gap-3 mb-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600/10 text-indigo-600">
                  <Crown className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900 dark:text-white">تعيين مشرف لمنهج دولة معينة</h3>
                  <p className="text-xs text-slate-500">حدد الدولة التي سيشرف عليها هذا المستخدم بشكل حصري</p>
                </div>
              </div>

              {/* Target User Info */}
              <div className="rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3.5 mb-5 flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center font-black shrink-0 text-sm">
                  {assignModeratorUser.displayName?.charAt(0)?.toUpperCase() || '?'}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-900 dark:text-white truncate">{assignModeratorUser.displayName}</p>
                  <p className="text-[11px] text-slate-500 truncate">{assignModeratorUser.email}</p>
                </div>
              </div>

              {/* Country Selection Grid */}
              <div className="mb-5">
                <label className="block text-xs font-black text-slate-800 dark:text-slate-200 mb-2">
                  اختر المنهج المخصص لإشرافه:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-2 gap-2">
                  {ARAB_COUNTRIES.filter(c => c.code !== 'general').map(c => (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => setAssignedCountryForMod(c.code)}
                      className={`flex items-center gap-2 rounded-2xl p-3 text-xs font-bold transition-all border text-right ${
                        assignedCountryForMod === c.code
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-md font-black'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                      }`}
                    >
                      <span className="text-xl shrink-0">{c.flag}</span>
                      <span className="truncate">{c.name.replace('المملكة العربية ', '').replace('جمهورية ', '').replace('دولة ', '').replace('سلطنة ', '')}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Notice */}
              <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3.5 mb-6 text-xs text-amber-800 dark:text-amber-300 font-bold leading-relaxed">
                🔒 صلاحيات المشرف: سيتمكن فقط من إضافة وتعديل وحذف الدروس والاختبارات الخاصة بمنهج <span className="font-black underline">{ARAB_COUNTRIES.find(c=>c.code===assignedCountryForMod)?.name}</span>، ولن تظهر له بيانات باقي المناهج أو إعدادات لوحة المشرف العام.
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setAssignModeratorUser(null)}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleAssignModerator}
                  className="flex-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 text-xs font-black shadow-md transition-all"
                >
                  🛡️ اعتماد وتعيين المشرف
                </button>
              </div>
            </div>
          </div>
        )}

        {/* --- 🎬 PROFESSIONAL MANUAL LESSON & VIDEO ASSIGNMENT MODAL --- */}
        {isLessonModalOpen && editingLesson && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in overflow-y-auto">
            <div className="relative w-full max-w-3xl overflow-hidden rounded-3xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-700 my-8">
              
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 py-4 bg-slate-50/50 dark:bg-slate-800/40">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-600/10 text-primary-600 dark:text-gold-400">
                    <Video className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {editingLesson.id?.startsWith('lesson_') ? 'شاشة إضافة وتخصيص فيديو لدرس' : 'تعديل وتخصيص بيانات الدرس'}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      حدد الدولة والمرحلة والصف والمادة ثم ضع رابط الفيديو
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setIsLessonModalOpen(false)}
                  className="rounded-full p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <form onSubmit={handleSaveLesson} className="p-6 space-y-5 max-h-[78vh] overflow-y-auto">
                
                {/* 1. Country / Curriculum Selection */}
                <div className="rounded-2xl border border-primary-100 dark:border-slate-800 bg-primary-50/30 dark:bg-slate-800/30 p-4">
                  <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-2 flex items-center gap-1.5">
                    <Globe2 className="h-4 w-4 text-primary-600 dark:text-gold-400" />
                    <span>الدولة والمنهج التعليمي:</span>
                  </label>
                  {isModerator && profile?.assignedCountry ? (
                    <div className="flex items-center gap-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 p-3 text-xs font-black text-indigo-900 dark:text-indigo-200">
                      <span className="text-xl">{ARAB_COUNTRIES.find(c => c.code === profile.assignedCountry)?.flag}</span>
                      <span>منهج {ARAB_COUNTRIES.find(c => c.code === profile.assignedCountry)?.name} (مخصص لإشرافك)</span>
                    </div>
                  ) : (
                    <select
                      value={editingLesson.country || 'sa'}
                      onChange={(e) => {
                        const c = e.target.value as CountryCode;
                        const stages = getStagesForCountry(c);
                        const subjs = getSubjectsForCountry(c, stages[0]?.id, Number(editingLesson.gradeNumber) || 1);
                        setEditingLesson({
                          ...editingLesson,
                          country: c,
                          stage: stages[0]?.id || 'secondary',
                          subjectId: subjs[0]?.id || 'physics-sec',
                          subjectName: subjs[0]?.name || 'الفيزياء',
                        });
                      }}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-xs font-bold text-slate-900 dark:text-white shadow-xs"
                    >
                      {ARAB_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.flag} {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* 2. Stage & Grade & Subject Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      المرحلة الدراسية:
                    </label>
                    <select
                      value={editingLesson.stage || 'secondary'}
                      onChange={(e) => {
                        const stg = e.target.value as StageType;
                        const subjs = getSubjectsForCountry(editingLesson.country || 'eg', stg);
                        setEditingLesson({
                          ...editingLesson,
                          stage: stg,
                          subjectId: subjs[0]?.id || 'physics-sec',
                          subjectName: subjs[0]?.name || 'الفيزياء',
                        });
                      }}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      {getStagesForCountry(editingLesson.country || 'eg').map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      الصف الدراسي:
                    </label>
                    <select
                      value={editingLesson.gradeNumber || 1}
                      onChange={(e) => setEditingLesson({ ...editingLesson, gradeNumber: Number(e.target.value) })}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      {[1, 2, 3, 4, 5, 6].map((num) => (
                        <option key={num} value={num}>الصف {num}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      المادة الدراسية:
                    </label>
                    <select
                      value={editingLesson.subjectId || ''}
                      onChange={(e) => {
                        const sId = e.target.value;
                        const subjs = getSubjectsForCountry(editingLesson.country || 'eg', editingLesson.stage);
                        const subObj = subjs.find(s => s.id === sId);
                        setEditingLesson({ 
                          ...editingLesson, 
                          subjectId: sId, 
                          subjectName: subObj ? subObj.name : 'عام' 
                        });
                      }}
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                    >
                      {getSubjectsForCountry(editingLesson.country || 'eg', editingLesson.stage).map((sub) => (
                        <option key={sub.id} value={sub.id}>{sub.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* 3. Title & Unit / Term */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      عنوان الدرس الشامل:
                    </label>
                    <input
                      type="text"
                      required
                      value={editingLesson.title || ''}
                      onChange={(e) => setEditingLesson({ ...editingLesson, title: e.target.value })}
                      placeholder="مثال: شرح التيار الكهربي وقوانين كيرشوف"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      اسم الفصل / الوحدة:
                    </label>
                    <input
                      type="text"
                      value={editingLesson.unitTitle || ''}
                      onChange={(e) => setEditingLesson({ ...editingLesson, unitTitle: e.target.value })}
                      placeholder="الوحدة الأولى"
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs font-bold text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {/* 4. YouTube Link Input */}
                <div className="rounded-2xl border border-red-200 dark:border-red-950/60 bg-red-50/40 dark:bg-red-950/20 p-4">
                  <label className="block text-xs font-bold text-red-700 dark:text-red-300 mb-1 flex items-center gap-1.5">
                    <Video className="h-4 w-4 text-red-600" />
                    <span>رابط فيديو الدرس من YouTube:</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editingLesson.youtubeUrl || editingLesson.youtubeId || ''}
                    onChange={(e) => {
                      const url = e.target.value;
                      const ytId = extractYouTubeId(url) || url;
                      setEditingLesson({
                        ...editingLesson,
                        youtubeUrl: url,
                        youtubeId: ytId,
                        thumbnailUrl: ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : editingLesson.thumbnailUrl
                      });
                    }}
                    placeholder="ضع رابط الفيديو هنا: https://www.youtube.com/watch?v=..."
                    className="w-full rounded-xl border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 p-3 text-xs font-bold text-slate-900 dark:text-white shadow-xs"
                  />
                  {editingLesson.youtubeId && (
                    <div className="mt-2 text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                      <Check className="h-3.5 w-3.5" />
                      <span>معرف الفيديو المكتشف: {editingLesson.youtubeId}</span>
                    </div>
                  )}
                </div>

                {/* Description */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    شرح وتفاصيل الدرس:
                  </label>
                  <textarea
                    rows={3}
                    value={editingLesson.description || ''}
                    onChange={(e) => setEditingLesson({ ...editingLesson, description: e.target.value })}
                    placeholder="اكتب شرح ومواضيع الدرس..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                {/* Cloudinary PDF Upload */}
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-4 bg-slate-50/50 dark:bg-slate-800/50">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    ملخص الدرس وأوراق العمل (PDF Upload):
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="file"
                      accept=".pdf,.doc,.docx"
                      onChange={handlePdfUpload}
                      className="text-xs text-slate-500 file:mr-0 file:ml-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-primary-600 file:text-white"
                    />
                    {uploadingPdf && <span className="text-xs text-amber-500 font-bold">جاري الرفع...</span>}
                  </div>
                  {editingLesson.pdfUrl && (
                    <div className="mt-2 text-xs text-emerald-600 font-bold truncate">
                      ✓ الملف جاهز ومرفوع: {editingLesson.pdfTitle || editingLesson.pdfUrl}
                    </div>
                  )}
                </div>

                {/* Submit buttons */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setIsLessonModalOpen(false)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-300"
                  >
                    إلغاء
                  </button>

                  <button
                    type="submit"
                    className="rounded-xl bg-gold-500 hover:bg-gold-600 text-slate-950 font-black px-7 py-2.5 text-xs shadow-md"
                  >
                    حفظ ونشر الدرس على المنصة 🚀
                  </button>
                </div>
              </form>

            </div>
          </div>
        )}

        {/* Sync Confirmation Modal with OK button */}
        {syncResultModal?.isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
            <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4 text-center">
              <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${
                syncResultModal.success ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600' : 'bg-rose-100 dark:bg-rose-950/50 text-rose-600'
              }`}>
                {syncResultModal.success ? (
                  <CheckCircle2 className="h-10 w-10" />
                ) : (
                  <AlertTriangle className="h-10 w-10" />
                )}
              </div>

              <h3 className="text-lg font-black text-slate-900 dark:text-white font-heading">
                {syncResultModal.success ? 'تمت المزامنة وحفظ الدروس بنجاح!' : 'تنبيه حول المزامنة'}
              </h3>

              <div className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-100 dark:border-slate-800 max-h-48 overflow-y-auto">
                {syncResultModal.message}
              </div>

              <button
                type="button"
                onClick={() => setSyncResultModal(null)}
                className={`w-full py-3 px-6 rounded-2xl font-black text-xs text-white shadow-lg transition-transform active:scale-95 ${
                  syncResultModal.success 
                    ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20' 
                    : 'bg-slate-800 hover:bg-slate-700'
                }`}
              >
                موافق (OK)
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
