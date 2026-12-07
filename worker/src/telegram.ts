import { WorkerEnv } from './env.js';

export async function sendTelegramText(env: WorkerEnv, text: string): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;

  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: env.TELEGRAM_CHAT_ID,
      text,
    }),
  });

  if (!res.ok) {
    console.error(JSON.stringify({ message: 'telegram sendMessage failed', status: res.status }));
  }
}

export async function sendTelegramReportWithDocument(
  env: WorkerEnv,
  summaryText: string,
  fileName: string,
  jsonContent: string
): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;

  await sendTelegramText(env, summaryText);

  const form = new FormData();
  form.append('chat_id', env.TELEGRAM_CHAT_ID);
  form.append('caption', `Anonim sablon dosyasi (${fileName})`);
  form.append('document', new Blob([jsonContent], { type: 'application/json' }), fileName);

  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendDocument`;
  const res = await fetch(url, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    console.error(JSON.stringify({ message: 'telegram sendDocument failed', status: res.status }));
  }
}
