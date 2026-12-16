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
  const containerRef = useRef<HTMLDivElement>(null);
  const onAuthRef = useRef(onAuth);
  onAuthRef.current = onAuth;

  const [loadingWidget, setLoadingWidget] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [widgetError, setWidgetError] = useState('');

  const cleanBotUsername = botUsername.replace(/^@/, '').trim();

  useEffect(() => {
    (window as any).onTelegramAuth = async (user: TelegramUser) => {
      setWidgetError('');
      setVerifying(true);
      try {
        const res = await fetch('/api/auth/telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user }),
        });
        const data = await res.json();
        if (!res.ok) {
          setWidgetError(data?.error || 'تعذر التحقق من حساب Telegram.');
          setVerifying(false);
          return;
        }
        onAuthRef.current(user);
      } catch {
        setWidgetError('حدث خطأ في الاتصال أثناء التحقق من Telegram.');
      } finally {
        setVerifying(false);
      }
    };

    const container = containerRef.current;
    if (!container) return;
    container.innerHTML = '';
    setLoadingWidget(true);
    setWidgetError('');

    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.setAttribute('data-telegram-login', cleanBotUsername);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-radius', '16');
    script.setAttribute('data-request-access', 'write');
    script.setAttribute('data-userpic', 'true');
    script.setAttribute('data-onauth', 'onTelegramAuth(user)');
    script.async = true;

    script.onload = () => {
      setLoadingWidget(false);
    };

    script.onerror = () => {
      setLoadingWidget(false);
      setWidgetError('تعذر تحميل زر Telegram الرسمي. تأكد من الاتصال أو من إعداد /setdomain في @BotFather.');
    };

    container.appendChild(script);

    return () => {
      if (container) {
        container.innerHTML = '';
      }
    };
  }, [cleanBotUsername]);

  return (
    <div
      className={`w-full rounded-2xl border border-[#24A1DE]/25 bg-[#24A1DE]/5 dark:bg-[#24A1DE]/10 p-3 text-center space-y-2 ${
        disabled || verifying ? 'opacity-60 pointer-events-none' : ''
      } ${className}`}
    >
      <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-[#1E88BE] dark:text-[#5bc0f8]">
        <svg className="h-3.5 w-3.5 fill-current shrink-0" viewBox="0 0 24 24">
          <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
        </svg>
        <span>{verifying ? 'جاري التحقق من حساب Telegram...' : buttonText}</span>
      </div>

      {/* Official Telegram Login Widget container */}
      <div
        ref={containerRef}
        className="flex justify-center items-center min-h-[40px] [&>iframe]:mx-auto"
      />

      {loadingWidget && (
        <p className="text-[10px] text-slate-400 animate-pulse">
          جاري تحميل زر Telegram الرسمي (@{cleanBotUsername})...
        </p>
      )}

      {widgetError && (
        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
          {widgetError}
        </p>
      )}
    </div>
  );
}
