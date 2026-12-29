/**
 * Vercel / Netlify 서버리스 공용 API 로직.
 * server.ts 의 /api/* 라우트 중 "상태가 필요 없는 것"만 옮겼습니다.
 *
 * 환경변수
 *  - TELEGRAM_BOT_TOKEN (예전 이름 VITE_TELEGRAM_BOT_TOKEN 도 됨)
 *  - TELEGRAM_CHAT_ID   (선택. 없으면 ERP 설정에서 고른 대화방)
 *  - VITE_GAS_URL            (구글 Apps Script 웹 앱 URL)
 *  - SHEET_KEY               (구글시트 비밀 열쇠)
 */
import { gzipSync } from 'node:zlib';
import { handleHomepage } from './homepage.js';
import { handleAdmin } from './homepageAdmin.js';
import { EDU_URL, eduHash } from './edu.js';

const HOMEPAGE = 'https://super-j-worship.vercel.app';
import { callSheet, handleSession, handleSheet, session } from './secure.js';

const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbym7e2ne4n1cBLlf5kM4SozWqa689pU1Vq6eQBfcGQV_xkwhlpQE4v_kfOFHjdF-pWm/exec';

export type ApiResult = { status: number; body: unknown };

const escapeHtml = (text: unknown): string => {
  if (text === null || text === undefined || text === '') return '';
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
};

const nowKst = () => new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });

const rawToken = () => (process.env.TELEGRAM_BOT_TOKEN || process.env.VITE_TELEGRAM_BOT_TOKEN || '').trim();
/** 안내 문장이나 따옴표가 함께 붙여넣어져도 토큰(숫자:영문숫자) 부분만 사용 */
const botToken = () => (/\d{6,}:[A-Za-z0-9_-]{30,}/.exec(rawToken().replace(/[\s\u200b-\u200d\ufeff]+/g, '')) || [])[0] || '';
const SYSTEM_SHEET = 'System_Settings';
let chat = { id: '', at: 0 };
/** 알림 받을 대화방: 환경변수가 없으면 ERP [설정 → 시스템 설정]에서 고른 방 */
async function chatOf(): Promise<string> {
  const fixed = process.env.TELEGRAM_CHAT_ID || process.env.VITE_TELEGRAM_CHAT_ID;
  if (fixed) return fixed;
  if (Date.now() - chat.at < 60_000) return chat.id;
  const rows = (await fetchSheets(process.env.VITE_GAS_URL || DEFAULT_GAS_URL, [SYSTEM_SHEET]))?.[SYSTEM_SHEET];
  if (rows) chat = { id: String(rows.find((r) => r['키'] === 'telegramChat')?.['값'] ?? ''), at: Date.now() };
  return chat.id;
}

