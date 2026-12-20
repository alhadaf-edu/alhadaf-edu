'use client';

import { FormEvent, RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { Room, RoomEvent, Track } from 'livekit-client';

interface GuestClassInfo {
  id: string;
  title: string;
  roomName: string;
  status: string;
  studentAccessMode?: string;
}

interface GuestTrack {
  id: string;
  name: string;
  track: Track;
}

function AttachedGuestTrack({ item }: { item: GuestTrack }) {
  const elementRef = useRef<HTMLMediaElement>(null);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    item.track.attach(element);
    return () => {
      item.track.detach(element);
    };
  }, [item.track]);

  return item.track.kind === Track.Kind.Video
    ? <video ref={elementRef as RefObject<HTMLVideoElement>} autoPlay playsInline className="h-full w-full object-cover" />
    : <audio ref={elementRef as RefObject<HTMLAudioElement>} autoPlay />;
}

export default function LiveClassGuestPage() {
  const params = useParams();
  const classId = String(params?.id || '');
  const [inviteToken, setInviteToken] = useState('');
  const [inviteReady, setInviteReady] = useState(false);
  const [liveClass, setLiveClass] = useState<GuestClassInfo | null>(null);
  const [name, setName] = useState('');
  const [requestId, setRequestId] = useState('');
  const [proof, setProof] = useState('');
  const [guestToken, setGuestToken] = useState('');
  const [guestServerUrl, setGuestServerUrl] = useState('');
  const [requestStatus, setRequestStatus] = useState<'pending' | 'rejected'>('pending');
  const [tracks, setTracks] = useState<GuestTrack[]>([]);
  const [micOn, setMicOn] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const roomRef = useRef<Room | null>(null);

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    setInviteToken(fragment.get('invite') || '');
    setInviteReady(true);
  }, []);

  useEffect(() => {
    if (!inviteReady) return;
    if (!classId || !inviteToken) {
      setError('رابط دعوة الضيف غير صالح.');
      setLoading(false);
      return;
    }

    let active = true;
    fetch('/api/live-classes/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'validate', classId, inviteToken }),
      cache: 'no-store',
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'رابط الدعوة غير متاح.');
        if (active) setLiveClass(data.liveClass);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'تعذر التحقق من رابط الدعوة.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [classId, inviteToken, inviteReady]);

  const submitRequest = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/live-classes/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', classId, inviteToken, name }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر إرسال طلب الدخول.');
      setRequestId(data.requestId);
      setProof(data.proof);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إرسال طلب الدخول.');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!requestId || !proof || guestToken) return;
    let active = true;
    const checkApproval = async () => {
      try {
        const response = await fetch('/api/live-classes/guest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'status', requestId, proof }),
          cache: 'no-store',
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'تعذر التحقق من حالة الطلب.');
        if (!active) return;
        if (data.status === 'rejected') setRequestStatus('rejected');
        if (data.status === 'approved' && data.token?.token && data.token?.serverUrl) {
          setGuestServerUrl(data.token.serverUrl);
          setGuestToken(data.token.token);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'تعذر التحقق من حالة الطلب.');
      }
    };
    void checkApproval();
    const interval = setInterval(checkApproval, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [requestId, proof, guestToken]);

  const syncTracks = useCallback((room: Room) => {
    const next: GuestTrack[] = [];
    const addParticipantTracks = (participant: { identity: string; name?: string; trackPublications: Map<string, { track?: Track }> }) => {
      participant.trackPublications.forEach((publication) => {
        if (publication.track) {
          next.push({
            id: `${participant.identity}-${publication.track.kind}`,
            name: participant.name || 'مشارك',
            track: publication.track,
          });
        }
      });
    };
    addParticipantTracks(room.localParticipant);
    room.remoteParticipants.forEach(addParticipantTracks);
    setTracks(next);
  }, []);

  useEffect(() => {
    if (!guestToken || !guestServerUrl || !liveClass) return;
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    room
      .on(RoomEvent.TrackSubscribed, () => syncTracks(room))
      .on(RoomEvent.TrackUnsubscribed, () => syncTracks(room))
      .on(RoomEvent.LocalTrackPublished, () => syncTracks(room))
      .on(RoomEvent.LocalTrackUnpublished, () => syncTracks(room))
      .on(RoomEvent.ParticipantConnected, () => syncTracks(room))
      .on(RoomEvent.ParticipantDisconnected, () => syncTracks(room));

    let active = true;
    room.connect(guestServerUrl, guestToken)
      .then(() => {
        if (active) syncTracks(room);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'تعذر الاتصال بغرفة الحصة.');
      });

    return () => {
      active = false;
      room.disconnect();
      roomRef.current = null;
    };
  }, [guestToken, guestServerUrl, liveClass, syncTracks]);

  const toggleMicrophone = async () => {
    const room = roomRef.current;
    if (!room) return;
    await room.localParticipant.setMicrophoneEnabled(!micOn);
    setMicOn(!micOn);
    syncTracks(room);
  };

  const toggleCamera = async () => {
    const room = roomRef.current;
    if (!room) return;
    await room.localParticipant.setCameraEnabled(!cameraOn);
    setCameraOn(!cameraOn);
    syncTracks(room);
  };

  const leaveRoom = () => {
    roomRef.current?.disconnect();
    setGuestToken('');
    setRequestId('');
    setProof('');
    setGuestServerUrl('');
  };

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white sm:p-8" dir="rtl">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-2 text-2xl font-bold">{liveClass?.title || 'دخول ضيف إلى الحصة'}</h1>
        {loading ? (
          <p className="mt-8 text-slate-300">جاري التحقق من رابط الدعوة...</p>
        ) : error && !guestToken ? (
          <div className="mt-8 rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-red-200">{error}</div>
        ) : guestToken ? (
          <section className="mt-6 space-y-4">
            {error && <p className="rounded-xl bg-red-500/10 p-3 text-red-200">{error}</p>}
            <div className="grid min-h-[50vh] gap-3 sm:grid-cols-2">
              {tracks.filter((item) => item.track.kind === Track.Kind.Video).map((item) => (
                <div key={item.id} className="relative min-h-56 overflow-hidden rounded-2xl bg-slate-900">
                  <AttachedGuestTrack item={item} />
                  <span className="absolute bottom-3 right-3 rounded-lg bg-black/70 px-3 py-1 text-sm">{item.name}</span>
                </div>
              ))}
              {tracks.filter((item) => item.track.kind === Track.Kind.Audio).map((item) => (
                <AttachedGuestTrack key={item.id} item={item} />
              ))}
              {tracks.filter((item) => item.track.kind === Track.Kind.Video).length === 0 && (
                <div className="flex items-center justify-center rounded-2xl bg-slate-900 text-slate-300">تم الاتصال بالحصة. لا توجد كاميرات نشطة حاليًا.</div>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              <button onClick={() => void toggleMicrophone()} className="rounded-xl bg-slate-800 px-5 py-3 font-semibold">
                {micOn ? 'إيقاف الميكروفون' : 'تشغيل الميكروفون'}
              </button>
              <button onClick={() => void toggleCamera()} className="rounded-xl bg-slate-800 px-5 py-3 font-semibold">
                {cameraOn ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}
              </button>
              <button onClick={leaveRoom} className="rounded-xl bg-red-600 px-5 py-3 font-semibold">مغادرة الحصة</button>
            </div>
          </section>
        ) : requestId ? (
          <div className="mt-8 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-amber-100">
            {requestStatus === 'rejected' ? 'لم تتم الموافقة على طلب دخولك.' : 'تم إرسال طلب دخولك. انتظر موافقة المعلم؛ ستنضم تلقائيًا عند الموافقة.'}
          </div>
        ) : (
          <form onSubmit={submitRequest} className="mt-8 max-w-lg space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-300">أدخل اسمك لطلب الدخول. لن تتمكن من الانضمام قبل موافقة المعلم.</p>
            <input
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="اسمك"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3"
            />
            {error && <p className="text-sm text-red-300">{error}</p>}
            <button disabled={submitting} className="rounded-xl bg-emerald-600 px-5 py-3 font-bold disabled:opacity-50">
              {submitting ? 'جاري إرسال الطلب...' : 'طلب الدخول كضيف'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
