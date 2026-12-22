'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { ARAB_COUNTRIES } from '@/lib/curriculumData';
import { LiveClass, CountryCode } from '@/types';
import {
  Room,
  RoomEvent,
  Track,
  RemoteTrack,
  RemoteParticipant,
  LocalParticipant,
  LocalVideoTrack,
  LocalAudioTrack,
  Participant,
  DataPacket_Kind
} from 'livekit-client';
import {
  Radio,
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  MonitorUp,
  Hand,
  MessageSquare,
  Users,
  Send,
  ShieldCheck,
  PhoneOff,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Crown,
  AlertCircle,
  BookOpen,
  ArrowRight,
  VolumeX,
  Sparkles,
  CircleDot,
  Square,
  Camera,
  Layers,
  Smile,
  Volume2,
  LayoutGrid,
  PenTool,
  Eraser,
  Paintbrush,
  Trash2,
  Lock,
  Unlock,
  Palette,
  X,
  Sliders,
  Download,
  Upload,
  FileText,
  GripHorizontal,
  ChevronDown,
  ChevronUp,
  ExternalLink
} from 'lucide-react';
import Link from 'next/link';
import { getLiveClassAuthHeaders } from '@/lib/liveClassClient';

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: 'SUPER_ADMIN' | 'COUNTRY_SUPERVISOR' | 'TEACHER' | 'STUDENT';
  text: string;
  timestamp: string;
  country?: CountryCode;
}

interface ParticipantInfo {
  identity: string;
  name: string;
  role: 'SUPER_ADMIN' | 'COUNTRY_SUPERVISOR' | 'TEACHER' | 'STUDENT';
  isHost: boolean;
  isAudioOn: boolean;
  isVideoOn: boolean;
  isSpeaking?: boolean;
  videoTrack?: Track;
  audioTrack?: Track;
  participant?: Participant;
}

interface GuestJoinRequest {
  id: string;
  name: string;
  requestedAt: string;
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    operation.then(
      (value) => {
        window.clearTimeout(timeout);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timeout);
        reject(error);
      }
    );
  });
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
  message: string
): Promise<Response> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) throw new Error(message);
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

