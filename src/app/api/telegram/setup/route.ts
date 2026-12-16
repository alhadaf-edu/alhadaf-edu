import { NextResponse } from 'next/server';

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://alhadaf-edu.vercel.app').replace(/\/$/, '');

export async function GET() {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!botToken) {
    return NextResponse.json(
      { ok: false, error: 'TELEGRAM_BOT_TOKEN is not set in environment variables.' },
      { status: 500 }
    );
  }

  const webhookUrl = `${SITE_URL}/api/telegram/webhook`;
  const res = await fetch(
    `https://api.telegram.org/bot${botToken}/setWebhook?url=${encodeURIComponent(webhookUrl)}`
  );
  const data = await res.json();

  return NextResponse.json({
    ok: Boolean(data?.ok),
    webhookUrl,
    telegramResponse: data,
  });
}