/** 관리자 화면의 텔레그램 연결: 봇에게 말을 건 대화방 목록 보기, 고르기 */
async function telegramSetup(b: any, gasUrl: string): Promise<ApiResult> {
  const token = botToken();
  if (!token) return { status: 200, body: { result: 'success', ready: false, ...(rawToken() ? { ready: true, wrong: 'shape' } : {}) } };
  const bot = async (path: string) => (await fetch(`https://api.telegram.org/bot${token}/${path}`, { signal: AbortSignal.timeout(15000) })).json() as Promise<any>;
  try {
    const me = await bot('getMe');
    if (!me?.ok) return { status: 200, body: { result: 'success', ready: true, wrong: 'refused' } };
    const up = await bot(`getUpdates?limit=100&allowed_updates=${encodeURIComponent('["message","edited_message","channel_post","my_chat_member"]')}`);
    // 다른 프로그램이 이 봇의 메시지를 받고 있으면 목록이 비어 있음. 끊지 않고 어디인지(호스트)만 알려 줌
    const hook = String((await bot('getWebhookInfo'))?.result?.url || '');
    const taken = hook ? (/^https?:\/\/([^/:?#]+)/.exec(hook) || [])[1] || '다른 주소' : up?.ok ? '' : 'polling';
    const found = new Map<string, { id: string; name: string; group: boolean }>();
    const add = (c: any) => found.set(String(c.id), { id: String(c.id), name: String(c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || c.id), group: c.type !== 'private' });
    for (const u of up?.result || []) {
      const c = (u.message || u.edited_message || u.my_chat_member || u.channel_post)?.chat;
      if (c) add(c);
    }
    // 번호로 찾기: 봇에게 [시작]을 누른 적이 있는 대화방만 텔레그램이 알려 줌
    const byId = String(b.pick || b.find || '').trim();
    if (byId && !found.has(byId)) {
      if (!/^-?\d{5,20}$/.test(byId)) return { status: 400, body: { result: 'error', message: '숫자로 된 번호를 넣어 주세요.' } };
      const c = (await bot(`getChat?chat_id=${byId}`))?.result;
      if (!c) return { status: 400, body: { result: 'error', message: '그 번호의 대화방을 찾지 못했습니다. 봇에게 [시작]을 눌렀는지, 번호가 맞는지 확인해 주세요.' } };
      add(c);
    }
    if (b.pick) {
      const to = found.get(String(b.pick));
      if (!to) return { status: 400, body: { result: 'error', message: '대화방을 다시 불러온 뒤 골라 주세요.' } };
      const row = { '키': 'telegramChat', '값': to.id };
      if (!(await writeSheet(gasUrl, SYSTEM_SHEET, 'update', row)) && !(await writeSheet(gasUrl, SYSTEM_SHEET, 'create', row))) return { status: 502, body: { result: 'error', message: '저장하지 못했습니다.' } };
      chat = { id: to.id, at: Date.now() };
      const sent = await sendTelegram(`<b>[알림 연결 완료]</b>\n이 대화방으로 수강 신청, 신규 등록, 미등록 알림을 보내 드립니다.\n⏰ 시간: ${nowKst()}`);
      return { status: 200, body: { result: 'success', sent } };
    }
    return { status: 200, body: { result: 'success', ready: true, bot: me.result.username, name: me.result.first_name, current: await chatOf(), taken, chats: [...found.values()].reverse() } };
  } catch (e) {
    console.error('[Telegram] setup failed', (e as Error).name);
    return { status: 502, body: { result: 'error', message: '텔레그램에 연결하지 못했습니다.' } };
  }
}

async function sendTelegram(message: string): Promise<boolean> {
  const token = botToken();
  const chatId = token ? await chatOf() : '';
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

/** 알림에 넣을 값 정리: 너무 긴 글은 자르고, 비어 있으면 '-' */
const field = (value: unknown, max = 100): string => {
  const text = String(value ?? '').trim();
  if (!text) return '-';
  return escapeHtml(text.length > max ? `${text.slice(0, max)}…` : text);
};

/** 시트 날짜(문자열 또는 ISO 시각)를 한국 날짜 YYYY-MM-DD 로 변환 */
export const toKstDate = (value: unknown): string => {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (!raw.includes('T')) {
    const m = raw.match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
};

const MAX_LIST = 40;

/** 수강생 시트 → 미등록 현황 메시지. 기준은 대시보드와 같음(미등록·미납), 상태가 빈 칸이면 미등록으로 봄 */
export function buildUnregisteredReport(students: any[], now = new Date()): { count: number; message: string } {
  const today = toKstDate(now.toISOString());
  const list = students
    .filter((s) => String(s['성명'] || s['이름'] || s.name || '').trim())
    .filter((s) => ['미등록', '미납', ''].includes(String(s['상태'] || s['신청상태'] || s.status || '').trim()))
    .map((s) => {
      const date = toKstDate(s['등록일'] || s['신청일'] || s.joinDate);
      const days = date ? Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / 86400000)) : null;
      return {
        name: String(s['성명'] || s['이름'] || s.name).trim(),
        course: String(s['수강과목'] || s.course || '').trim() || '과목 미지정',
        date,
        days,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const byCourse = new Map<string, number>();
  list.forEach((s) => byCourse.set(s.course, (byCourse.get(s.course) || 0) + 1));
  const courses = [...byCourse.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
  const fresh = list.filter((s) => s.days !== null && s.days <= 1).length;

  const lines = list.slice(0, MAX_LIST).map((s) => {
    const when = s.days === null ? '신청일 없음' : s.days === 0 ? '오늘' : `${s.days}일째`;
    return `${s.days !== null && s.days <= 1 ? '🆕' : '•'} ${field(s.name, 20)} (${field(s.course, 20)}) - ${when}`;
  });
  if (list.length > MAX_LIST) lines.push(`… 외 ${list.length - MAX_LIST}명`);

  const message = list.length === 0
    ? `<b>[미등록 현황]</b>\n현재 미등록 수강생이 없습니다.\n⏰ 기준: ${nowKst()}`
    : `<b>[미등록 현황]</b>\n👥 미등록: 총 ${list.length}명 (어제·오늘 신청 ${fresh}명)\n\n` +
      `<b>과목별</b>\n${courses.map(([n, c]) => `• ${field(n, 20)}: ${c}명`).join('\n')}\n\n` +
      `<b>명단 (최근 신청순)</b>\n${lines.join('\n')}\n\n⏰ 기준: ${nowKst()}`;
  return { count: list.length, message };
}

async function fetchSheets(gasUrl: string, names: string[]): Promise<Record<string, any[]> | null> {
  try {
    const data = await callSheet(gasUrl, { sheets: names }, 45000);
    return names.every((n) => Array.isArray(data?.[n])) ? data : null;
  } catch (e) {
    console.error('[Sheet] read failed', (e as Error).name);
    return null;
  }
}

async function writeSheet(gasUrl: string, sheet: string, action: 'create' | 'update' | 'delete' | 'overwrite', data: unknown): Promise<boolean> {
  try {
    const out = await callSheet(gasUrl, { action, sheetName: sheet, sheet, data }, 30000);
    return out?.result === 'success' || out?.success === true;
  } catch (e) {
    console.error('[Sheet] write failed', (e as Error).name);
    return false;
  }
}

/** 신규 등록 알림을 이미 보낸 수강생 목록 시트 (중복 알림 방지) */
const LOG_SHEET = '알림기록';
const MAX_PER_RUN = 10;

const studentKey = (s: any): string => {
  const id = String(s['수강생번호'] || s['신청번호'] || '').trim();
  const name = String(s['성명'] || s['이름'] || '').trim();
  return id || `${name}/${String(s['전화번호'] || s['휴대폰번호'] || '').trim()}`;
};
const logRow = (key: string, name: unknown, note: string) => ({
  '수강생번호': key, '성명': String(name ?? ''), '알림일시': nowKst(), '비고': note,
});

const studentMessage = (b: any): string => {
  const status = String(b.status || '미등록').trim();
  const changed = !!b.previousStatus;
  const title = changed ? '수강생 상태 변경' : status === '미등록' ? '신규 등록 알림 · 미등록' : '신규 등록 알림';
  return `<b>[${title}]</b>\n👤 이름: ${field(b.name)}\n📱 연락처: ${field(b.phone)}\n🎵 수강과목: ${field(b.course)}\n⛪ 소속: ${field(b.church)}\n` +
    `📌 상태: ${changed ? `${field(b.previousStatus)} → ` : ''}${field(status)}\n📝 경로: ${field(b.source)}\n⏰ 시간: ${nowKst()}`;
};

/** 시트에 새로 들어온 수강생(홈페이지 신청 등) 중 아직 알리지 않은 사람만 전송 */
async function notifyNewStudents(gasUrl: string): Promise<ApiResult> {
  const data = await fetchSheets(gasUrl, ['Students', LOG_SHEET]);
  if (!data) return { status: 502, body: { success: false, error: 'sheet read failed' } };
  const students = data.Students.filter((s) => String(s['성명'] || s['이름'] || '').trim());

  // 첫 실행: 기존 수강생은 이미 알린 것으로 기록만 함
  if (data[LOG_SHEET].length === 0) {
    const ok = await writeSheet(gasUrl, LOG_SHEET, 'overwrite', {
      headers: ['수강생번호', '성명', '알림일시', '비고'],
      rows: students.map((s) => logRow(studentKey(s), s['성명'] || s['이름'], '기존 수강생')),
    });
    return { status: ok ? 200 : 502, body: { success: ok, baseline: students.length, sent: 0 } };
  }

  const known = new Set(data[LOG_SHEET].map((r) => String(r['수강생번호'] ?? '').trim()));
  const fresh = students.filter((s) => {
    const key = studentKey(s);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
  let sent = 0;
  let failed = 0;
  for (const s of fresh.slice(0, MAX_PER_RUN)) {
    const key = studentKey(s);
    const name = s['성명'] || s['이름'];
    // 먼저 기록한 뒤 전송: 기록이 안 되면 5분마다 같은 알림이 반복되므로 보내지 않음
    if (!(await writeSheet(gasUrl, LOG_SHEET, 'update', logRow(key, name, '홈페이지·시트 신청')))) { failed++; continue; }
    const ok = await sendTelegram(studentMessage({
      name,
      phone: s['전화번호'] || s['휴대폰번호'],
      course: s['수강과목'],
      church: s['교회'] || s['교회명'],
      status: s['상태'] || s['신청상태'],
      source: '홈페이지 수강신청',
    }));
    if (ok) sent++;
    else {
      failed++;
      await writeSheet(gasUrl, LOG_SHEET, 'delete', { '수강생번호': key }); // 다음 확인 때 다시 시도
    }
  }
  return { status: 200, body: { success: failed === 0, sent, failed, waiting: Math.max(0, fresh.length - MAX_PER_RUN) } };
}

export type ApiContext = { headers?: Record<string, unknown>; gasUrl?: string };

const notifySignup = (b: any) => sendTelegram(
  `<b>[신규 회원가입 승인요청]</b>\n👤 이름: ${escapeHtml(b.name)}\n🆔 아이디: ${escapeHtml(b.id)}\n🏢 부서: ${escapeHtml(b.department)}\n📱 휴대폰: ${escapeHtml(b.phone || '-')}\n⏰ 시간: ${nowKst()}`
);

/** 로그인한 화면에서만 보낼 수 있는 알림 */
const LOGIN_ONLY = ['notify-login', 'notify-logout', 'notify-student', 'notify-lead', 'notify-registration', 'notify-unregistered'];

export async function handleApi(route: string, method: string, body: any, ctx: ApiContext = {}): Promise<ApiResult> {
  const b = body && typeof body === 'object' ? body : {};
  const gasUrl = ctx.gasUrl || process.env.VITE_GAS_URL || DEFAULT_GAS_URL;

  if (method === 'POST' && LOGIN_ONLY.includes(route) && !session(ctx.headers)) return { status: 401, body: { error: 'Unauthorized' } };

  switch (route) {
    case 'health':
      return { status: 200, body: { status: 'ok', runtime: 'serverless', locked: !!process.env.SHEET_KEY, telegram: !!botToken(), edu: !!EDU_URL(), eduHash: eduHash() } };

    case 'homepage':
      if (method === 'POST' && b.op === 'admin') return handleAdmin(b, gasUrl, ctx.headers);
      return handleHomepage(method, b, gasUrl, (name) => sendTelegram(`<b>[홈페이지 회원가입]</b>\n👤 이름: ${field(name)}\n⏰ 시간: ${nowKst()}`), (t) => sendTelegram(`<b>[${t[0]}]</b>\n${t.slice(1).map((x) => field(x, 150)).join('\n')}\n🔗 ${HOMEPAGE}/admin\n⏰ 시간: ${nowKst()}`));

    case 'session':
    case 'sheet': {
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      const c = { headers: ctx.headers, gasUrl };
      if (route === 'sheet' && b.action === 'telegram') {
        const who = session(ctx.headers);
        if (!who) return { status: 401, body: { result: 'error', message: '로그인이 필요합니다.' } };
        if (who.r !== 'SuperAdmin' && who.r !== 'Admin') return { status: 403, body: { result: 'error', message: '관리자만 할 수 있는 작업입니다.' } };
        return telegramSetup(b, gasUrl);
      }
      return route === 'sheet' ? handleSheet(b, c) : handleSession(b, c, notifySignup);
    }

    case 'notify-login': {
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      await sendTelegram(
        `<b>[사용자 로그인 알림]</b>\n👤 이름: ${escapeHtml(b.name)}\n🏢 부서: ${escapeHtml(b.department)}\n🔒 권한: ${escapeHtml(b.role)}\n⏰ 시간: ${nowKst()}`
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

    // 신규 수강생 등록 / 미등록 상태 변경
    case 'notify-student': {
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      if (!String(b.name || '').trim()) return { status: 400, body: { error: 'name required' } };
      const sent = await sendTelegram(studentMessage(b));
      // 자동 확인이 같은 사람을 또 알리지 않도록 기록
      if (sent && b.id && !b.previousStatus) await writeSheet(gasUrl, LOG_SHEET, 'update', logRow(field(b.id, 40), b.name, 'ERP 등록'));
      return { status: 200, body: { success: true, sent } };
    }

    // 5분마다 자동 확인 (.github/workflows/notify-new-students.yml). 이미 알린 사람은 건너뛰므로 여러 번 불러도 안전
    case 'notify-new-students':
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      return notifyNewStudents(gasUrl);

    // 상담(CRM) 신규 등록
    case 'notify-lead': {
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      if (!String(b.name || '').trim()) return { status: 400, body: { error: 'name required' } };
      const sent = await sendTelegram(
        `<b>[신규 상담 등록 알림]</b>\n👤 이름: ${field(b.name)}\n📱 연락처: ${field(b.phone)}\n📝 유입경로: ${field(b.source)}\n📌 상태: ${field(b.status)}\n⏰ 시간: ${nowKst()}`
      );
      return { status: 200, body: { success: true, sent } };
    }

    // 수강 등록(등록관리) 완료
    case 'notify-registration': {
      if (method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      if (!String(b.name || '').trim()) return { status: 400, body: { error: 'name required' } };
      const sent = await sendTelegram(
        `<b>[수강 등록 알림]</b>\n👤 이름: ${field(b.name)}\n🎵 수강강좌: ${field(b.course)}\n📅 기간: ${field(b.startDate)} ~ ${field(b.endDate)}\n📌 상태: ${field(b.status)}\n⏰ 시간: ${nowKst()}`
      );
      return { status: 200, body: { success: true, sent } };
    }

    // 미등록 현황: GET = Vercel 예약 실행(매일 아침 9시대), POST = ERP 화면의 자동 전송(처음 5분 뒤, 이후 로그인할 때마다)
    case 'notify-unregistered': {
      const isCron = method === 'GET';
      if (!isCron && method !== 'POST') return { status: 405, body: { error: 'Method not allowed' } };
      if (isCron) {
        const secret = process.env.CRON_SECRET;
        const ok = secret
          ? ctx.headers?.['authorization'] === `Bearer ${secret}`
          : String(ctx.headers?.['user-agent'] || '').startsWith('vercel-cron/');
        if (!ok) return { status: 401, body: { error: 'Unauthorized' } };
      }
      const students = (await fetchSheets(gasUrl, ['Students']))?.Students;
      if (!students) {
        if (isCron) await sendTelegram(`<b>[미등록 현황]</b>\n⚠️ 구글시트를 읽지 못해 오늘 현황을 만들지 못했습니다.\n⏰ 시간: ${nowKst()}`);
        return { status: 502, body: { success: false, sent: false, error: 'sheet read failed' } };
      }
      const { count, message } = buildUnregisteredReport(students);
      // 미등록이 없는 날은 자동 알림을 보내지 않음
      if (isCron && count === 0) return { status: 200, body: { success: true, sent: false, count } };
      const sent = await sendTelegram(message);
      return { status: 200, body: { success: true, sent, count } };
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
  const out = await handleApi(route, req.method || 'GET', body, { headers: req.headers });
  res.setHeader('Cache-Control', 'no-store');
  const text = JSON.stringify(out.body);
  // 시트가 커져도 서버 응답 한도(4.5MB)를 넘지 않도록 압축
  if (text.length > 200_000 && String(req.headers['accept-encoding'] || '').includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(out.status).send(gzipSync(text));
    return;
  }
  res.status(out.status).json(out.body);
};
