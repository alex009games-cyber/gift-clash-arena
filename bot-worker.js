/**
 * SLING CLUB — Telegram Bot & Serverless Backend
 * Деплоится бесплатно на Cloudflare Workers (100 000 запросов/день за 0$)
 *
 * Переменные окружения (Environment Variables в Cloudflare Dashboard):
 * - BOT_TOKEN: токен вашего бота от @BotFather
 * - WEBAPP_URL: https://alex009games-cyber.github.io/gift-clash-arena/
 * - ADSGRAM_SECRET: секрет из личного кабинета AdsGram (для S2S-коллбэков)
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. S2S-коллбэк от AdsGram (серверное подтверждение 100 реклам)
    if (url.pathname === '/api/adsgram-reward') {
      const userId = url.searchParams.get('userid');
      const secret = url.searchParams.get('secret');
      if (secret !== env.ADSGRAM_SECRET || !userId) {
        return new Response('Forbidden', { status: 403 });
      }
      // Засчитываем +1 просмотр в базу (Cloudflare KV или Supabase)
      return new Response('OK', { status: 200 });
    }

    // 2. Telegram Bot Webhook
    if (request.method === 'POST' && url.pathname === '/bot') {
      try {
        const update = await request.json();
        if (update.message?.text === '/start') {
          const chatId = update.message.chat.id;
          const webappUrl = env.WEBAPP_URL || 'https://alex009games-cyber.github.io/gift-clash-arena/';
          
          await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: 'Добро пожаловать в SLING CLUB! 🎯\n\nФизическая арена 1v1, взлом сейфов, трюковые удары и еженедельный сейф со Звёздами и NFT-подарками!',
              reply_markup: {
                inline_keyboard: [[
                  { text: '🎮 Играть в SLING CLUB', web_app: { url: webappUrl } }
                ]]
              }
            })
          });
        }
      } catch (err) {
        return new Response(err.message, { status: 500 });
      }
      return new Response('OK');
    }

    // 3. Проверка криптографической подписи Telegram initData (Античит)
    if (request.method === 'POST' && url.pathname === '/api/verify') {
      const { initData } = await request.json();
      const user = await verifyInitData(initData, env.BOT_TOKEN);
      if (!user) return Response.json({ ok: false, error: 'Invalid hash' }, { status: 403 });
      return Response.json({ ok: true, user });
    }

    return new Response('SLING CLUB API & Bot Worker running!');
  }
};

async function verifyInitData(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const checkString = [...params.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([k,v]) => `${k}=${v}`).join('\n');
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secret = await crypto.subtle.sign('HMAC', key, enc.encode(botToken));
  const signKey = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', signKey, enc.encode(checkString));
  const hex = [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
  if (hex !== hash) return null;
  return JSON.parse(params.get('user') || 'null');
}