// Dedicated Zoom / Google Meet style video tile component
function ParticipantTile({
  participantInfo,
  isActiveSpeaker
}: {
  participantInfo: ParticipantInfo;
  isActiveSpeaker: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    const track = participantInfo.videoTrack;
    if (el && track) {
      track.attach(el);
      return () => {
        track.detach(el);
      };
    }
  }, [participantInfo.videoTrack, participantInfo.isVideoOn]);

  const hasVideo = participantInfo.isVideoOn && !!participantInfo.videoTrack;

  return (
    <div
      className={`relative w-full h-full min-h-[160px] sm:min-h-[200px] rounded-2xl bg-slate-900 border overflow-hidden flex flex-col items-center justify-center shadow-lg transition-all duration-300 ${
        isActiveSpeaker
          ? 'border-emerald-400 ring-2 ring-emerald-400/60 shadow-emerald-500/20'
          : 'border-slate-800'
      }`}
    >
      {/* Video Element */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-cover ${hasVideo ? 'block' : 'hidden'}`}
      />

      {/* Avatar Placeholder when video is off */}
      {!hasVideo && (
        <div className="flex flex-col items-center justify-center p-4 space-y-2">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-tr from-slate-800 to-slate-700 border border-slate-600/50 flex items-center justify-center text-xl sm:text-2xl font-bold text-slate-100 shadow-md">
            {participantInfo.name.charAt(0)}
          </div>
          <span className="text-xs text-slate-300 font-semibold truncate max-w-[140px]">
            {participantInfo.name}
          </span>
        </div>
      )}

      {/* Top Left Status Badge */}
      <div className="absolute top-2 left-2 flex items-center gap-1.5 z-10">
        <span
          className={`p-1.5 rounded-lg text-white backdrop-blur-md ${
            participantInfo.isAudioOn ? 'bg-emerald-600/80' : 'bg-red-500/80'
          }`}
          title={participantInfo.isAudioOn ? 'المايك يعمل' : 'المايك مكتوم'}
        >
          {participantInfo.isAudioOn ? <Volume2 className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
        </span>
      </div>

      {/* Bottom Name & Role Overlay */}
      <div className="absolute bottom-2 inset-x-2 bg-slate-950/80 backdrop-blur-md py-1 px-2 rounded-xl flex items-center justify-between border border-slate-800/80 z-10">
        <span className="text-[11px] sm:text-xs font-bold text-white truncate max-w-[110px] sm:max-w-[150px]">
          {participantInfo.name}
        </span>
        {participantInfo.isHost ? (
          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/30 text-amber-300 text-[10px] font-bold flex items-center gap-1">
            <Crown className="w-2.5 h-2.5" />
            <span>مقدم الحصة</span>
          </span>
        ) : (
          <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">
            طالب
          </span>
        )}
      </div>
    </div>
  );
}

export default function LiveClassRoomPage() {
  const params = useParams();
  const router = useRouter();
  const classId = params?.id as string;

  const { user, profile, isSuperAdmin, isCountrySupervisor, isTeacher, userCountry } = useAuth();

  // Class & Room Data
  const [classData, setClassData] = useState<LiveClass | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('connecting');
  const [connectionError, setConnectionError] = useState('');
  const [connectionAttempt, setConnectionAttempt] = useState(0);

  // Media Controls State
  const [isMicOn, setIsMicOn] = useState(false);
  const [isCamOn, setIsCamOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [screenTrack, setScreenTrack] = useState<Track | null>(null);
  const [screenSharePresenter, setScreenSharePresenter] = useState<string>('');
  const [allowStudentScreenShare, setAllowStudentScreenShare] = useState<boolean>(true);
  const [isHandRaised, setIsHandRaised] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'participants' | 'notes'>('chat');
  const [viewMode, setViewMode] = useState<'speaker' | 'gallery'>('gallery');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [openingInZaiNote, setOpeningInZaiNote] = useState(false);

  // Floating Annotation & Whiteboard Tool State (قلم عائم، فرشاة، وممحاة على الشاشة)
  const [isAnnotationOpen, setIsAnnotationOpen] = useState(false);
  const [annotationTool, setAnnotationTool] = useState<'pen' | 'highlighter' | 'eraser'>('pen');
  const [annotationColor, setAnnotationColor] = useState<string>('#ef4444');
  const [annotationSize, setAnnotationSize] = useState<number>(4);
  const [isDrawing, setIsDrawing] = useState(false);
  const annotationCanvasRef = useRef<HTMLCanvasElement | null>(null);
  // Draggable toolbar position
  const [toolbarPos, setToolbarPos] = useState<{x: number; y: number}>({ x: 16, y: 16 });
  const isDraggingToolbar = useRef(false);
  const dragOffset = useRef<{x: number; y: number}>({ x: 0, y: 0 });
  const [isShareBarMinimized, setIsShareBarMinimized] = useState(false);

  // Interactive Whiteboard State (سبورة بيضاء تفاعلية)
  const [isWhiteboardActive, setIsWhiteboardActive] = useState(false);
  const whiteboardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [wbTool, setWbTool] = useState<'pen' | 'highlighter' | 'eraser'>('pen');
  const [wbColor, setWbColor] = useState('#ef4444');
  const [wbSize, setWbSize] = useState(4);
  const [isWbDrawing, setIsWbDrawing] = useState(false);
  const wbLastPoint = useRef<{x: number; y: number} | null>(null);

  // File Sharing State (مشاركة ملف - PDF / صورة / عرض تقديمي)
  const [sharedFile, setSharedFile] = useState<{name: string; type: string; url: string} | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Active Stage Media View Switcher ('whiteboard' | 'file')
  const [activeStageView, setActiveStageView] = useState<'whiteboard' | 'file'>('whiteboard');

  // Recording State (تسجيل الحصة وحفظها على الجهاز)
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);

  // LiveKit Room & WebRTC Refs
  const roomRef = useRef<Room | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const screenVideoRef = useRef<HTMLVideoElement>(null);
  const screenAudioTrackRef = useRef<LocalAudioTrack | null>(null);
  const remoteVideosContainerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Stable refs to prevent LiveKit connection re-triggering on every state change
  const hasConnectedRef = useRef(false);
  const isSupervisorRef = useRef(false);
  const profileNameRef = useRef<string>('');
  const syncParticipantsRef = useRef<((room: Room) => void) | null>(null);

  // Real-Time Connected Participants & Chat
  const [participants, setParticipants] = useState<ParticipantInfo[]>([]);
  const [guestJoinRequests, setGuestJoinRequests] = useState<GuestJoinRequest[]>([]);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  const isSupervisorForThisClass =
    isSuperAdmin ||
    (isCountrySupervisor && (userCountry === classData?.countryId || profile?.assignedCountry === classData?.countryId)) ||
    (isTeacher && user?.uid === classData?.supervisorId);

  // Keep stable refs up-to-date every render (used inside LiveKit connection effect to avoid re-connection)
  isSupervisorRef.current = isSupervisorForThisClass;
  profileNameRef.current = profile?.displayName || user?.displayName || (isSupervisorForThisClass ? 'المشرف المعتمد' : 'طالب');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 4000);
  };

  // Dedicated track attachment for Screen Share (attaches track whenever video element is mounted)
  useEffect(() => {
    const el = screenVideoRef.current;
    if (el && screenTrack) {
      screenTrack.attach(el);
      el.play().catch(() => {});
      return () => {
        screenTrack.detach(el);
      };
    }
  }, [screenTrack, isScreenSharing]);

  // Fullscreen event listener to keep state perfectly synchronized
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
    };
  }, []);

  // 1. Fetch Class Data (Instant Cache + API)
  useEffect(() => {
    if (!classId) return;

    const loadClass = async () => {
      try {
        const headers = await withTimeout(
          getLiveClassAuthHeaders(user),
          10_000,
          'انتهت مهلة التحقق من تسجيل الدخول. حاول مرة أخرى.'
        );
        const res = await fetchWithTimeout(
          `/api/live-classes?id=${classId}`,
          { headers },
          12_000,
          'استغرق تحميل الحصة وقتًا طويلًا. تحقق من اتصالك وحاول مرة أخرى.'
        );
        const data = await res.json();
        if (data.success && Array.isArray(data.classes) && data.classes.length > 0) {
          const found = data.classes[0];
          setClassData(found);
          setErrorMsg('');
        } else {
          setClassData(null);
          setErrorMsg(data.error || 'الحصة غير موجودة أو ليس لديك صلاحية دخولها.');
        }
      } catch (error) {
        setClassData(null);
        setErrorMsg(error instanceof Error ? error.message : 'تعذر التحقق من صلاحية دخول الحصة.');
      } finally {
        setLoading(false);
      }
    };

    loadClass();
  }, [classId, user, router]);

  // 2. Fetch LiveKit Token immediately when classId becomes available (avoids waterfall delay)
  useEffect(() => {
    if (!classId || !user) return;

    let isMounted = true;
    const roomRefLocal = roomRef;

    const fetchLiveKitAndConnect = async () => {
      try {
        // Fetch token immediately without waiting for full classData
        const authHeaders = await withTimeout(
          getLiveClassAuthHeaders(user),
          10_000,
          'انتهت مهلة التحقق من تسجيل الدخول. Verify من اتصالك وحاول مرة أخرى.'
        );

        // Use classData roomName if available, otherwise use classId as fallback
        const roomName = classData?.roomName || `${classId}-live`;
        const tokenRes = await fetchWithTimeout('/api/livekit/token', {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ classId, roomName }),
        }, 12_000, 'استغرق تجهيز اتصال الحصة وقتًا طويلًا.حاول مرة أخرى.');

        const tokenData = await tokenRes.json();

        if (!isMounted) return;

        if (tokenRes.ok && tokenData?.token && tokenData?.serverUrl) {
          // Create and connect to LiveKit room immediately
          const room = new Room({
            adaptiveStream: true,
            dynacast: true,
            audioCaptureDefaults: {
              autoGainControl: true,
              echoCancellation: true,
              noiseSuppression: true,
            },
            videoCaptureDefaults: {
              resolution: { width: 1280, height: 720, frameRate: 30 },
            },
          });

          roomRefLocal.current = room;

          // Setup essential event listeners only
          room.on(RoomEvent.Connected, () => {
            if (!isMounted) return;
            setConnectionStatus('connected');
            setConnectionError('');
            showToast('🟢 تم الاتصال بالغرفة الافتراضية بنجاح!');
          });

          room.on(RoomEvent.Reconnecting, () => {
            if (!isMounted) return;
            setConnectionStatus('reconnecting');
            showToast('🔄 جاري إعادة الاتصال بالسيرفر...');
          });

          room.on(RoomEvent.Disconnected, () => {
            if (!isMounted) return;
            setConnectionStatus('disconnected');
            setConnectionError('انقطعت الاتصال بالحصة.');
          });

          // Connect with timeout
          await withTimeout(
            room.connect(tokenData.serverUrl, tokenData.token, {
              websocketTimeout: 10_000,
              peerConnectionTimeout: 15_000,
              maxRetries: 1,
            }),
            30_000,
            'انتهت مهلة الاتصال بغرفة الحصة.Verify من الشبكة وحاول مرة أخرى.'
          );

          if (isMounted) {
            setConnectionStatus('connected');
            // Send welcome message
            setMessages([
              {
                id: 'sys-welcome',
                senderId: 'system',
                senderName: 'نظام الهَدَّاف الافتراضي',
                senderRole: 'SUPER_ADMIN',
                text: `مرحباً بكم في حصة "${classData?.title || ''}". الميكروفون والكاميرا متاحان للمشاركة والتفاعل المباشر.`,
                timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
              },
            ]);
          }
        } else {
          const errorMsg = tokenData?.error || 'تعذر الحصول على تصريح الدخول';
          if (isMounted) {
            setConnectionStatus('disconnected');
            setConnectionError(errorMsg);
            showToast('⚠️ ' + errorMsg);
          }
        }
      } catch (err: any) {
        if (!isMounted) return;
        console.error('LiveKit connection error:', err);
        setConnectionStatus('disconnected');
        setConnectionError(err instanceof Error ? err.message : 'تعذر الاتصال بسيرفر البث.');
        showToast('⚠️ ' + (err instanceof Error ? err.message : 'تعذر الاتصال') + '.Verify من الإنترنت ثم أعد المحاولة.');
      }
    };

    void fetchLiveKitAndConnect();

    return () => {
      isMounted = false;
      if (roomRefLocal.current) {
        roomRefLocal.current.disconnect();
        roomRefLocal.current = null;
      }
    };
  }, [classId]);

  useEffect(() => {
    if (!classData?.id || !user) return;

    let active = true;
    let redirected = false;
    const verifyClassStillExists = async () => {
      try {
        const headers = await getLiveClassAuthHeaders(user);
        const response = await fetch(`/api/live-classes?id=${encodeURIComponent(classData.id)}`, { headers });
        if (active && !redirected && response.status === 404) {
          redirected = true;
          setToastMsg('تم حذف هذه الحصة، وسيتم إخراجك منها.');
          router.replace('/live-classes');
        }
      } catch (error) {
        console.error('Could not verify live class status:', error);
      }
    };

    const interval = setInterval(verifyClassStillExists, 30000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [classData?.id, user, router]);

  useEffect(() => {
    if (!classData?.id || classData.studentAccessMode !== 'guest' || !isSupervisorForThisClass || !user) {
      setGuestJoinRequests([]);
      return;
    }

    let active = true;
    const loadRequests = async () => {
      try {
        const headers = await getLiveClassAuthHeaders(user);
        const response = await fetch('/api/live-classes/guest', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'list', classId: classData.id }),
        });
        const data = await response.json();
        if (active && response.ok) setGuestJoinRequests(data.requests || []);
      } catch {
        if (active) setGuestJoinRequests([]);
      }
    };

    void loadRequests();
    const interval = setInterval(loadRequests, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [classData?.id, classData?.studentAccessMode, isSupervisorForThisClass, user]);

  const respondToGuestRequest = async (requestId: string, action: 'approve' | 'reject') => {
    if (!classData || !user) return;
    try {
      const headers = await getLiveClassAuthHeaders(user);
      const response = await fetch('/api/live-classes/guest', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, classId: classData.id, requestId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر تحديث طلب الضيف.');
      setGuestJoinRequests((current) => current.filter((item) => item.id !== requestId));
      showToast(action === 'approve' ? 'تمت الموافقة على دخول الضيف.' : 'تم رفض طلب دخول الضيف.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'تعذر تحديث طلب الضيف.');
    }
  };

  // Update participants list helper
  const syncParticipantsList = useCallback((room: Room) => {
    const list: ParticipantInfo[] = [];

    // Helper to get video track
    const getParticipantVideoTrack = (p: Participant): Track | undefined => {
      for (const pub of Array.from(p.videoTrackPublications.values())) {
        if (pub.track && pub.source !== Track.Source.ScreenShare) {
          return pub.track;
        }
      }
      return undefined;
    };

    // 1. Local Participant
    if (room.localParticipant) {
      const lp = room.localParticipant;
      let meta: any = {};
      try { meta = JSON.parse(lp.metadata || '{}'); } catch {}
      const vTrack = getParticipantVideoTrack(lp);
      list.push({
        identity: lp.identity,
        name: lp.name || profile?.displayName || user?.displayName || (isSupervisorForThisClass ? 'المشرف المعتمد' : 'طالب'),
        role: meta.role || (isSuperAdmin ? 'SUPER_ADMIN' : isCountrySupervisor ? 'COUNTRY_SUPERVISOR' : 'STUDENT'),
        isHost: isSupervisorForThisClass,
        isAudioOn: lp.isMicrophoneEnabled,
        isVideoOn: lp.isCameraEnabled,
        isSpeaking: lp.isSpeaking,
        videoTrack: vTrack,
        participant: lp
      });
    }

    // 2. Remote Participants
    room.remoteParticipants.forEach((rp) => {
      let meta: any = {};
      try { meta = JSON.parse(rp.metadata || '{}'); } catch {}
      const isRemoteHost = meta.role === 'SUPER_ADMIN' || meta.role === 'COUNTRY_SUPERVISOR' || meta.role === 'TEACHER';
      const vTrack = getParticipantVideoTrack(rp);
      list.push({
        identity: rp.identity,
        name: rp.name || 'مشارك',
        role: meta.role || 'STUDENT',
        isHost: isRemoteHost,
        isAudioOn: rp.isMicrophoneEnabled,
        isVideoOn: rp.isCameraEnabled,
        isSpeaking: rp.isSpeaking,
        videoTrack: vTrack,
        participant: rp
      });
    });

    setParticipants(list);
  }, [isSupervisorForThisClass, isSuperAdmin, isCountrySupervisor, isTeacher, profile, user]);

  const attendeesCountSyncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueAttendeesCountSync = useCallback((room: Room) => {
    if (!isSupervisorForThisClass || !classData?.id || !user) return;
    if (attendeesCountSyncTimer.current) clearTimeout(attendeesCountSyncTimer.current);
    attendeesCountSyncTimer.current = setTimeout(() => {
      void (async () => {
        try {
          const headers = await getLiveClassAuthHeaders(user);
          const response = await fetch('/api/live-classes', {
            method: 'PUT',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: classData.id,
              updates: { attendeesCount: room.remoteParticipants.size + 1 },
            }),
          });
          if (!response.ok) {
            console.error('Could not update live class attendee count.');
          }
        } catch (error) {
          console.error('Could not update live class attendee count:', error);
        }
      })();
    }, 500);
  }, [classData?.id, isSupervisorForThisClass, user]);

  useEffect(() => () => {
    if (attendeesCountSyncTimer.current) clearTimeout(attendeesCountSyncTimer.current);
  }, []);

  // Keep ref synced so connection effect uses latest without re-connecting
  syncParticipantsRef.current = syncParticipantsList;

  // 2. Connect to LiveKit Cloud Serverless WebRTC Room
  useEffect(() => {
    if (!classData?.id) return;

    let isMounted = true;
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: {
        autoGainControl: true,
        echoCancellation: true,
        noiseSuppression: true
      },
      videoCaptureDefaults: {
        resolution: { width: 1280, height: 720, frameRate: 30 }
      }
    });

    roomRef.current = room;

    const connectToLiveKit = async () => {
      try {
        setConnectionStatus('connecting');
        setConnectionError('');
        const roomName = classData.roomName;

        // 1. Fetch Secure LiveKit Access Token
        const authHeaders = await withTimeout(
          getLiveClassAuthHeaders(user),
          10_000,
          'انتهت مهلة تسجيل الدخول. تحقق من اتصالك وحاول مرة أخرى.'
        );
        const tokenRes = await fetchWithTimeout('/api/livekit/token', {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            classId: classData.id,
            roomName,
          })
        }, 12_000, 'استغرق تجهيز اتصال الحصة وقتًا طويلًا. حاول مرة أخرى.');

        const tokenData = await tokenRes.json();
        if (!tokenData.token || !tokenData.serverUrl) {
          throw new Error(tokenData.error || 'تعذر استخراج تصريح الدخول إلى سيرفر البث');
        }

        if (!isMounted) return;

        // 2. Setup Room Event Listeners
        room
          .on(RoomEvent.Connected, () => {
            if (!isMounted) return;
            setConnectionStatus('connected');
            setConnectionError('');
            showToast('🟢 تم الاتصال بالغرفة الافتراضية بنجاح!');
            syncParticipantsRef.current?.(room);
            queueAttendeesCountSync(room);

            // Transition class status to 'live'
            if (isSupervisorRef.current && (classData.status || '').toLowerCase() === 'scheduled') {
              setClassData(prev => prev ? { ...prev, status: 'live' } : null);
              void (async () => {
                try {
                  const headers = await getLiveClassAuthHeaders(user);
                  const response = await fetch('/api/live-classes', {
                    method: 'PUT',
                    headers: { ...headers, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ id: classData.id, status: 'live' }),
                  });
                  if (!response.ok) console.error('Could not mark live class as started.');
                } catch (error) {
                  console.error('Could not mark live class as started:', error);
                }
              })();
            }
          })
          .on(RoomEvent.Reconnecting, () => {
            if (!isMounted) return;
            setConnectionStatus('reconnecting');
            showToast('🔄 جاري إعادة الاتصال بالسيرفر...');
          })
          .on(RoomEvent.Reconnected, () => {
            if (!isMounted) return;
            setConnectionStatus('connected');
            showToast('🟢 تم استعادة الاتصال بالغرفة!');
            syncParticipantsRef.current?.(room);
          })
          .on(RoomEvent.Disconnected, () => {
            if (!isMounted) return;
            setConnectionStatus('disconnected');
            setConnectionError('انقطع الاتصال بالحصة. تحقق من الإنترنت ثم أعد المحاولة.');
          })
          .on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
            if (!isMounted) return;
            syncParticipantsRef.current?.(room);
            queueAttendeesCountSync(room);
            showToast(`👋 انضم ${p.name || 'مشارك جديد'} إلى الحصة`);
          })
          .on(RoomEvent.ParticipantDisconnected, () => {
            if (!isMounted) return;
            syncParticipantsRef.current?.(room);
            queueAttendeesCountSync(room);
          })
          .on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
            if (!isMounted) return;
            setActiveSpeakerId(speakers.length > 0 ? speakers[0].identity : null);
            syncParticipantsRef.current?.(room);
          })
          .on(RoomEvent.TrackSubscribed, (track: RemoteTrack, publication, participant: RemoteParticipant) => {
            if (!isMounted) return;
            if (track.kind === Track.Kind.Audio) {
              const audioElement = track.attach();
              audioElement.id = `audio_${participant.identity}`;
              document.body.appendChild(audioElement);
            }
            if (track.kind === Track.Kind.Video && publication.source === Track.Source.ScreenShare) {
              setScreenTrack(track);
              setIsScreenSharing(true);
              setScreenSharePresenter(participant.name || 'مشارك');
            }
            syncParticipantsRef.current?.(room);
          })
          .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, publication, participant: RemoteParticipant) => {
            if (!isMounted) return;
            track.detach();
            const el = document.getElementById(`audio_${participant.identity}`);
            if (el) el.remove();
            if (publication.source === Track.Source.ScreenShare) {
              setScreenTrack(null);
              setIsScreenSharing(false);
              setScreenSharePresenter('');
            }
            syncParticipantsRef.current?.(room);
          })
          .on(RoomEvent.LocalTrackPublished, (publication) => {
            if (!isMounted) return;
            if (publication.source === Track.Source.ScreenShare && publication.track) {
              setScreenTrack(publication.track);
              setIsScreenSharing(true);
              setScreenSharePresenter(profileNameRef.current);
            }
            syncParticipantsRef.current?.(room);
          })
          .on(RoomEvent.LocalTrackUnpublished, (publication) => {
            if (!isMounted) return;
            if (publication.source === Track.Source.ScreenShare) {
              setScreenTrack(null);
              setIsScreenSharing(false);
              setScreenSharePresenter('');
            }
            syncParticipantsRef.current?.(room);
          })
          .on(RoomEvent.TrackMuted, () => syncParticipantsRef.current?.(room))
          .on(RoomEvent.TrackUnmuted, () => syncParticipantsRef.current?.(room))
          .on(RoomEvent.DataReceived, (payload: Uint8Array) => {
            if (!isMounted) return;
            try {
              const text = new TextDecoder().decode(payload);
              const data = JSON.parse(text);
              if (data.type === 'chat') {
                setMessages(prev => [...prev, data.message]);
              } else if (data.type === 'hand_raise') {
                showToast(`✋ ${data.name} يطلب الإذن بالتحدث!`);
              } else if (data.type === 'screen_perm') {
                setAllowStudentScreenShare(!!data.allowed);
                showToast(data.allowed ? '🔓 سمح المشرف للطلاب بمشاركة الشاشة' : '🔒 قفل المشرف مشاركة الشاشة للطلاب');
              } else if (data.type === 'mute_all') {
                if (room.localParticipant.isMicrophoneEnabled) {
                  room.localParticipant.setMicrophoneEnabled(false);
                  setIsMicOn(false);
                  showToast('🔇 قام المشرف بكتم صوت الجميع');
                }
              } else if (data.type === 'class_deleted') {
                showToast('⚠️ قام المشرف بحذف هذه الحصة');
                setTimeout(() => { router.push('/live-classes'); }, 1500);
              } else if (data.type === 'whiteboard_open') {
                setIsWhiteboardActive(true);
                setActiveStageView('whiteboard');
                showToast('📋 فتح المشرف السبورة البيضاء التفاعلية');
              } else if (data.type === 'whiteboard_close') {
                setIsWhiteboardActive(false);
                showToast('📋 أغلق المشرف السبورة البيضاء');
              } else if (data.type === 'stage_view_switch') {
                if (data.view === 'whiteboard' || data.view === 'file') {
                  setActiveStageView(data.view);
                  showToast(data.view === 'whiteboard' ? '📋 انتقل المشرف إلى السبورة البيضاء' : '📄 انتقل المشرف إلى الملف المشارك');
                }
              } else if (data.type === 'whiteboard_stroke') {
                // Render remote stroke on whiteboard
                const canvas = whiteboardCanvasRef.current;
                if (canvas && data.stroke?.points?.length > 1) {
                  const ctx = canvas.getContext('2d');
                  if (ctx) {
                    ctx.beginPath();
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    if (data.stroke.tool === 'eraser') {
                      ctx.globalCompositeOperation = 'destination-out';
                      ctx.lineWidth = data.stroke.size * 7;
                      ctx.strokeStyle = 'rgba(0,0,0,1)';
                    } else if (data.stroke.tool === 'highlighter') {
                      ctx.globalCompositeOperation = 'source-over';
                      ctx.lineWidth = data.stroke.size * 4.5;
                      ctx.strokeStyle = data.stroke.color + '55';
                    } else {
                      ctx.globalCompositeOperation = 'source-over';
                      ctx.lineWidth = data.stroke.size;
                      ctx.strokeStyle = data.stroke.color;
                    }
                    const pts = data.stroke.points;
                    ctx.moveTo(pts[0][0], pts[0][1]);
                    for (let i = 1; i < pts.length; i++) {
                      ctx.lineTo(pts[i][0], pts[i][1]);
                    }
                    ctx.stroke();
                    ctx.closePath();
                    ctx.globalCompositeOperation = 'source-over';
                  }
                }
              } else if (data.type === 'whiteboard_clear') {
                const canvas = whiteboardCanvasRef.current;
                if (canvas) {
                  const ctx = canvas.getContext('2d');
                  if (ctx) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                  }
                }
                showToast('🧹 مسح المشرف السبورة');
              } else if (data.type === 'file_share') {
                setSharedFile(data.file);
                setActiveStageView('file');
                // Clear any previous annotations when new file is shared
                const canvas = annotationCanvasRef.current;
                if (canvas) {
                  const ctx = canvas.getContext('2d');
                  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                }
                showToast(`📄 المشرف شارك ملف: ${data.file.name}`);
              } else if (data.type === 'file_close') {
                setSharedFile(null);
                // Clear annotations when file is closed
                const canvas = annotationCanvasRef.current;
                if (canvas) {
                  const ctx = canvas.getContext('2d');
                  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                }
                showToast('📄 أغلق المشرف الملف المشارك');
              } else if (data.type === 'file_annotation_stroke') {
                // Render received annotation stroke on local annotation canvas
                const canvas = annotationCanvasRef.current;
                if (!canvas) return;
                const ctx = canvas.getContext('2d');
                if (!ctx) return;
                const s = data.stroke;
                // Scale coordinates to match local canvas size
                const scaleX = canvas.width / (s.canvasW || canvas.width);
                const scaleY = canvas.height / (s.canvasH || canvas.height);
                ctx.lineCap = 'round'; ctx.lineJoin = 'round';
                if (s.tool === 'eraser') {
                  ctx.globalCompositeOperation = 'destination-out';
                  ctx.lineWidth = s.size * 7;
                  ctx.strokeStyle = 'rgba(0,0,0,1)';
                } else if (s.tool === 'highlighter') {
                  ctx.globalCompositeOperation = 'source-over';
                  ctx.lineWidth = s.size * 4.5;
                  ctx.strokeStyle = (s.color || '#ffff00') + '55';
                } else {
                  ctx.globalCompositeOperation = 'source-over';
                  ctx.lineWidth = s.size;
                  ctx.strokeStyle = s.color || '#ef4444';
                }
                ctx.beginPath();
                ctx.moveTo(s.points[0][0] * scaleX, s.points[0][1] * scaleY);
                ctx.lineTo(s.points[1][0] * scaleX, s.points[1][1] * scaleY);
                ctx.stroke();
                ctx.globalCompositeOperation = 'source-over';
              } else if (data.type === 'file_annotation_clear') {
                const canvas = annotationCanvasRef.current;
                if (canvas) {
                  const ctx = canvas.getContext('2d');
                  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
                }
                showToast('🧹 مسح المشرف كل الرسومات من الشاشة');
              }
            } catch {}
          });

        // 3. Connect to LiveKit Cloud
        await withTimeout(
          room.connect(tokenData.serverUrl, tokenData.token, {
            websocketTimeout: 10_000,
            peerConnectionTimeout: 15_000,
            maxRetries: 1,
          }),
          30_000,
          'انتهت مهلة الاتصال بغرفة الحصة. تحقق من الشبكة وحاول مرة أخرى.'
        );

        // Initial welcome message
        setMessages([
          {
            id: 'sys-welcome',
            senderId: 'system',
            senderName: 'نظام الهَدَّاف الافتراضي',
            senderRole: 'SUPER_ADMIN',
            text: `مرحباً بكم في حصة "${classData.title}". الميكروفون والكاميرا متاحان للمشاركة والتفاعل المباشر.`,
            timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
          }
        ]);
      } catch (err: unknown) {
        console.error('LiveKit connection error:', err);
        if (isMounted) {
          setConnectionStatus('disconnected');
          setConnectionError(err instanceof Error ? err.message : 'تعذر الاتصال بسيرفر البث.');
          showToast('⚠️ تعذر الاتصال. تحقق من الإنترنت ثم أعد المحاولة.');
          try {
            await room.disconnect();
          } catch (disconnectError) {
            console.error('Could not clean up failed LiveKit connection:', disconnectError);
          }
        }
      }
    };

    connectToLiveKit();

    return () => {
      isMounted = false;
      if (room) {
        room.disconnect();
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [classData?.id, user?.uid, connectionAttempt]);

  // Scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // 3. Microphone Toggle & Publish to LiveKit Cloud
  const toggleMic = async () => {
    const room = roomRef.current;
    if (isMicOn) {
      // Turn OFF
      if (room && room.localParticipant) {
        await room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
      }
      setIsMicOn(false);
      showToast('🔇 تم كتم الميكروفون');
    } else {
      // Turn ON
      try {
        if (room && room.localParticipant) {
          await room.localParticipant.setMicrophoneEnabled(true);
        }
        setIsMicOn(true);
        showToast('🎙️ تم تشغيل الميكروفون — صوتك مسموع لجميع الحاضرين');
      } catch (err) {
        alert('تعذر الوصول إلى الميكروفون. يرجى منح الإذن للمتصفح.');
      }
    }
    if (room) syncParticipantsList(room);
  };

  // 4. Camera Toggle & Publish to LiveKit Cloud
  const toggleCamera = async () => {
    const room = roomRef.current;
    if (isCamOn) {
      // Turn OFF
      if (room && room.localParticipant) {
        await room.localParticipant.setCameraEnabled(false).catch(() => {});
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = null;
      }
      setIsCamOn(false);
      showToast('📷 تم إيقاف الكاميرا');
    } else {
      // Turn ON
      try {
        if (room && room.localParticipant) {
          const trackPublication = await room.localParticipant.setCameraEnabled(true);
          if (trackPublication && trackPublication.videoTrack && localVideoRef.current) {
            trackPublication.videoTrack.attach(localVideoRef.current);
          }
        }
        setIsCamOn(true);
        showToast('📹 تم تشغيل الكاميرا بنجاح');
      } catch (err) {
        alert('تعذر فتح الكاميرا. يرجى منح الإذن للمتصفح.');
      }
    }
    if (room) syncParticipantsList(room);
  };

  // 5. Screen Share Toggle — بث الشاشة + الصوت الداخلي للنظام والصوت الخارجي (المايك)
  const toggleScreenShare = async () => {
    const room = roomRef.current;

    // ─── STOP sharing ───────────────────────────────────────────────────────
    if (isScreenSharing) {
      if (room?.localParticipant) {
        await room.localParticipant.setScreenShareEnabled(false).catch(() => {});
        if (screenAudioTrackRef.current) {
          try {
            await room.localParticipant.unpublishTrack(screenAudioTrackRef.current);
            screenAudioTrackRef.current.stop();
          } catch {}
          screenAudioTrackRef.current = null;
        }
      }
      if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
      setScreenTrack(null);
      setIsScreenSharing(false);
      setScreenSharePresenter('');
      showToast('⏹️ تم إيقاف مشاركة الشاشة');
      return;
    }

    // ─── Permission check ────────────────────────────────────────────────────
    if (!isSupervisorForThisClass && !allowStudentScreenShare) {
      showToast('🔒 مشاركة الشاشة مقفلة حالياً من قبل المشرف');
      return;
    }

    if (!room?.localParticipant) {
      showToast('⚠️ لم يتم الاتصال بالغرفة بعد — انتظر قليلاً');
      return;
    }
    if (room.state !== 'connected') {
      showToast('⚠️ الاتصال بالحصة غير مستقر — انتظر حتى يعود الاتصال.');
      return;
    }

    showToast('⏳ جاري طلب إذن مشاركة الشاشة وبث الصوت...');

    // Helper: Make sure microphone remains unmuted / active during screen share so external audio works
    const ensureMicActive = async () => {
      try {
        if (!isMicOn && room?.localParticipant) {
          await room.localParticipant.setMicrophoneEnabled(true);
          setIsMicOn(true);
        }
      } catch (micErr) {
        console.warn('Could not auto-enable mic for screen share:', micErr);
      }
    };

    // ─── Strategy 1: LiveKit native setScreenShareEnabled with system audio ──
    try {
      const pub = await room.localParticipant.setScreenShareEnabled(true, {
        audio: true, // بث صوت النظام الداخلي (System/Tab audio)
        contentHint: 'detail',
      });
      const screenPublication = pub || Array.from(room.localParticipant.videoTrackPublications.values())
        .find((publication) => publication.source === Track.Source.ScreenShare);
      if (!screenPublication?.videoTrack) {
        throw new Error('LiveKit did not publish the captured screen track.');
      }

      // Ensure microphone is active for simultaneous voice/external narration
      await ensureMicActive();

      const mediaTrack = screenPublication.videoTrack.mediaStreamTrack;
      if (mediaTrack) {
        mediaTrack.onended = () => {
          setScreenTrack(null);
          setIsScreenSharing(false);
          setScreenSharePresenter('');
          if (screenAudioTrackRef.current && room.localParticipant) {
            try {
              room.localParticipant.unpublishTrack(screenAudioTrackRef.current);
              screenAudioTrackRef.current.stop();
            } catch {}
            screenAudioTrackRef.current = null;
          }
          room.localParticipant?.setScreenShareEnabled(false).catch(() => {});
        };
      }
      setScreenTrack(screenPublication.videoTrack);
      setIsScreenSharing(true);
      setScreenSharePresenter(profileNameRef.current);
      showToast('🖥️ تم بدء مشاركة الشاشة وصوت الجهاز والمايك لجميع الحاضرين 🔊');
      return; // success — exit
    } catch (err1: any) {
      // If user explicitly cancelled or denied permission — stop here
      if (err1?.name === 'AbortError' || err1?.name === 'NotAllowedError' || err1?.name === 'PermissionDeniedError') {
        if (err1?.name !== 'AbortError') {
          showToast('❌ رُفض إذن مشاركة الشاشة — اضغط "السماح" مع تفعيل خيار مشاركة الصوت');
        }
        return;
      }
      console.warn('LiveKit setScreenShareEnabled audio+video attempt failed, trying fallback:', err1?.name);
    }

    // ─── Strategy 2: Direct getDisplayMedia with audio capture + manual publish ──
    try {
      if (typeof navigator?.mediaDevices?.getDisplayMedia !== 'function') {
        showToast('📱 متصفحك لا يدعم مشاركة الشاشة — يرجى استخدام متصفح Google Chrome');
        return;
      }

      let stream: MediaStream;
      let hasCapturedAudio = false;

      try {
        // Try requesting both video and audio (tab/system audio)
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: 15, max: 30 },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: true,
        });
        hasCapturedAudio = stream.getAudioTracks().length > 0;
      } catch (audioReqErr: any) {
        // In some mobile/browser versions requesting audio: true might fail, retry without audio constraint
        if (audioReqErr?.name === 'AbortError' || audioReqErr?.name === 'NotAllowedError') {
          throw audioReqErr;
        }
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: 15, max: 30 },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      }

      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        showToast('⚠️ لم يتم الحصول على بث الشاشة');
        return;
      }

      // Publish screen video track
      const localVidTrack = new LocalVideoTrack(videoTrack, undefined, false);
      await room.localParticipant.publishTrack(localVidTrack, {
        source: Track.Source.ScreenShare,
        simulcast: false,
      });

      // If internal/tab audio was captured, publish it as ScreenShareAudio
      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        try {
          const localAudTrack = new LocalAudioTrack(audioTrack, undefined, false);
          await room.localParticipant.publishTrack(localAudTrack, {
            source: Track.Source.ScreenShareAudio,
          });
          screenAudioTrackRef.current = localAudTrack;
        } catch (audPubErr) {
          console.warn('Could not publish screen audio track:', audPubErr);
        }
      }

      // Ensure microphone is active for external voice narration
      await ensureMicActive();

      setScreenTrack(localVidTrack);
      setIsScreenSharing(true);
      setScreenSharePresenter(profileNameRef.current);
      showToast(
        hasCapturedAudio
          ? '🖥️ تم بدء مشاركة الشاشة مع بث الصوت الداخلي وصوت المايك 🔊'
          : '🖥️ تم بدء مشاركة الشاشة وصوت المايك مفعّل 🎙️'
      );

      // Listen for the browser "stop sharing" native button
      videoTrack.onended = async () => {
        try { await room.localParticipant.unpublishTrack(localVidTrack); } catch {}
        if (screenAudioTrackRef.current && room.localParticipant) {
          try {
            await room.localParticipant.unpublishTrack(screenAudioTrackRef.current);
            screenAudioTrackRef.current.stop();
          } catch {}
          screenAudioTrackRef.current = null;
        }
        setScreenTrack(null);
        setIsScreenSharing(false);
        setScreenSharePresenter('');
        showToast('⏹️ انتهت مشاركة الشاشة');
      };
    } catch (err2: any) {
      if (err2?.name === 'AbortError') return; // user cancelled
      if (err2?.name === 'NotAllowedError' || err2?.name === 'PermissionDeniedError') {
        showToast('❌ رُفض إذن مشاركة الشاشة — اضغط "السماح" مع تحديد "مشاركة صوت النظام" إذا رغبت');
      } else if (err2?.name === 'NotSupportedError') {
        showToast('📱 متصفحك لا يدعم مشاركة الشاشة بعد — جرّب Chrome 92 أو أحدث');
      } else {
        showToast('⚠️ تعذرت مشاركة الشاشة — تأكد من إذن التسجيل في إعدادات الجهاز');
      }
      console.warn('Direct getDisplayMedia error:', err2);
    }
  };

  // Supervisor Screen Share Permission Toggle
  const toggleStudentScreenPermission = () => {
    if (!isSupervisorForThisClass) return;
    const newPerm = !allowStudentScreenShare;
    setAllowStudentScreenShare(newPerm);
    const room = roomRef.current;
    if (room && room.localParticipant) {
      const payload = new TextEncoder().encode(JSON.stringify({
        type: 'screen_perm',
        allowed: newPerm
      }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
    showToast(newPerm ? '🔓 تم السماح للطلاب بمشاركة الشاشة' : '🔒 تم قفل مشاركة الشاشة للطلاب');
  };

  // Ref to track last annotation point for broadcasting segments
  const lastAnnotationPoint = useRef<{x: number; y: number} | null>(null);

  // 6. Floating Annotation & Whiteboard Canvas Handlers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = annotationCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    const x = (clientX - rect.left) * (canvas.width / rect.width);
    const y = (clientY - rect.top) * (canvas.height / rect.height);

    ctx.beginPath();
    ctx.moveTo(x, y);
    lastAnnotationPoint.current = { x, y };
    setIsDrawing(true);
  };

  const drawOnCanvas = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = annotationCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    const x = (clientX - rect.left) * (canvas.width / rect.width);
    const y = (clientY - rect.top) * (canvas.height / rect.height);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (annotationTool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = annotationSize * 7;
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else if (annotationTool === 'highlighter') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = annotationSize * 4.5;
      ctx.strokeStyle = annotationColor + '55'; // ~35% opacity highlighter
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = annotationSize;
      ctx.strokeStyle = annotationColor;
    }

    ctx.lineTo(x, y);
    ctx.stroke();

    // ── Broadcast annotation strokes to all participants in real time ──
    const room = roomRef.current;
    if (room?.localParticipant && lastAnnotationPoint.current && isSupervisorForThisClass) {
      const payload = new TextEncoder().encode(JSON.stringify({
        type: 'file_annotation_stroke',
        stroke: {
          tool: annotationTool,
          color: annotationColor,
          size: annotationSize,
          points: [[lastAnnotationPoint.current.x, lastAnnotationPoint.current.y], [x, y]],
          canvasW: canvas.width || 1920,
          canvasH: canvas.height || 1080,
        }
      }));
      room.localParticipant.publishData(payload, { reliable: false }).catch(() => {});
    }

    lastAnnotationPoint.current = { x, y };
  };

  const stopDrawing = () => {
    if (!isDrawing) return;
    const canvas = annotationCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.closePath();
    setIsDrawing(false);
  };

  const clearAnnotationCanvas = () => {
    const canvas = annotationCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    // Broadcast clear event to all students and participants via WebRTC
    const room = roomRef.current;
    if (room?.localParticipant && isSupervisorForThisClass) {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'file_annotation_clear' }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
    showToast('🧹 تم مسح كل الرسومات والتحديدات عند جميع الحاضرين');
  };

  // ========== DRAGGABLE TOOLBAR HANDLERS (Pointer Events — works on desktop + mobile) ==========
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const handleToolbarPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDraggingToolbar.current = true;
    dragOffset.current = { x: e.clientX - toolbarPos.x, y: e.clientY - toolbarPos.y };
  };
  const handleToolbarPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingToolbar.current) return;
    e.preventDefault();
    const maxX = window.innerWidth - 60;
    const maxY = window.innerHeight - 60;
    setToolbarPos({
      x: Math.max(0, Math.min(e.clientX - dragOffset.current.x, maxX)),
      y: Math.max(0, Math.min(e.clientY - dragOffset.current.y, maxY))
    });
  };
  const handleToolbarPointerUp = () => { isDraggingToolbar.current = false; };

  // ========== INTERACTIVE WHITEBOARD HANDLERS (سبورة بيضاء تفاعلية) ==========
  const openWhiteboard = () => {
    setIsWhiteboardActive(true);
    // Init canvas with white background
    setTimeout(() => {
      const canvas = whiteboardCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      }
    }, 50);
    setActiveStageView('whiteboard');
    const room = roomRef.current;
    if (room?.localParticipant) {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'whiteboard_open' }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
    showToast('📋 تم فتح السبورة البيضاء — يمكنك الشرح والرسم الآن');
  };

  const closeWhiteboard = () => {
    setIsWhiteboardActive(false);
    if (sharedFile) {
      setActiveStageView('file');
    }
    const room = roomRef.current;
    if (room?.localParticipant) {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'whiteboard_close' }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
    showToast('📋 تم إغلاق السبورة البيضاء');
  };

  const switchStageView = (view: 'whiteboard' | 'file') => {
    setActiveStageView(view);
    const room = roomRef.current;
    if (room?.localParticipant) {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'stage_view_switch', view }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
  };

  const startWbDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isSupervisorForThisClass) return;
    const canvas = whiteboardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    const x = (clientX - rect.left) * (canvas.width / rect.width);
    const y = (clientY - rect.top) * (canvas.height / rect.height);
    ctx.beginPath();
    ctx.moveTo(x, y);
    wbLastPoint.current = { x, y };
    setIsWbDrawing(true);
  };

  const drawOnWhiteboard = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isWbDrawing || !isSupervisorForThisClass) return;
    const canvas = whiteboardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    const x = (clientX - rect.left) * (canvas.width / rect.width);
    const y = (clientY - rect.top) * (canvas.height / rect.height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (wbTool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = wbSize * 7; ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else if (wbTool === 'highlighter') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = wbSize * 4.5; ctx.strokeStyle = wbColor + '55';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.lineWidth = wbSize; ctx.strokeStyle = wbColor;
    }
    ctx.lineTo(x, y);
    ctx.stroke();
    // Broadcast stroke segment in real-time
    const room = roomRef.current;
    if (room?.localParticipant && wbLastPoint.current) {
      const payload = new TextEncoder().encode(JSON.stringify({
        type: 'whiteboard_stroke',
        stroke: { tool: wbTool, color: wbColor, size: wbSize, points: [[wbLastPoint.current.x, wbLastPoint.current.y], [x, y]] }
      }));
      room.localParticipant.publishData(payload, { reliable: false }).catch(() => {});
    }
    wbLastPoint.current = { x, y };
  };

  const stopWbDrawing = () => {
    if (!isWbDrawing) return;
    const canvas = whiteboardCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) { ctx.closePath(); ctx.globalCompositeOperation = 'source-over'; }
    }
    wbLastPoint.current = null;
    setIsWbDrawing(false);
  };

  const clearWhiteboard = () => {
    const canvas = whiteboardCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
    }
    const room = roomRef.current;
    if (room?.localParticipant) {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'whiteboard_clear' }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
    showToast('🧹 تم مسح السبورة البيضاء');
  };

  // ========== FILE SHARING HANDLERS — Upload directly to Cloudinary then share URL ==========
  const handleFileShare = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const room = roomRef.current;
    if (!room?.localParticipant || room.state !== 'connected') {
      showToast('لا يمكن مشاركة الملف قبل الاتصال بالحصة.');
      return;
    }

    // Limit to 25MB
    if (file.size > 25 * 1024 * 1024) {
      showToast('⚠️ حجم الملف كبير جداً — الحد الأقصى 25 ميجابايت');
      return;
    }

    showToast('⏳ جاري رفع الملف وتجهيزه للعرض عند جميع الطلاب...');

    try {
      if (!user || !classId) {
        throw new Error('تعذر التحقق من صلاحية مشاركة الملف.');
      }

      const authHeaders = await getLiveClassAuthHeaders(user);
      const signatureResponse = await fetch('/api/live-classes/upload-signature', {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId }),
      });
      const signatureData = await signatureResponse.json();
      if (!signatureResponse.ok) {
        throw new Error(signatureData.error || 'تعذر التحقق من صلاحية رفع الملف.');
      }

      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const initialResourceType = isPdf
        ? 'image'
        : file.type.startsWith('image/')
          ? 'image'
          : file.type.startsWith('video/')
            ? 'video'
            : 'raw';
      const resourceTypes = isPdf ? ['image', 'raw'] : [initialResourceType];
      let uploadData: { secure_url?: string; url?: string; error?: { message?: string } } | undefined;
      let lastUploadError = 'تعذر رفع الملف إلى Cloudinary.';

      for (const resourceType of resourceTypes) {
        const uploadFormData = new FormData();
        uploadFormData.append('file', file);
        uploadFormData.append('api_key', signatureData.apiKey);
        uploadFormData.append('timestamp', String(signatureData.timestamp));
        uploadFormData.append('folder', signatureData.folder);
        uploadFormData.append('signature', signatureData.signature);

        const uploadResponse = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(signatureData.cloudName)}/${resourceType}/upload`,
          { method: 'POST', body: uploadFormData }
        );
        const result = await uploadResponse.json();
        if (uploadResponse.ok && (result.secure_url || result.url)) {
          uploadData = result;
          break;
        }
        lastUploadError = result.error?.message || `فشل رفع الملف إلى Cloudinary (${uploadResponse.status}).`;
      }

      const fileUrl = uploadData?.secure_url || uploadData?.url;
      if (!fileUrl) throw new Error(lastUploadError);

      const fileInfo = {
        name: file.name,
        type: isPdf ? 'application/pdf' : file.type,
        url: fileUrl,
      };
      let isPublicHttpsUrl = false;
      try {
        isPublicHttpsUrl = new URL(fileUrl).protocol === 'https:';
      } catch {
        isPublicHttpsUrl = false;
      }
      if (!isPublicHttpsUrl) {
        throw new Error('رابط الملف غير صالح للمشاركة؛ يجب أن يكون رابطًا عامًا آمنًا.');
      }
      if (room.state !== 'connected' || !room.localParticipant) {
        throw new Error('انقطع الاتصال بالحصة أثناء رفع الملف؛ أعد المحاولة بعد الاتصال.');
      }
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'file_share', file: fileInfo }));
      await room.localParticipant.publishData(payload, { reliable: true });

      setSharedFile(fileInfo);
      setActiveStageView('file');
      showToast(`📄 تم مشاركة الملف بنجاح لجميع الحاضرين: ${file.name}`);
    } catch (err) {
      console.warn('File share error:', err);
      showToast(err instanceof Error ? err.message : 'فشلت مشاركة الملف — يرجى المحاولة مرة أخرى');
    }
  };

  const closeFileShare = () => {
    setSharedFile(null);
    if (isWhiteboardActive) {
      setActiveStageView('whiteboard');
    }
    const room = roomRef.current;
    if (room?.localParticipant) {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'file_close' }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
    showToast('📄 تم إغلاق الملف المشارك');
  };

  // ========== FLOATING PEN CONTROLLER OUTSIDE BROWSER (نافذة القلم العائمة خارج المتصفح فوق كل التطبيقات) ==========
  const openFloatingPenWindow = async () => {
    try {
      // 1. Try Document Picture-in-Picture API (Chrome 116+ Always-On-Top window over desktop apps)
      if (typeof window !== 'undefined' && 'documentPictureInPicture' in window) {
        const pipWin = await (window as any).documentPictureInPicture.requestWindow({
          width: 360,
          height: 480,
        });

        // Copy styles
        Array.from(document.styleSheets).forEach((styleSheet: any) => {
          try {
            const rules = styleSheet.cssRules ? Array.from(styleSheet.cssRules) : [];
            const cssRules = rules.map((rule: any) => rule.cssText).join('');
            const style = pipWin.document.createElement('style');
            style.textContent = cssRules;
            pipWin.document.head.appendChild(style);
          } catch (e) {
            const link = pipWin.document.createElement('link');
            if (styleSheet.href) {
              link.rel = 'stylesheet';
              link.type = styleSheet.type;
              link.href = styleSheet.href;
              pipWin.document.head.appendChild(link);
            }
          }
        });

        pipWin.document.body.innerHTML = `
          <div style="background:#0f172a;color:#fff;font-family:sans-serif;height:100vh;display:flex;flex-direction:column;padding:12px;box-sizing:border-box;direction:rtl;user-select:none;">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;border-bottom:1px solid #334155;padding-bottom:6px;">
              <span style="font-size:12px;font-weight:bold;color:#38bdf8;">✏️ قلم الشاشة العائم (Always on Top)</span>
              <span style="font-size:10px;background:#059669;padding:2px 6px;border-radius:6px;color:#fff;font-weight:bold;">متصل بالطلاب</span>
            </div>
            <div style="display:flex;gap:6px;margin-bottom:8px;">
              <button id="pip-pen" style="flex:1;padding:8px;border-radius:8px;background:#10b981;color:#fff;border:none;font-size:12px;font-weight:bold;cursor:pointer;">قلم</button>
              <button id="pip-highlighter" style="flex:1;padding:8px;border-radius:8px;background:#334155;color:#fff;border:none;font-size:12px;font-weight:bold;cursor:pointer;">تظليل</button>
              <button id="pip-eraser" style="flex:1;padding:8px;border-radius:8px;background:#334155;color:#fff;border:none;font-size:12px;font-weight:bold;cursor:pointer;">ممحاة</button>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:4px;margin-bottom:8px;background:#1e293b;padding:6px;border-radius:8px;">
              <span style="font-size:11px;color:#94a3b8;">الألوان:</span>
              <div id="pip-colors" style="display:flex;gap:6px;"></div>
            </div>
            <div style="flex:1;background:#020617;border:2px dashed #334155;border-radius:12px;position:relative;overflow:hidden;touch-action:none;">
              <canvas id="pip-canvas" style="width:100%;height:100%;cursor:crosshair;"></canvas>
              <div style="position:absolute;top:4px;right:4px;font-size:9px;color:#64748b;background:rgba(0,0,0,0.6);padding:2px 4px;border-radius:4px;">لوحة الرسم السريع</div>
            </div>
            <div style="display:flex;gap:6px;margin-top:8px;">
              <button id="pip-clear" style="flex:1;padding:6px;border-radius:8px;background:rgba(239,68,68,0.2);border:1px solid #ef4444;color:#fca5a5;font-size:11px;font-weight:bold;cursor:pointer;">🧹 مسح الرسم</button>
            </div>
          </div>
        `;

        const colors = ['#ef4444', '#eab308', '#10b981', '#38bdf8', '#f97316', '#ffffff'];
        const colorsContainer = pipWin.document.getElementById('pip-colors');
        let currentPipColor = annotationColor;
        let currentPipTool = 'pen';
        let currentPipSize = 4;

        colors.forEach((c: string) => {
          const btn = pipWin.document.createElement('button');
          btn.style.cssText = `width:20px;height:20px;border-radius:50%;background:${c};border:${currentPipColor === c ? '2px solid #fff' : '1px solid #475569'};cursor:pointer;`;
          btn.onclick = () => {
            currentPipColor = c;
            setAnnotationColor(c);
            colorsContainer?.querySelectorAll('button').forEach((b: any) => b.style.border = '1px solid #475569');
            btn.style.border = '2px solid #fff';
          };
          colorsContainer?.appendChild(btn);
        });

        const penBtn = pipWin.document.getElementById('pip-pen');
        const hlBtn = pipWin.document.getElementById('pip-highlighter');
        const erBtn = pipWin.document.getElementById('pip-eraser');
        const clearBtn = pipWin.document.getElementById('pip-clear');

        const updateToolUI = (tool: 'pen' | 'highlighter' | 'eraser') => {
          currentPipTool = tool;
          setAnnotationTool(tool);
          if (penBtn) penBtn.style.background = tool === 'pen' ? '#10b981' : '#334155';
          if (hlBtn) hlBtn.style.background = tool === 'highlighter' ? '#f59e0b' : '#334155';
          if (erBtn) erBtn.style.background = tool === 'eraser' ? '#ef4444' : '#334155';
        };

        if (penBtn) penBtn.onclick = () => updateToolUI('pen');
        if (hlBtn) hlBtn.onclick = () => updateToolUI('highlighter');
        if (erBtn) erBtn.onclick = () => updateToolUI('eraser');
        if (clearBtn) clearBtn.onclick = () => clearAnnotationCanvas();

        const pipCanvas = pipWin.document.getElementById('pip-canvas') as HTMLCanvasElement;
        if (pipCanvas) {
          pipCanvas.width = 1920;
          pipCanvas.height = 1080;
          const pipCtx = pipCanvas.getContext('2d');
          let isDrawingPip = false;
          let lastPipPt: { x: number; y: number } | null = null;

          const getPipPos = (e: MouseEvent | TouchEvent) => {
            const rect = pipCanvas.getBoundingClientRect();
            const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
            const clientY = 'touches' in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
            return {
              x: (clientX - rect.left) * (1920 / rect.width),
              y: (clientY - rect.top) * (1080 / rect.height)
            };
          };

          const handlePipStart = (e: any) => {
            isDrawingPip = true;
            const pt = getPipPos(e);
            lastPipPt = pt;
            if (pipCtx) {
              pipCtx.beginPath();
              pipCtx.moveTo(pt.x, pt.y);
            }
            const mainCanvas = annotationCanvasRef.current;
            if (mainCanvas) {
              const mainCtx = mainCanvas.getContext('2d');
              if (mainCtx) {
                mainCtx.beginPath();
                mainCtx.moveTo(pt.x, pt.y);
              }
            }
          };

          const handlePipMove = (e: any) => {
            if (!isDrawingPip || !lastPipPt) return;
            const pt = getPipPos(e);

            const drawStroke = (ctx: CanvasRenderingContext2D) => {
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              if (currentPipTool === 'eraser') {
                ctx.globalCompositeOperation = 'destination-out';
                ctx.lineWidth = currentPipSize * 7;
                ctx.strokeStyle = 'rgba(0,0,0,1)';
              } else if (currentPipTool === 'highlighter') {
                ctx.globalCompositeOperation = 'source-over';
                ctx.lineWidth = currentPipSize * 4.5;
                ctx.strokeStyle = currentPipColor + '55';
              } else {
                ctx.globalCompositeOperation = 'source-over';
                ctx.lineWidth = currentPipSize;
                ctx.strokeStyle = currentPipColor;
              }
              ctx.lineTo(pt.x, pt.y);
              ctx.stroke();
            };

            if (pipCtx) drawStroke(pipCtx);
            const mainCanvas = annotationCanvasRef.current;
            if (mainCanvas) {
              const mainCtx = mainCanvas.getContext('2d');
              if (mainCtx) drawStroke(mainCtx);
            }

            const room = roomRef.current;
            if (room?.localParticipant) {
              const payload = new TextEncoder().encode(JSON.stringify({
                type: 'file_annotation_stroke',
                stroke: {
                  tool: currentPipTool,
                  color: currentPipColor,
                  size: currentPipSize,
                  points: [[lastPipPt.x, lastPipPt.y], [pt.x, pt.y]],
                  canvasW: 1920,
                  canvasH: 1080
                }
              }));
              room.localParticipant.publishData(payload, { reliable: false }).catch(() => {});
            }

            lastPipPt = pt;
          };

          const handlePipEnd = () => {
            if (!isDrawingPip) return;
            isDrawingPip = false;
            lastPipPt = null;
            if (pipCtx) pipCtx.closePath();
            const mainCanvas = annotationCanvasRef.current;
            if (mainCanvas) {
              const mainCtx = mainCanvas.getContext('2d');
              if (mainCtx) mainCtx.closePath();
            }
          };

          pipCanvas.addEventListener('mousedown', handlePipStart);
          pipCanvas.addEventListener('mousemove', handlePipMove);
          pipCanvas.addEventListener('mouseup', handlePipEnd);
          pipCanvas.addEventListener('mouseleave', handlePipEnd);
          pipCanvas.addEventListener('touchstart', handlePipStart);
          pipCanvas.addEventListener('touchmove', handlePipMove);
          pipCanvas.addEventListener('touchend', handlePipEnd);
        }

        setIsAnnotationOpen(true);
        showToast('🌟 تم فتح نافذة القلم العائمة فوق الشاشة والتطبيقات بنجاح!');
        return;
      }

      setIsAnnotationOpen(true);
      showToast('✏️ تم تفعيل القلم العائم داخل الشاشة');
    } catch (e: any) {
      console.warn('Floating Pen error:', e);
      setIsAnnotationOpen(true);
      showToast('✏️ تم فتح القلم العائم');
    }
  };

  // 7. Student Raise Hand Broadcast
  const toggleRaiseHand = () => {
    const room = roomRef.current;
    const newState = !isHandRaised;
    setIsHandRaised(newState);

    if (newState) {
      showToast('✋ تم رفع اليد لطلب الكلمة من المشرف');
      if (room && room.localParticipant) {
        const payload = new TextEncoder().encode(JSON.stringify({
          type: 'hand_raise',
          name: profile?.displayName || user?.displayName || 'طالب'
        }));
        room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
      }
    }
  };

  // 8. RECORDING ENGINE — يعمل على الكمبيوتر، ويسجّل الكاميرا على الموبايل
  const startRecording = async () => {
    try {
      // Check MediaRecorder support
      if (typeof MediaRecorder === 'undefined') {
        showToast('⚠️ التسجيل غير مدعوم في هذا المتصفح — جرّب Chrome على الكمبيوتر');
        return;
      }

      let recordingStream: MediaStream | null = null;

      // Try to get screen share stream first (desktop)
      const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

      if (!isMobileDevice) {
        // Desktop: try to capture screen
        if (isScreenSharing && screenVideoRef.current && (screenVideoRef.current.srcObject as MediaStream)) {
          recordingStream = screenVideoRef.current.srcObject as MediaStream;
        } else if (localVideoRef.current && (localVideoRef.current.srcObject as MediaStream)) {
          recordingStream = localVideoRef.current.srcObject as MediaStream;
        } else {
          // Ask user to choose screen to record
          try {
            recordingStream = await navigator.mediaDevices.getDisplayMedia({
              video: { displaySurface: 'browser' } as any,
              audio: true
            });
          } catch {
            showToast('❌ رُفض إذن تسجيل الشاشة — اضغط "السماح" في نافذة الإذن');
            return;
          }
        }
      } else {
        // Mobile: record camera only (getDisplayMedia not available on most mobiles)
        if (localVideoRef.current && (localVideoRef.current.srcObject as MediaStream)) {
          recordingStream = localVideoRef.current.srcObject as MediaStream;
        } else {
          // Request camera access
          try {
            recordingStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          } catch {
            showToast('❌ تعذر الوصول للكاميرا — تحقق من إذن الكاميرا في إعدادات الجهاز');
            return;
          }
        }
        showToast('📱 على الموبايل: سيتم تسجيل الكاميرا فقط (مشاركة الشاشة غير متاحة)');
      }

      if (!recordingStream) {
        showToast('⚠️ لا يوجد مصدر فيديو للتسجيل — شغّل الكاميرا أو شارك الشاشة أولاً');
        return;
      }

      recordedChunksRef.current = [];
      const mimeTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
      const supportedType = mimeTypes.find(type => {
        try { return MediaRecorder.isTypeSupported(type); } catch { return false; }
      }) || '';

      const recorder = new MediaRecorder(recordingStream, supportedType ? { mimeType: supportedType } : {});
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) recordedChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const ext = supportedType.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(recordedChunksRef.current, { type: supportedType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        const dateStr = new Date().toISOString().slice(0, 10);
        const safeTitle = (classData?.title || 'حصة_الهدف').replace(/[^a-zA-Z0-9\u0600-\u06FF]/g, '_');
        a.download = `حصة_${safeTitle}_${dateStr}.${ext}`;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
        setIsRecording(false);
        setRecordingTime(0);
        if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
        showToast('💾 تم حفظ وتحميل تسجيل الحصة بنجاح على جهازك!');
      };

      recorder.start(1000);
      setIsRecording(true);
      setRecordingTime(0);
      recordingTimerRef.current = setInterval(() => setRecordingTime(prev => prev + 1), 1000);
      showToast('🔴 بدأ تسجيل الحصة المباشرة...');
    } catch (err: any) {
      console.warn('Recording error:', err);
      showToast('⚠️ تعذر بدء التسجيل — تأكد من دعم المتصفح وإذن الوصول');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // 8. Cross-Device Real-Time Chat Handler
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const room = roomRef.current;
    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      senderId: user?.uid || 'guest',
      senderName: profile?.displayName || user?.displayName || (isSupervisorForThisClass ? 'المشرف' : 'طالب'),
      senderRole: (isSuperAdmin ? 'SUPER_ADMIN' : isCountrySupervisor ? 'COUNTRY_SUPERVISOR' : isTeacher ? 'TEACHER' : 'STUDENT'),
      text: inputText.trim(),
      timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      country: userCountry
    };

    setMessages(prev => [...prev, newMsg]);
    setInputText('');

    // Broadcast message via LiveKit Data Channel across all devices instantly
    if (room && room.localParticipant) {
      const payload = new TextEncoder().encode(JSON.stringify({
        type: 'chat',
        message: newMsg
      }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
  };

  // 9. Supervisor: Mute All Students Broadcast
  const handleMuteAll = () => {
    if (!isSupervisorForThisClass) return;
    const room = roomRef.current;

    const sysMsg: ChatMessage = {
      id: `sys-${Date.now()}`,
      senderId: 'system',
      senderName: 'المشرف',
      senderRole: 'COUNTRY_SUPERVISOR',
      text: '🔇 قام المشرف بكتم صوت جميع الطلاب للحفاظ على هدوء الشرح.',
      timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, sysMsg]);

    if (room && room.localParticipant) {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'mute_all' }));
      room.localParticipant.publishData(payload, { reliable: true }).catch(() => {});
    }
    showToast('🔇 تم كتم صوت جميع الحاضرين في الغرفة');
  };

  // 10. Supervisor: End Class
  const handleEndClass = async () => {
    if (!isSupervisorForThisClass) return;
    if (!confirm('هل تريد بالتأكيد إنهاء الحصة لجميع الحاضرين؟')) return;

    if (isRecording) stopRecording();

    try {
      const headers = await getLiveClassAuthHeaders(user);
      await fetch('/api/live-classes', {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: classId, status: 'ended' })
      });
    } catch (error) {
      console.error('Could not end the live class:', error);
    }

    router.push('/live-classes');
  };

  // Fullscreen toggle (whole page — كل الصفحة)
  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Stage-only fullscreen — يكبّر منطقة البث فقط بعرض الشاشة الكاملة
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [isStageFull, setIsStageFull] = useState(false);
  const toggleStageFullscreen = () => {
    const el = stageRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().catch(() => {
        // iOS Safari fallback — use CSS expand trick
        setIsStageFull(true);
      });
      setIsStageFull(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsStageFull(false);
    }
  };
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setIsStageFull(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Copy room link
  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    showToast('✅ تم نسخ رابط الحصة المباشرة!');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const openInZaiNote = async () => {
    if (!user || !classData || openingInZaiNote) return;
    setOpeningInZaiNote(true);
    try {
      const headers = await withTimeout(
        getLiveClassAuthHeaders(user),
        10_000,
        'انتهت مهلة تسجيل الدخول. حاول مرة أخرى.'
      );
      const response = await fetchWithTimeout('/api/live-classes/app-link', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'issue', classId: classData.id }),
        cache: 'no-store',
      }, 12_000, 'استغرق تجهيز رابط ZaiNote وقتًا طويلًا. حاول مرة أخرى.');
      const data = await response.json();
      if (!response.ok || !data.success || !data.code) {
        throw new Error(data.error || 'تعذر فتح الحصة في ZaiNote.');
      }

      roomRef.current?.disconnect();
      window.location.href = `zainote://join?code=${encodeURIComponent(data.code)}`;
    } catch (error) {
      setOpeningInZaiNote(false);
      showToast(error instanceof Error ? error.message : 'تعذر فتح الحصة في ZaiNote.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center space-y-4" dir="rtl">
        <Radio className="w-12 h-12 text-emerald-400 animate-pulse" />
        <p className="text-slate-300 font-semibold text-lg">جاري الاتصال بالغرفة الافتراضية والسيرفر السحابي LiveKit...</p>
      </div>
    );
  }

  if (errorMsg || !classData) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 space-y-6" dir="rtl">
        <AlertCircle className="w-16 h-16 text-red-500" />
        <h2 className="text-2xl font-bold">{errorMsg || 'تعذر العثور على الحصة'}</h2>
        <Link
          href="/live-classes"
          className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-2xl shadow-lg transition-all"
        >
          العودة لدليل الحصص المباشرة
        </Link>
      </div>
    );
  }

  const countryObj = ARAB_COUNTRIES.find(c => (c.code || c.id) === classData.countryId);

  return (
    <div
      ref={containerRef}
      className="min-h-screen bg-slate-950 text-slate-100 flex flex-col select-none overflow-hidden"
      dir="rtl"
    >
      {/* Floating Toast Notification */}
      {toastMsg && (
        <div className="fixed top-20 right-6 z-50 bg-emerald-600 text-white font-bold text-xs sm:text-sm py-2.5 px-4 rounded-xl shadow-2xl flex items-center gap-2 border border-emerald-400/40 animate-fade-in">
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span>{toastMsg}</span>
        </div>
      )}

      {connectionError && (
        <div role="alert" className="flex items-center justify-between gap-4 bg-red-950/90 border-b border-red-800 px-4 py-3 text-sm text-red-100">
          <span>{connectionError}</span>
          <button
            type="button"
            onClick={() => setConnectionAttempt((attempt) => attempt + 1)}
            className="shrink-0 rounded-lg bg-red-700 px-3 py-1.5 font-semibold hover:bg-red-600"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* Top Header Bar */}
      <header className="h-16 bg-slate-900/95 border-b border-slate-800 px-4 sm:px-6 flex items-center justify-between z-20 backdrop-blur-md">
        <div className="flex items-center gap-3">
          <Link
            href="/live-classes"
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="العودة للحصص"
          >
            <ArrowRight className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-2.5 w-2.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
              </span>
              <h1 className="text-sm sm:text-base font-bold text-white truncate max-w-xs sm:max-w-md">
                {classData.title}
              </h1>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span>{countryObj?.flag} {countryObj?.name}</span>
              <span>•</span>
              <span className="text-emerald-400">{classData.subjectName}</span>
              {classData.unitTitle && (
                <>
                  <span>•</span>
                  <span>{classData.unitTitle}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* LiveKit Connection Indicator */}
          <div className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-800/60 border border-slate-700 text-[11px]">
            <span className={`w-2 h-2 rounded-full ${connectionStatus === 'connected' ? 'bg-emerald-500' : 'bg-amber-500 animate-ping'}`}></span>
            <span className="text-slate-300">سيرفر LiveKit السحابي</span>
          </div>

          {/* Recording Badge */}
          {isRecording && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-red-500/20 border border-red-500/40 text-red-300 text-xs font-bold animate-pulse">
              <CircleDot className="w-4 h-4 text-red-500" />
              <span>تسجيل جاري ({formatTimer(recordingTime)})</span>
            </div>
          )}

          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700 text-xs font-medium text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>المشرف: <strong className="text-white">{classData.supervisorName || 'المشرف المعتمد'}</strong></span>
          </div>

          {/* Layout Mode Toggle: Grid / Stage */}
          <button
            onClick={() => setViewMode(prev => prev === 'gallery' ? 'speaker' : 'gallery')}
            className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors border border-slate-700"
            title={viewMode === 'gallery' ? 'التبديل إلى وضع المنصة الرئيسية' : 'التبديل إلى شبكة المشتركين (زووم)'}
          >
            <LayoutGrid className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">{viewMode === 'gallery' ? 'عرض المنصة' : 'شبكة المشتركين'}</span>
          </button>

          {user && /Android/i.test(typeof navigator === 'undefined' ? '' : navigator.userAgent) && (
            <button
              onClick={() => void openInZaiNote()}
              disabled={openingInZaiNote}
              className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
              title="فتح الحصة من تطبيق ZaiNote"
            >
              <ExternalLink className="w-4 h-4" />
              <span className="hidden sm:inline">{openingInZaiNote ? 'جاري الفتح...' : 'فتح في ZaiNote'}</span>
            </button>
          )}

          {classData.studentAccessMode !== 'guest' && (
            <button
              onClick={handleCopyLink}
              className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors border border-slate-700"
              title="نسخ رابط الغرفة"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span className="hidden sm:inline">{copiedLink ? 'تم النسخ' : 'رابط الحصة'}</span>
            </button>
          )}

          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
            title="ملء الشاشة"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {isSupervisorForThisClass && classData.studentAccessMode === 'guest' && guestJoinRequests.length > 0 && (
        <section className="z-10 border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
            <strong className="text-sm text-amber-200">طلبات دخول الضيوف:</strong>
            {guestJoinRequests.map((item) => (
              <div key={item.id} className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2">
                <span className="text-sm text-white">{item.name}</span>
                <button
                  type="button"
                  onClick={() => void respondToGuestRequest(item.id, 'approve')}
                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white"
                >
                  موافقة
                </button>
                <button
                  type="button"
                  onClick={() => void respondToGuestRequest(item.id, 'reject')}
                  className="rounded-lg bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-200"
                >
                  رفض
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Main Workspace (Zoom / Google Meet Style Gallery & Stage) */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        {/* VIDEO & PRESENTATION STAGE */}
        <div className="flex-1 bg-slate-950 flex flex-col justify-between p-3 sm:p-5 relative overflow-hidden">
          {/* Main Visual Stage / Zoom-Style Multi-Participant Grid */}
          {/* isStageFull = iOS Safari fallback when requestFullscreen not available */}
          <div
            ref={stageRef}
            className={`flex-1 bg-slate-900/90 rounded-3xl border border-slate-800/80 relative overflow-hidden flex flex-col p-3 shadow-inner group ${
              isStageFull ? 'fixed inset-0 z-[100] rounded-none border-0 p-0 bg-black' : ''
            }`}
          >
            {/* TOP MEDIA TAB SWITCHER (when both Whiteboard and Shared File are open) */}
            {isWhiteboardActive && sharedFile && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center bg-slate-950/90 border border-slate-700/80 rounded-2xl p-1 shadow-2xl backdrop-blur-xl animate-fade-in">
                <button
                  onClick={() => switchStageView('whiteboard')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                    activeStageView === 'whiteboard'
                      ? 'bg-purple-600 text-white shadow-lg shadow-purple-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>السبورة البيضاء</span>
                </button>
                <button
                  onClick={() => switchStageView('file')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${
                    activeStageView === 'file'
                      ? 'bg-teal-600 text-white shadow-lg shadow-teal-500/30'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span className="max-w-[120px] sm:max-w-[200px] truncate">الملف: {sharedFile.name}</span>
                </button>
              </div>
            )}

            {/* 0. WHITEBOARD MODE */}
            {(isWhiteboardActive && (!sharedFile || activeStageView === 'whiteboard')) ? (
              <div className="relative w-full h-full flex items-center justify-center bg-white rounded-2xl overflow-hidden">
                <canvas
                  ref={whiteboardCanvasRef}
                  width={1920}
                  height={1080}
                  onMouseDown={startWbDrawing}
                  onMouseMove={drawOnWhiteboard}
                  onMouseUp={stopWbDrawing}
                  onMouseLeave={stopWbDrawing}
                  onTouchStart={startWbDrawing}
                  onTouchMove={drawOnWhiteboard}
                  onTouchEnd={stopWbDrawing}
                  className={`w-full h-full ${isSupervisorForThisClass ? 'cursor-crosshair' : 'cursor-default'}`}
                  style={{ touchAction: 'none' }}
                />
                {/* Whiteboard Badge */}
                <div className="absolute top-3 right-3 z-20 flex items-center gap-2 bg-slate-950/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-purple-500/40 text-xs font-bold text-purple-300 shadow-xl">
                  <BookOpen className="w-3.5 h-3.5 text-purple-400 animate-pulse" />
                  <span>السبورة البيضاء التفاعلية</span>
                </div>
                {/* Whiteboard Toolbar (supervisor only) */}
                {isSupervisorForThisClass && (
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 bg-slate-900/96 border border-slate-700/90 rounded-2xl p-2.5 shadow-2xl backdrop-blur-xl flex flex-wrap items-center gap-2 animate-fade-in">
                    <div className="flex items-center bg-slate-950/80 p-1 rounded-xl border border-slate-800 gap-1">
                      <button onClick={() => setWbTool('pen')} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${wbTool === 'pen' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}><PenTool className="w-3.5 h-3.5" /><span className="hidden sm:inline">قلم</span></button>
                      <button onClick={() => setWbTool('highlighter')} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${wbTool === 'highlighter' ? 'bg-amber-600 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}><Paintbrush className="w-3.5 h-3.5" /><span className="hidden sm:inline">فرشاة</span></button>
                      <button onClick={() => setWbTool('eraser')} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${wbTool === 'eraser' ? 'bg-red-600 text-white shadow-md' : 'text-slate-400 hover:text-white'}`}><Eraser className="w-3.5 h-3.5" /><span className="hidden sm:inline">ممحاة</span></button>
                    </div>
                    {wbTool !== 'eraser' && (
                      <div className="flex items-center gap-1.5 bg-slate-950/80 px-2.5 py-1.5 rounded-xl border border-slate-800">
                        {['#ef4444','#eab308','#10b981','#38bdf8','#f97316','#1e293b','#8b5cf6'].map(c => (
                          <button key={c} onClick={() => setWbColor(c)} className={`w-5 h-5 rounded-full transition-transform border ${wbColor === c ? 'scale-125 ring-2 ring-white border-white' : 'border-slate-700 hover:scale-110'}`} style={{ backgroundColor: c }} />
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-1 bg-slate-950/80 px-2 py-1.5 rounded-xl border border-slate-800">
                      {[{size:3,label:'رفيع'},{size:6,label:'متوسط'},{size:12,label:'عريض'}].map(s => (
                        <button key={s.size} onClick={() => setWbSize(s.size)} className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all ${wbSize === s.size ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'}`}>{s.label}</button>
                      ))}
                    </div>
                    <button onClick={clearWhiteboard} className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-bold flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /><span className="hidden md:inline">مسح</span></button>
                    <button onClick={closeWhiteboard} className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"><X className="w-4 h-4" /></button>
                  </div>
                )}
              </div>
            ) : (sharedFile && (!isWhiteboardActive || activeStageView === 'file')) ? (
              /* FILE VIEWER MODE */
              <div className="relative w-full h-full flex items-center justify-center bg-slate-950 rounded-2xl overflow-hidden">
                {sharedFile.type.startsWith('image/') ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={sharedFile.url} alt={sharedFile.name} className="max-w-full max-h-full object-contain" />
                ) : sharedFile.type === 'application/pdf' || /\.pdf$/i.test(sharedFile.name) ? (
                  <iframe src={sharedFile.url} className="w-full h-full border-0 rounded-2xl" title={sharedFile.name} />
                ) : (
                  <div className="text-center p-8 space-y-4">
                    <FileText className="w-16 h-16 text-slate-400 mx-auto" />
                    <p className="text-slate-300 font-bold text-lg">{sharedFile.name}</p>
                    <a href={sharedFile.url} download={sharedFile.name} className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-sm font-bold"><Download className="w-4 h-4" />تحميل الملف</a>
                  </div>
                )}
                <div className="absolute top-3 right-3 z-20 flex items-center gap-2 bg-slate-950/85 backdrop-blur-md px-3 py-1.5 rounded-xl border border-teal-500/40 text-xs font-bold text-teal-300 shadow-xl">
                  <FileText className="w-3.5 h-3.5 text-teal-400" />
                  <span>ملف مشارك: {sharedFile.name}</span>
                </div>
                {isSupervisorForThisClass && (
                  <button onClick={closeFileShare} className="absolute top-3 left-3 z-20 p-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30" title="إغلاق الملف"><X className="w-4 h-4" /></button>
                )}
              </div>
            ) : isScreenSharing ? (
              <div className="relative w-full h-full flex items-center justify-center bg-black rounded-2xl overflow-hidden group/stage">
                <video
                  ref={screenVideoRef}
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain"
                />

                {/* Presenter Name Badge for Viewers */}
                {!isSupervisorForThisClass && (
                  <div className="absolute top-3 right-3 z-20 flex items-center gap-2 bg-slate-950/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-blue-500/40 text-xs font-bold text-blue-300 shadow-xl">
                    <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse inline-block" />
                    <MonitorUp className="w-3.5 h-3.5 text-blue-400" />
                    <span>يشارك: <strong className="text-white">{screenSharePresenter || 'أحد الحاضرين'}</strong></span>
                  </div>
                )}

                {/* Bottom-Right: PiP local camera (clickable to expand to fullscreen) */}
                <div className="absolute bottom-4 right-4 z-20 flex flex-col items-end gap-2">
                  {isCamOn && (
                    <div
                      className="w-44 h-28 bg-slate-950 rounded-2xl border-2 border-emerald-500/80 overflow-hidden shadow-2xl cursor-pointer hover:scale-105 transition-transform group/pip"
                      title="انقر لتكبير الكاميرا"
                      onClick={toggleFullscreen}
                    >
                      <video
                        ref={localVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover/pip:bg-black/30 flex items-center justify-center opacity-0 group-hover/pip:opacity-100 transition-all rounded-2xl">
                        <Maximize2 className="w-6 h-6 text-white" />
                      </div>
                    </div>
                  )}
                  {/* Expand to fullscreen button */}
                  <button
                    onClick={toggleFullscreen}
                    className="px-3 py-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-300 text-xs font-bold flex items-center gap-1.5 border border-slate-700/80 shadow-lg backdrop-blur-md opacity-0 group-hover/stage:opacity-100 transition-opacity"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    ملء الشاشة
                  </button>
                </div>
              </div>
            ) : viewMode === 'gallery' ? (
              /* 2. ZOOM / MEET MULTI-PARTICIPANT DYNAMIC GALLERY GRID */
              <div className="w-full h-full flex flex-col justify-center overflow-y-auto">
                <div
                  className={`w-full h-full grid gap-3 p-1 sm:p-2 ${
                    participants.length <= 1
                      ? 'grid-cols-1'
                      : participants.length === 2
                      ? 'grid-cols-1 md:grid-cols-2'
                      : participants.length <= 4
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : participants.length <= 6
                      ? 'grid-cols-2 sm:grid-cols-3'
                      : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
                  }`}
                >
                  {participants.map((p) => (
                    <ParticipantTile
                      key={p.identity}
                      participantInfo={p}
                      isActiveSpeaker={activeSpeakerId === p.identity}
                    />
                  ))}
                </div>
              </div>
            ) : (
              /* 3. SPEAKER / STAGE MODE (Zoom Focus View) */
              <div className="relative w-full h-full flex items-center justify-center rounded-2xl overflow-hidden bg-slate-950">
                {isCamOn ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center p-8 space-y-4 max-w-md">
                    <div className="w-24 h-24 rounded-3xl bg-gradient-to-tr from-emerald-500/20 to-teal-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto shadow-2xl relative">
                      <Radio className="w-12 h-12 text-emerald-400 animate-pulse" />
                      <div className="absolute -bottom-2 px-3 py-0.5 rounded-full bg-emerald-500 text-[10px] font-bold text-slate-950 shadow-md">
                        بث مباشر
                      </div>
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-lg font-bold text-white">{classData.title}</h3>
                      <p className="text-xs text-slate-400">
                        بإشراف {isSupervisorForThisClass ? 'حضرتك (مقدم الحصة)' : `المعلم ${classData.supervisorName || 'المعتمد'}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      <button
                        onClick={toggleCamera}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all shadow-md"
                      >
                        <Camera className="w-4 h-4" />
                        <span>تشغيل الكاميرا 📹</span>
                      </button>
                      <button
                        onClick={toggleMic}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 transition-all"
                      >
                        <Mic className="w-4 h-4" />
                        <span>تشغيل المايك 🎙️</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Floating Attendee Tiles in Speaker Mode */}
                <div className="absolute top-4 right-4 flex items-center gap-2 max-w-md overflow-x-auto z-10">
                  {participants.map((p, idx) => (
                    <div
                      key={idx}
                      className={`w-28 h-20 rounded-2xl bg-slate-950/90 border flex flex-col items-center justify-center relative overflow-hidden shadow-xl transition-all ${
                        activeSpeakerId === p.identity ? 'border-emerald-400 ring-2 ring-emerald-400/50 scale-105' : 'border-slate-800'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-xs font-bold text-slate-200">
                        {p.name.charAt(0)}
                      </div>
                      <span className="text-[10px] text-slate-300 font-semibold truncate max-w-[90px] mt-1 px-1">
                        {p.name}
                      </span>
                      <div className="absolute top-1.5 left-1.5">
                        {p.isAudioOn ? (
                          <Volume2 className="w-3 h-3 text-emerald-400 animate-pulse" />
                        ) : (
                          <MicOff className="w-3 h-3 text-red-400" />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ======== FLOATING PiP MINI PREVIEW ========
                Shown when screen sharing is active but viewer is in gallery/speaker mode.
                Bottom-right corner — click to expand to fullscreen (Zoom style) */}
            {isScreenSharing && !isWhiteboardActive && !sharedFile && viewMode !== 'gallery' && (
              <div
                className="absolute bottom-4 right-4 z-30 group/pip cursor-pointer"
                onClick={toggleFullscreen}
                title="انقر لتكبير شاشة المشاركة"
              >
                <div className="w-52 h-32 bg-black rounded-2xl border-2 border-blue-500/70 overflow-hidden shadow-2xl hover:border-blue-400 hover:scale-105 transition-all duration-200 relative">
                  <video
                    ref={screenVideoRef}
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                  {/* Hover overlay with expand icon */}
                  <div className="absolute inset-0 bg-black/0 group-hover/pip:bg-black/40 flex flex-col items-center justify-center gap-1 opacity-0 group-hover/pip:opacity-100 transition-all">
                    <Maximize2 className="w-7 h-7 text-white drop-shadow-lg" />
                    <span className="text-white text-[11px] font-bold">تكبير الشاشة</span>
                  </div>
                  {/* Live indicator */}
                  <div className="absolute top-2 right-2 flex items-center gap-1 bg-blue-600/90 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
                    مباشر
                  </div>
                  {/* Presenter name */}
                  <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/80 to-transparent p-2">
                    <p className="text-white text-[10px] font-semibold truncate">{screenSharePresenter || 'مشاركة الشاشة'}</p>
                  </div>
                </div>
              </div>
            )}

            {/* ANNOTATION CANVAS OVERLAY — active when pen tool open OR when file is shared (receives remote strokes) */}
            <canvas
              ref={annotationCanvasRef}
              width={1920}
              height={1080}
              onMouseDown={startDrawing}
              onMouseMove={drawOnCanvas}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              onTouchStart={startDrawing}
              onTouchMove={drawOnCanvas}
              onTouchEnd={stopDrawing}
              className={`absolute inset-0 w-full h-full z-30 transition-all ${
                // Active for drawing when annotation open; always visible (transparent) to receive remote strokes on file
                isAnnotationOpen
                  ? 'cursor-crosshair pointer-events-auto'
                  : sharedFile
                  ? 'pointer-events-none opacity-100' // show remote annotations on file even without pen tool
                  : 'pointer-events-none opacity-0'
              }`}
            />

            {/* UNIFIED FLOATING SCREEN SHARE & PEN CONTROL BOX (مستطيل مشاركة الشاشة والقلم المتحرك في كل مكان) */}
            {(isScreenSharing || isAnnotationOpen) && (
              <div
                ref={toolbarRef}
                className="fixed z-50 bg-slate-900/95 border border-slate-700/90 rounded-2xl p-2 sm:p-2.5 shadow-2xl backdrop-blur-xl flex flex-col gap-2 max-w-[96vw] select-none animate-fade-in transition-all"
                style={{ left: toolbarPos.x, top: toolbarPos.y }}
              >
                {/* 1. Main Control Bar (المستطيل الرئيسي: السحب + يشارك + زر القلم + إيقاف المشاركة + زر الإخفاء) */}
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  {/* ↕ Drag Handle */}
                  <div
                    onPointerDown={handleToolbarPointerDown}
                    onPointerMove={handleToolbarPointerMove}
                    onPointerUp={handleToolbarPointerUp}
                    onPointerCancel={handleToolbarPointerUp}
                    className="cursor-grab active:cursor-grabbing p-1.5 rounded-xl hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition-colors touch-none flex items-center gap-1"
                    title="اسحب المستطيل لتحريكه في أي مكان على الشاشة"
                  >
                    <GripHorizontal className="w-4 h-4 text-slate-400" />
                  </div>

                  {/* Share / Annotation Status Badge */}
                  <div className="flex items-center gap-1.5 bg-slate-950/80 px-2.5 py-1.5 rounded-xl border border-slate-800 text-xs font-bold text-blue-300">
                    <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse inline-block" />
                    <MonitorUp className="w-3.5 h-3.5 text-blue-400" />
                    <span className="text-[11px] sm:text-xs">
                      {isScreenSharing ? (
                        <>يشارك: <strong className="text-white">{screenSharePresenter || 'أحد الحاضرين'}</strong></>
                      ) : (
                        <strong className="text-white">قلم ورسم على الشاشة</strong>
                      )}
                    </span>
                  </div>

                  {/* زر قلم ورسم (يفتح أدوات الرسم داخل نفس المستطيل) */}
                  {isSupervisorForThisClass && (
                    <button
                      onClick={() => {
                        const next = !isAnnotationOpen;
                        setIsAnnotationOpen(next);
                        if (next) setIsShareBarMinimized(false);
                        if (next && annotationCanvasRef.current) {
                          const canvas = annotationCanvasRef.current;
                          canvas.width = 1920;
                          canvas.height = 1080;
                        }
                      }}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-md border transition-all ${
                        isAnnotationOpen
                          ? 'bg-purple-600 hover:bg-purple-500 text-white border-purple-400/60 shadow-purple-500/30 ring-2 ring-purple-400/40'
                          : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-500/40'
                      }`}
                      title={isAnnotationOpen ? 'إغلاق أدوات الرسم' : 'فتح أدوات القلم والرسم داخل نفس المستطيل'}
                    >
                      <PenTool className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-[11px] sm:text-xs">{isAnnotationOpen ? 'إغلاق القلم' : 'قلم ورسم'}</span>
                    </button>
                  )}

                  {/* زر إيقاف المشاركة (يظهر أثناء مشاركة الشاشة) */}
                  {isScreenSharing && (
                    <button
                      onClick={toggleScreenShare}
                      className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md border border-red-500/50 transition-all"
                      title="إيقاف مشاركة الشاشة"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span className="text-[11px] sm:text-xs">إيقاف</span>
                    </button>
                  )}

                  {/* زر الإخفاء / التصغير (Hide / Collapse) */}
                  <button
                    onClick={() => setIsShareBarMinimized(!isShareBarMinimized)}
                    className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                    title={isShareBarMinimized ? 'إظهار لوحة التحكم كاملة' : 'إخفاء / تصغير الشريط'}
                  >
                    {isShareBarMinimized ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                  </button>
                </div>

                {/* 2. Expanded Pen & Drawing Tools (يظهر في نفس المستطيل عند تفعيل القلم وغير مصغر) */}
                {isAnnotationOpen && !isShareBarMinimized && (
                  <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center gap-2 animate-fade-in">
                    {/* اختيار الأداة (قلم، تظليل، ممحاة) */}
                    <div className="flex items-center bg-slate-950/80 p-1 rounded-xl border border-slate-800 gap-1">
                      <button
                        onClick={() => setAnnotationTool('pen')}
                        className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                          annotationTool === 'pen'
                            ? 'bg-emerald-600 text-white shadow-md'
                            : 'text-slate-400 hover:text-white'
                        }`}
                        title="قلم للكتابة الدقيقة"
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        <span className="text-[11px] hidden sm:inline">قلم</span>
                      </button>

                      <button
                        onClick={() => setAnnotationTool('highlighter')}
                        className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                          annotationTool === 'highlighter'
                            ? 'bg-amber-600 text-white shadow-md'
                            : 'text-slate-400 hover:text-white'
                        }`}
                        title="فرشاة تظليل شبه شفافة"
                      >
                        <Paintbrush className="w-3.5 h-3.5" />
                        <span className="text-[11px] hidden sm:inline">تظليل</span>
                      </button>

                      <button
                        onClick={() => setAnnotationTool('eraser')}
                        className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                          annotationTool === 'eraser'
                            ? 'bg-red-600 text-white shadow-md'
                            : 'text-slate-400 hover:text-white'
                        }`}
                        title="ممحاة لمسح جزء من الرسم"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        <span className="text-[11px] hidden sm:inline">ممحاة</span>
                      </button>
                    </div>

                    {/* باليت الألوان */}
                    {annotationTool !== 'eraser' && (
                      <div className="flex items-center gap-1.5 bg-slate-950/80 px-2 py-1.5 rounded-xl border border-slate-800">
                        {[
                          { color: '#ef4444', label: 'أحمر' },
                          { color: '#eab308', label: 'أصفر' },
                          { color: '#10b981', label: 'أخضر' },
                          { color: '#38bdf8', label: 'سماوي' },
                          { color: '#f97316', label: 'برتقالي' },
                          { color: '#ffffff', label: 'أبيض' },
                          { color: '#000000', label: 'أسود' }
                        ].map((c) => (
                          <button
                            key={c.color}
                            onClick={() => setAnnotationColor(c.color)}
                            className={`w-4 h-4 sm:w-5 sm:h-5 rounded-full transition-transform border ${
                              annotationColor === c.color ? 'scale-125 ring-2 ring-white border-white' : 'border-slate-700 hover:scale-110'
                            }`}
                            style={{ backgroundColor: c.color }}
                            title={c.label}
                          />
                        ))}
                      </div>
                    )}

                    {/* سمك الخط */}
                    <div className="flex items-center gap-1 bg-slate-950/80 px-1.5 py-1.5 rounded-xl border border-slate-800">
                      {[
                        { size: 3, label: 'رفيع' },
                        { size: 6, label: 'متوسط' },
                        { size: 12, label: 'عريض' }
                      ].map((s) => (
                        <button
                          key={s.size}
                          onClick={() => setAnnotationSize(s.size)}
                          className={`px-1.5 sm:px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-bold transition-all ${
                            annotationSize === s.size ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>

                    {/* زر قلم عائم خارج المتصفح Always-on-Top */}
                    {isSupervisorForThisClass && (
                      <button
                        onClick={openFloatingPenWindow}
                        className="px-2 sm:px-2.5 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs font-bold flex items-center gap-1 transition-all shadow-sm"
                        title="فتح نافذة قلم عائمة Always-on-Top خارج المتصفح للكتابة فوق البوربوينت والتطبيقات"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-sky-400" />
                        <span className="text-[11px] hidden sm:inline">قلم خارج المتصفح</span>
                      </button>
                    )}

                    {/* زر مسح الكل عند الجميع */}
                    <button
                      onClick={clearAnnotationCanvas}
                      className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-bold flex items-center gap-1 transition-all"
                      title="مسح كل الرسومات عند جميع الحاضرين"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="text-[11px] hidden md:inline">مسح الكل</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Top Left Attendees Badge */}
            <div className="absolute top-4 left-4 flex items-center gap-2 z-20">
              <span className="px-3 py-1 rounded-xl bg-slate-950/85 backdrop-blur-md text-xs font-bold text-slate-200 border border-slate-700/80 flex items-center gap-1.5 shadow-lg">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>{participants.length} حاضر متصل</span>
              </span>
              {isHandRaised && (
                <span className="px-3 py-1 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1 animate-bounce shadow-lg">
                  <Hand className="w-3.5 h-3.5 fill-current" />
                  <span>طالب يطلب الكلمة!</span>
                </span>
              )}
            </div>

            {/* ⤢ STAGE FULLSCREEN BUTTON — يكبّر شاشة البث فقط لملء الشاشة (موبايل + كمبيوتر) */}
            <button
              onClick={toggleStageFullscreen}
              className={`absolute bottom-4 left-4 z-30 flex items-center gap-1.5 px-3 py-2 rounded-xl shadow-2xl border text-xs font-bold transition-all backdrop-blur-md ${
                isStageFull
                  ? 'bg-slate-950/95 border-emerald-500/60 text-emerald-300 hover:bg-slate-900'
                  : 'bg-slate-950/80 border-slate-700/70 text-slate-300 hover:bg-slate-900/90 hover:border-slate-600'
              }`}
              title={isStageFull ? 'الخروج من وضع ملء الشاشة' : 'تكبير منطقة البث لملء الشاشة بالكامل'}
            >
              {isStageFull ? (
                <><Minimize2 className="w-4 h-4" /><span>تصغير</span></>
              ) : (
                <><Maximize2 className="w-4 h-4" /><span>تكبير الشاشة</span></>
              )}
            </button>

            {/* Escape key to exit stage fullscreen */}
            {isStageFull && (
              <div className="absolute top-4 right-4 z-50 flex items-center gap-2">
                <button
                  onClick={toggleStageFullscreen}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/95 border border-slate-700/80 text-slate-300 hover:bg-slate-900 text-xs font-bold shadow-2xl backdrop-blur-md transition-all"
                >
                  <X className="w-4 h-4" />
                  خروج من ملء الشاشة
                </button>
              </div>
            )}
          </div>

          {/* BOTTOM CONTROLS BAR */}
          <div className="mt-3 bg-slate-900/95 border border-slate-800/80 rounded-2xl p-2.5 sm:p-3 flex items-center justify-between gap-2 backdrop-blur-xl shadow-2xl overflow-x-auto scrollbar-none">
            {/* Left Controls: Media Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Mic Button */}
              <button
                onClick={toggleMic}
                className={`p-2.5 sm:p-3 rounded-2xl font-bold text-xs flex items-center gap-1.5 sm:gap-2 shrink-0 transition-all ${
                  isMicOn
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg shadow-emerald-500/20'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
                title={isMicOn ? 'كتم الميكروفون' : 'تشغيل الميكروفون والتحدث'}
              >
                {isMicOn ? <Mic className="w-4 h-4 sm:w-5 sm:h-5 text-white" /> : <MicOff className="w-4 h-4 sm:w-5 sm:h-5 text-red-400" />}
                <span className="text-[11px] sm:text-xs">{isMicOn ? 'المايك يعمل' : 'المايك مكتوم'}</span>
              </button>

              {/* Camera Button */}
              <button
                onClick={toggleCamera}
                className={`p-2.5 sm:p-3 rounded-2xl font-bold text-xs flex items-center gap-1.5 sm:gap-2 shrink-0 transition-all ${
                  isCamOn
                    ? 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-lg shadow-emerald-500/20'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
                title={isCamOn ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}
              >
                {isCamOn ? <VideoIcon className="w-4 h-4 sm:w-5 sm:h-5" /> : <VideoOff className="w-4 h-4 sm:w-5 sm:h-5 text-red-400" />}
                <span className="text-[11px] sm:text-xs">{isCamOn ? 'الكاميرا تعمل' : 'الكاميرا مغلقة'}</span>
              </button>

              {/* Screen Share Button (Available for all, with supervisor permission check) */}
              <button
                onClick={toggleScreenShare}
                className={`p-2.5 sm:p-3 rounded-2xl font-bold text-xs flex items-center gap-1.5 sm:gap-2 shrink-0 transition-all ${
                  isScreenSharing
                    ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-500/20'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
                title={
                  isScreenSharing
                    ? 'إيقاف مشاركة الشاشة'
                    : !isSupervisorForThisClass && !allowStudentScreenShare
                    ? 'مشاركة الشاشة مقفلة من قبل المشرف'
                    : 'مشاركة الشاشة أو العرض التقديمي'
                }
              >
                <MonitorUp className="w-4 h-4 sm:w-5 sm:h-5 text-sky-400" />
                <span className="text-[11px] sm:text-xs">{isScreenSharing ? 'إيقاف المشاركة' : 'مشاركة الشاشة'}</span>
                {!isSupervisorForThisClass && !allowStudentScreenShare && (
                  <Lock className="w-3 h-3 text-amber-400 inline" />
                )}
              </button>

              {/* Whiteboard / Annotation Pen Tool Toggle Button */}
              <button
                onClick={() => {
                  const next = !isAnnotationOpen;
                  setIsAnnotationOpen(next);
                  if (next && annotationCanvasRef.current) {
                    const canvas = annotationCanvasRef.current;
                    const parent = canvas.parentElement;
                    if (parent) {
                      canvas.width = parent.clientWidth;
                      canvas.height = parent.clientHeight;
                    }
                  }
                }}
                className={`p-2.5 sm:p-3 rounded-2xl font-bold text-xs flex items-center gap-1.5 sm:gap-2 shrink-0 transition-all ${
                  isAnnotationOpen
                    ? 'bg-purple-600 hover:bg-purple-500 text-white shadow-lg shadow-purple-500/20 ring-2 ring-purple-400/50'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                }`}
                title={isAnnotationOpen ? 'إخفاء لوحة الرسم' : 'فتح القلم العائم وأدوات الرسم والتحديد'}
              >
                <PenTool className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
                <span className="text-[11px] sm:text-xs">{isAnnotationOpen ? 'إخفاء القلم' : 'قلم ورسم'}</span>
              </button>

              {/* Student Screen Share Permission Control (Supervisor Only) */}
              {isSupervisorForThisClass && (
                <button
                  onClick={toggleStudentScreenPermission}
                  className={`p-2.5 sm:px-3 sm:py-2.5 rounded-2xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all border ${
                    allowStudentScreenShare
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20'
                  }`}
                  title={allowStudentScreenShare ? 'الطلاب مسموح لهم بمشاركة الشاشة (اضغط للقفل)' : 'مشاركة الشاشة مقفلة للطلاب (اضغط للسماح)'}
                >
                  {allowStudentScreenShare ? <Unlock className="w-4 h-4 text-emerald-400" /> : <Lock className="w-4 h-4 text-amber-400" />}
                  <span className="text-[11px] sm:text-xs hidden sm:inline">{allowStudentScreenShare ? 'مشاركة الطلاب مفعلة' : 'مشاركة الطلاب مقفلة'}</span>
                </button>
              )}

              {/* Whiteboard Button (Supervisor Only) */}
              {isSupervisorForThisClass && (
                <button
                  onClick={() => isWhiteboardActive ? closeWhiteboard() : openWhiteboard()}
                  className={`p-2.5 sm:p-3 rounded-2xl font-bold text-xs flex items-center gap-1.5 sm:gap-2 shrink-0 transition-all ${
                    isWhiteboardActive
                      ? 'bg-purple-600 hover:bg-purple-500 text-white shadow-lg shadow-purple-500/20 ring-2 ring-purple-400/50'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                  title={isWhiteboardActive ? 'إغلاق السبورة البيضاء' : 'فتح السبورة البيضاء التفاعلية للشرح'}
                >
                  <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-purple-400" />
                  <span className="text-[11px] sm:text-xs">{isWhiteboardActive ? 'إغلاق السبورة' : 'سبورة بيضاء'}</span>
                </button>
              )}

              {/* File Share Button (Supervisor Only) */}
              {isSupervisorForThisClass && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.mp4,.mov"
                    onChange={handleFileShare}
                    className="hidden"
                  />
                  <button
                    onClick={() => sharedFile ? closeFileShare() : fileInputRef.current?.click()}
                    className={`p-2.5 sm:p-3 rounded-2xl font-bold text-xs flex items-center gap-1.5 sm:gap-2 shrink-0 transition-all ${
                      sharedFile
                        ? 'bg-teal-600 hover:bg-teal-500 text-white shadow-lg shadow-teal-500/20 ring-2 ring-teal-400/50'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                    }`}
                    title={sharedFile ? 'إغلاق الملف المشارك' : 'مشاركة ملف (PDF / صورة / عرض تقديمي)'}
                  >
                    <Upload className="w-4 h-4 sm:w-5 sm:h-5 text-teal-400" />
                    <span className="text-[11px] sm:text-xs">{sharedFile ? 'إغلاق الملف' : 'مشاركة ملف'}</span>
                  </button>
                </>
              )}

              {/* Student Raise Hand Button */}
              {!isSupervisorForThisClass && (
                <button
                  onClick={toggleRaiseHand}
                  className={`p-2.5 sm:p-3 rounded-2xl font-bold text-xs flex items-center gap-1.5 shrink-0 transition-all ${
                    isHandRaised
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                  title={isHandRaised ? 'خفض اليد' : 'رفع اليد للاستئذان'}
                >
                  <Hand className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
                  <span className="text-[11px] sm:text-xs">{isHandRaised ? 'اليد مرفوعة' : 'رفع اليد'}</span>
                </button>
              )}
            </div>

            {/* Right Controls: Recording & Supervisor Tools */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* RECORDING BUTTON (حفظ وتسجيل الحصة على الجهاز) */}
              {isSupervisorForThisClass && (
                <>
                  {!isRecording ? (
                    <button
                      onClick={startRecording}
                      className="p-2 sm:px-3 sm:py-2.5 rounded-2xl bg-red-500/10 hover:bg-red-500/20 text-red-300 text-xs font-bold flex items-center gap-1.5 shrink-0 transition-colors border border-red-500/30"
                      title="تسجيل الحصة وحفظ الفيديو على جهازك"
                    >
                      <CircleDot className="w-4 h-4 text-red-500 animate-pulse" />
                      <span className="text-[11px] sm:text-xs">تسجيل</span>
                    </button>
                  ) : (
                    <button
                      onClick={stopRecording}
                      className="p-2 sm:px-3 sm:py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all shadow-lg shadow-red-600/30"
                      title="إيقاف التسجيل وحفظ ملف الفيديو على اللابتوب"
                    >
                      <Square className="w-4 h-4 fill-current" />
                      <span className="text-[11px] sm:text-xs">حفظ ({formatTimer(recordingTime)})</span>
                    </button>
                  )}

                  <button
                    onClick={handleMuteAll}
                    className="p-2 sm:px-3 sm:py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors border border-slate-700"
                    title="كتم صوت جميع الطلاب"
                  >
                    <VolumeX className="w-4 h-4 text-amber-400" />
                    <span className="text-[11px] sm:text-xs hidden md:inline">كتم الجميع</span>
                  </button>

                  <button
                    onClick={handleEndClass}
                    className="p-2 sm:px-4 sm:py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all shadow-lg shadow-red-600/20"
                    title="إنهاء الحصة لجميع الحاضرين"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span className="text-[11px] sm:text-xs">إنهاء الحصة</span>
                  </button>
                </>
              )}

              {!isSupervisorForThisClass && (
                <Link
                  href="/live-classes"
                  className="p-2.5 sm:px-4 sm:py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all shadow-lg shadow-red-600/20"
                  title="مغادرة الحصة"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span className="text-[11px] sm:text-xs">مغادرة</span>
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* SIDEBAR: CHAT & PARTICIPANTS & NOTES */}
        <div className="w-full lg:w-96 bg-slate-900 border-t lg:border-t-0 lg:border-r border-slate-800 flex flex-col h-80 lg:h-auto z-10">
          {/* Sidebar Tabs */}
          <div className="flex items-center border-b border-slate-800 bg-slate-950/60 p-2 gap-1">
            <button
              onClick={() => setActiveTab('chat')}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'chat'
                  ? 'bg-slate-800 text-emerald-400 border border-emerald-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>المحادثة ({messages.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('participants')}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'participants'
                  ? 'bg-slate-800 text-emerald-400 border border-emerald-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>الحاضرون ({participants.length})</span>
            </button>

            <button
              onClick={() => setActiveTab('notes')}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'notes'
                  ? 'bg-slate-800 text-emerald-400 border border-emerald-500/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>الملاحظات</span>
            </button>
          </div>

          {/* TAB 1: LIVE CHAT */}
          {activeTab === 'chat' && (
            <div className="flex-1 flex flex-col justify-between overflow-hidden">
              {/* Messages List */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3.5 scrollbar-thin scrollbar-thumb-slate-800">
                {messages.map((m) => {
                  const isMe = m.senderId === user?.uid;
                  const isHost = m.senderRole === 'SUPER_ADMIN' || m.senderRole === 'COUNTRY_SUPERVISOR' || m.senderRole === 'TEACHER';
                  const isSys = m.senderId === 'system';

                  if (isSys) {
                    return (
                      <div key={m.id} className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-center text-xs text-slate-400 space-y-1">
                        <p>{m.text}</p>
                        <span className="text-[10px] text-slate-600">{m.timestamp}</span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-1 text-[11px] text-slate-400">
                        {isHost ? (
                          <span className="font-bold text-amber-400 flex items-center gap-1">
                            <Crown className="w-3 h-3" />
                            {m.senderName}
                          </span>
                        ) : (
                          <span className="font-medium text-slate-300">{m.senderName}</span>
                        )}
                        <span className="text-[10px] text-slate-500">{m.timestamp}</span>
                      </div>

                      <div
                        className={`p-3 rounded-2xl max-w-[85%] text-xs sm:text-sm leading-relaxed ${
                          isMe
                            ? 'bg-emerald-600 text-white rounded-br-none'
                            : isHost
                            ? 'bg-slate-800 border border-amber-500/30 text-slate-200 rounded-bl-none'
                            : 'bg-slate-800/90 text-slate-200 rounded-bl-none'
                        }`}
                      >
                        {m.text}
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input */}
              <form onSubmit={handleSendMessage} className="p-3 bg-slate-950 border-t border-slate-800 flex items-center gap-2">
                <input
                  type="text"
                  placeholder="اكتب رسالتك للمشرف والطلاب..."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700/80 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="p-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white disabled:opacity-40 transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {/* TAB 2: PARTICIPANTS */}
          {activeTab === 'participants' && (
            <div className="flex-1 p-4 overflow-y-auto space-y-2.5 scrollbar-thin scrollbar-thumb-slate-800">
              <div className="text-xs font-semibold text-slate-400 mb-2">
                قائمة الحاضرين المتصلين حالياً ({participants.length}):
              </div>
              {participants.map((p, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-2xl border flex items-center justify-between text-xs transition-all ${
                    activeSpeakerId === p.identity
                      ? 'bg-emerald-950/40 border-emerald-500/50 shadow-md'
                      : 'bg-slate-950/70 border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center font-bold text-slate-300">
                      {p.name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-bold text-white flex items-center gap-1.5">
                        {p.name}
                        {p.isHost && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                            المعلم/المشرف
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                        <span className={p.isAudioOn ? 'text-emerald-400' : 'text-red-400'}>
                          {p.isAudioOn ? '🎙️ المايك يعمل' : '🔇 المايك مكتوم'}
                        </span>
                        <span>•</span>
                        <span className={p.isVideoOn ? 'text-emerald-400' : 'text-slate-500'}>
                          {p.isVideoOn ? '📹 الكاميرا تعمل' : '📷 الكاميرا مغلقة'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Host Controls over attendees */}
                  {isSupervisorForThisClass && !p.isHost && (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => alert(`تم كتم صوت ${p.name}`)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                        title="كتم الصوت"
                      >
                        <VolumeX className="w-3.5 h-3.5 text-amber-400" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: NOTES & DETAILS */}
          {activeTab === 'notes' && (
            <div className="flex-1 p-4 overflow-y-auto space-y-4 text-xs scrollbar-thin scrollbar-thumb-slate-800">
              <div className="space-y-2 bg-slate-950/70 p-4 rounded-2xl border border-slate-800">
                <h4 className="font-bold text-emerald-400 text-sm">موضوع الحصة:</h4>
                <p className="text-slate-300 leading-relaxed">
                  {classData.description || 'لم يتم إضافة تفاصيل إضافية لهذه الحصة.'}
                </p>
              </div>

              <div className="space-y-2 bg-slate-950/70 p-4 rounded-2xl border border-slate-800">
                <h4 className="font-bold text-slate-200">إرشادات الحضور والمشاركة:</h4>
                <ul className="list-disc list-inside space-y-1.5 text-slate-400">
                  <li>الالتزام بآداب الحوار واستخدام زر "رفع اليد" عند الرغبة في التحدث.</li>
                  <li>تأكد من اختيار مكان هادئ لتشغيل الميكروفون بوضوح.</li>
                  <li>المشرف يستطيع تسجيل الحصة وحفظها وإتاحتها كمرجع للطلاب.</li>
                </ul>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
