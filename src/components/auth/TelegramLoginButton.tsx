'use client';

import React, { useEffect, useRef, useState } from 'react';
import { TelegramUser } from '@/types';

interface TelegramLoginButtonProps {
  onAuth: (user: TelegramUser) => void;
  botUsername?: string;
  buttonText?: string;
  className?: string;
  disabled?: boolean;
  mode?: 'login' | 'register';
}

export default function TelegramLoginButton({
  onAuth,
  botUsername = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || 'AlhadaafEduBot',
  buttonText = 'الدخول السريع بحساب Telegram',
  className = '',
  disabled = false,
}: TelegramLoginButtonProps) {
  const cleanBotUsername = botUsername.replace(/^@/, '').trim();
  const onAuthRef = useRef(onAuth);
  onAuthRef.current = onAuth;

  const [starting, setStarting] = useState(false);
  const [waitingBot, setWaitingBot] = useState(false);
  const [botUrl, setBotUrl] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [error, setError] = useState('');

  // Poll Firestore session while waiting for user to press Start in @AlhadaafEduBot
  useEffect(() => {
    if (!waitingBot || !sessionId) return;

    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/auth/telegram/session?id=${encodeURIComponent(sessionId)}`);
        const data = await res.json();
        if (active && data?.status === 'verified' && data?.user) {
          setWaitingBot(false);
          onAuthRef.current(data.user);
        }
      } catch {}
    };

    const intervalId = setInterval(poll, 2000);
    const timeoutId = setTimeout(() => {
      if (active) setWaitingBot(false);
    }, 180000);

    return () => {
      active = false;
      clearInterval(intervalId);
      clearTimeout(timeoutId);
    };
  }, [waitingBot, sessionId]);

  const handleOpenTelegramBot = async () => {
    setError('');
    setStarting(true);
    try {
      const res = await fetch('/api/auth/telegram/session', { method: 'POST' });
      const data = await res.json();

      if (!res.ok || !data?.botUrl) {
        setError('تعذر تجهيز رابط البوت، حاول مرة أخرى.');
        return;
      }

      setBotUrl(data.botUrl);
      setSessionId(data.sessionId);
      setWaitingBot(true);

      // Open Telegram bot directly
      window.open(data.botUrl, '_blank', 'noopener,noreferrer');
    } catch {
      setError('حدث خطأ في الاتصال بالخادم، حاول مرة أخرى.');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="w-full space-y-2.5">
      <button
        type="button"
        disabled={disabled || starting}
        onClick={handleOpenTelegramBot}
        className={`w-full flex items-center justify-center gap-2.5 rounded-2xl bg-[#24A1DE] hover:bg-[#1E88BE] text-white p-3 text-xs font-bold shadow-md shadow-[#24A1DE]/20 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 cursor-pointer ${className}`}
      >
        <svg className="h-4 w-4 fill-current shrink-0" viewBox="0 0 24 24">
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
        </svg>
        <span>{starting ? 'جاري فتح بوت تيليجرام...' : buttonText}</span>
      </button>

      {waitingBot && botUrl && (
        <div className="rounded-2xl border border-[#24A1DE]/30 bg-[#24A1DE]/10 p-3.5 text-center space-y-2 animate-fade-in">
          <p className="text-xs font-bold text-slate-800 dark:text-white">
            افتح البوت <span className="text-[#24A1DE]" dir="ltr">@{cleanBotUsername}</span> واضغط على زر <span className="text-[#24A1DE]">بدء (Start)</span>
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            سيرسل لك البوت رسالة بها زر «تأكيد الدخول للمنصة الآن»، وبمجرد الضغط سيتم تسجيل دخولك باسمك الحقيقي على تيليجرام.
          </p>
          <a
            href={botUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#24A1DE] hover:bg-[#1E88BE] text-white px-4 py-2 text-[11px] font-bold shadow-sm transition-colors"
          >
            <span>فتح بوت @{cleanBotUsername} في تيليجرام</span>
          </a>
        </div>
      )}

      {error && (
        <p className="text-center text-[11px] font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
