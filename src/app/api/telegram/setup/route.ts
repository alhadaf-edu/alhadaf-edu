import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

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

  const [meRes, setRes, infoRes, cmdRes] = await Promise.all([
    fetch(`https://api.telegram.org/bot${botToken}/getMe`),
    fetch(`https://api.telegram.org/bot${botToken}/setWebhook?url=${encodeURIComponent(webhookUrl)}`),
    fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`),
    fetch(`https://api.telegram.org/bot${botToken}/setMyCommands`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        commands: [
          { command: 'start', description: 'بدء التحقق من الحساب والقائمة الرئيسية' },
          { command: 'verify', description: 'تأكيد رقم الهاتف لإنشاء الحساب' },
          { command: 'plans', description: 'عرض باقات الاشتراك والأسعار' },
          { command: 'help', description: 'مساعدة ودعم المنصة' },
        ],
      }),
    }),
  ]);

  const [meData, setData, infoData, cmdData] = await Promise.all([
    meRes.json(),
    setRes.json(),
    infoRes.json(),
    cmdRes.json(),
  ]);

  return NextResponse.json({
    ok: Boolean(setData?.ok),
    webhookUrl,
    bot: meData?.result ? { id: meData.result.id, username: meData.result.username, first_name: meData.result.first_name } : meData,
    webhookInfo: infoData?.result || infoData,
    telegramResponse: setData,
    commandsResponse: cmdData,
  });
}
