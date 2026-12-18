/**
 * Vercel / Netlify 서버리스 공용 API 로직.
 * server.ts 의 /api/* 라우트 중 "상태가 필요 없는 것"만 옮겼습니다.
 *
 * 환경변수
 *  - VITE_TELEGRAM_BOT_TOKEN (또는 TELEGRAM_BOT_TOKEN)
 *  - VITE_TELEGRAM_CHAT_ID   (또는 TELEGRAM_CHAT_ID)
 *  - VITE_GAS_URL            (구글 Apps Script 웹 앱 URL)
 */

const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbym7e2ne4n1cBLlf5kM4SozWqa689pU1Vq6eQBfcGQV_xkwhlpQE4v_kfOFHjdF-pWm/exec';

export type ApiResult = { status: number; body: unknown };

const escapeHtml = (text: unknown): string => {
  if (text === null || text === undefined || text === '') return '';
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};

const nowKst = () => new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });

async function sendTelegram(message: string): Promise<boolean> {
  const token = process.env.VITE_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.VITE_TELEGRAM_CHAT_ID || process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.warn('[Telegram] Token or Chat ID is missing. Skipping.');
    return false;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML' }),
    });
    if (!res.ok) {
      console.error('[Telegram] send failed', res.status, await res.text());
      return false;
    }
    return true;
  } catch (e) {
    console.error('[Telegram] send error', e);
    return false;
  }
}

export async function handleApi(route: string, method: string, body: any): Promise<ApiResult> {
  const b = body && typeof body === 'object' ? body : {};

  switch (route) {
    case 'health':
      return { status: 200, body: { status: 'ok', runtime: 'serverless' } };

    case 'get-gas-url':
      return { status: 200, body: { url: process.env.VITE_GAS_URL || DEFAULT_GAS_URL } };

    case 'set-gas-url': {
      // 서버리스에는 영구 저장소(파일)가 없습니다. 각 브라우저의 localStorage 와
      // VITE_GAS_URL 환경변수가 주소를 보관하므로 여기서는 검증만 하고 성공으로 응답합니다.
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      const url = typeof b.url === 'string' ? b.url : '';
      if (!url.startsWith('http')) return { status: 400, body: { error: 'Invalid URL' } };
      return { status: 200, body: { success: true, url, persisted: false } };
    }

    case 'notify-login': {
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      await sendTelegram(
        `<b>[사용자 로그인 알림]</b>\n👤 이름: ${escapeHtml(b.name)}\n🏢 부서: ${escapeHtml(b.department)}\n🔒 권한: ${escapeHtml(b.role)}\n⏰ 시간: ${nowKst()}`
      );
      return { status: 200, body: { success: true } };
    }

    case 'notify-signup': {
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      await sendTelegram(
        `<b>[신규 회원가입 승인요청]</b>\n👤 이름: ${escapeHtml(b.name)}\n🆔 아이디: ${escapeHtml(b.id)}\n🏢 부서: ${escapeHtml(b.department)}\n📱 휴대폰: ${escapeHtml(b.phone || '-')}\n⏰ 시간: ${nowKst()}`
      );
      return { status: 200, body: { success: true } };
    }

    case 'notify-logout': {
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      const reason = b.reason ? `\n❓ 사유: ${escapeHtml(b.reason)}` : '';
      await sendTelegram(
        `<b>[사용자 로그아웃 알림]</b>\n👤 이름: ${escapeHtml(b.name)}\n🏢 부서: ${escapeHtml(b.department)}\n🔒 권한: ${escapeHtml(b.role)}${reason}\n⏰ 시간: ${nowKst()}`
      );
      return { status: 200, body: { success: true } };
    }

    default:
      return { status: 404, body: { error: 'Not found' } };
  }
}

/** Vercel (Node 런타임) 핸들러 생성기 */
export const vercelHandler = (route: string) => async (req: any, res: any) => {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const out = await handleApi(route, req.method || 'GET', body);
  res.status(out.status).json(out.body);
};
