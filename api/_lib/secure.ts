/**
 * 로그인 확인 + 구글시트 중계.
 * 브라우저는 시트 주소를 모르고, 로그인할 때 받은 출입증(token)으로 이 서버를 거쳐서만 시트를 씁니다.
 *
 * 환경변수: SHEET_KEY = Apps Script '잠금' 파일에서 만든 비밀 열쇠
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { ApiResult } from './core.js';

type Row = Record<string, any>;
type Session = { u: string; r: string; p: string; e: number };
type Ctx = { headers?: Record<string, unknown>; gasUrl: string };

const TOKEN_MS = 6 * 3600e3;          // 6시간마다 계정이 살아 있는지 다시 확인
const RENEW_MS = 30 * 24 * 3600e3;    // 30일 넘게 쓰지 않으면 다시 로그인
const ACTIVE = ['활성', 'Active', '정상'];
const PIN_KEYS = ['PIN', '접속PIN', '비밀번호', 'pin', 'password'];
const ACTIONS = ['create', 'add', 'update', 'delete', 'overwrite', 'create_sheet'];

const deny = (status: number, message: string, code = ''): ApiResult => ({ status, body: { result: 'error', message, code } });
const str = (v: unknown) => String(v ?? '').trim();
const idOf = (u: Row) => str(u['아이디'] || u.id);
const pinOf = (u: Row) => str(u['PIN'] || u.pin);
const roleOf = (u: Row) => str(u['권한레벨'] || u.role) || 'User';
const statusOf = (u: Row) => str(u['상태'] || u.status) || '비활성';
const isAdmin = (r: string) => r === 'SuperAdmin' || r === 'Admin';
const same = (a: string, b: string) => {
  const x = createHash('sha256').update(a).digest(), y = createHash('sha256').update(b).digest();
  return timingSafeEqual(x, y);
};

/**
 * 출입증 서명용 비밀값. SHEET_KEY 를 넣기 전에는 임시 값으로 로그인만 되게 합니다.
 * 임시 값이 쓰이는 동안은 시트도 아직 잠기지 않은 상태이며, 잠그기는 SHEET_KEY 가 있어야만 됩니다.
 */
const secret = (): string => {
  const base = process.env.SHEET_KEY || process.env.VITE_TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || `before-lock:${process.env.VERCEL_PROJECT_ID || ''}`;
  return createHash('sha256').update(`erp-session:${base}`).digest('hex');
};
const mac = (text: string) => createHmac('sha256', secret()).update(text).digest('base64url');
const pinMark = (u: Row) => mac(`pin:${idOf(u)}:${pinOf(u)}`).slice(0, 16);

const issue = (u: Row): string => {
  const s: Session = { u: idOf(u), r: roleOf(u), p: pinMark(u), e: Date.now() + TOKEN_MS };
  const text = Buffer.from(JSON.stringify(s)).toString('base64url');
  return `${text}.${mac(text)}`;
};
const open = (headers: Record<string, unknown> = {}): Session | null => {
  const [text, sig] = str(headers['authorization']).replace(/^Bearer\s+/i, '').split('.');
  if (!text || !sig || !same(sig, mac(text))) return null;
  try { return JSON.parse(Buffer.from(text, 'base64url').toString()); } catch { return null; }
};
/** 유효한 출입증인지 확인. 시간이 지났으면 null */
export const session = (headers?: Record<string, unknown>): Session | null => {
  const s = open(headers);
  return s && s.e > Date.now() ? s : null;
};

const withoutPin = (u: Row): Row => Object.fromEntries(Object.entries(u).filter(([k]) => !PIN_KEYS.includes(k.trim())));

/** Apps Script 호출. 읽기는 GET, 쓰기는 POST (두 가지 모두 비밀 열쇠를 함께 보냄) */
export async function callSheet(gasUrl: string, input: { sheets: string[] } | Row, timeout = 50000): Promise<any> {
  const key = process.env.SHEET_KEY || '';
  if (Array.isArray((input as any).sheets)) {
    const q = new URLSearchParams({ sheets: (input as any).sheets.join(','), cache_bust: String(Date.now()) });
    if (key) q.set('key', key);
    const res = await fetch(`${gasUrl}${gasUrl.includes('?') ? '&' : '?'}${q}`, { redirect: 'follow', signal: AbortSignal.timeout(timeout) });
    return res.json();
  }
  const res = await fetch(gasUrl, {
    method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(key ? { ...input, key } : input),
    signal: AbortSignal.timeout(timeout),
  });
  return res.json();
}

const readUsers = async (gasUrl: string): Promise<Row[] | null> => {
  try {
    const data = await callSheet(gasUrl, { sheets: ['User_Master'] });
    return Array.isArray(data?.User_Master) ? data.User_Master : null;
  } catch (e) {
    console.error('[Auth] user read failed', (e as Error).message);
    return null;
  }
};

/** 비밀번호를 여러 번 틀리면 15분 동안 막음 */
const fails = new Map<string, number[]>();
const recent = (key: string) => (fails.get(key) || []).filter((t) => Date.now() - t < 15 * 60e3);
const addFail = (key: string) => { if (fails.size > 5000) fails.clear(); fails.set(key, [...recent(key), Date.now()]); };
const ipOf = (h: Record<string, unknown> = {}) => str(h['x-real-ip'] || h['x-forwarded-for']).split(',')[0].trim() || 'local';

const noFormula = (v: unknown, max = 100) => { const s = str(v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max); return /^[=+\-@]/.test(s) ? `'${s}` : s; };

/** /api/session : 로그인, 출입증 갱신, 직원 가입 신청 */
export async function handleSession(b: Row, ctx: Ctx, notifySignup: (b: Row) => Promise<unknown>): Promise<ApiResult> {
  const ip = ipOf(ctx.headers);

  if (b.op === 'login') {
    const id = str(b.id).toLowerCase(), pin = str(b.pin);
    if (!id || !pin) return deny(400, '아이디와 비밀번호를 입력하세요.');
    if (recent(`ip:${ip}`).length >= 20 || recent(`id:${id}`).length >= 8) return deny(429, '비밀번호를 여러 번 틀려 잠시 막았습니다. 15분 뒤 다시 시도하세요.', 'locked');
    const users = await readUsers(ctx.gasUrl);
    if (!users) return deny(502, '구글시트를 읽지 못했습니다.');
    const user = users.find((u) => idOf(u).toLowerCase() === id && pinOf(u) !== '' && same(pinOf(u), pin));
    if (!user) { addFail(`ip:${ip}`); addFail(`id:${id}`); return deny(401, '아이디(ID) 또는 비밀번호(PIN)가 일치하지 않습니다.', 'invalid'); }
    fails.delete(`id:${id}`);
    if (statusOf(user) === '승인대기') return deny(403, '관리자 승인을 기다리고 있는 계정입니다.', 'pending');
    if (!ACTIVE.includes(statusOf(user))) return deny(403, '비활성화되었거나 접근이 제한된 계정입니다.', 'inactive');
    return { status: 200, body: { result: 'success', token: issue(user), user: withoutPin(user) } };
  }

  if (b.op === 'renew') {
    const s = open(ctx.headers);
    if (!s || s.e + RENEW_MS < Date.now()) return deny(401, '다시 로그인해 주세요.', 'expired');
    const users = await readUsers(ctx.gasUrl);
    if (!users) return deny(502, '구글시트를 읽지 못했습니다.');
    const user = users.find((u) => idOf(u) === s.u);
    if (!user || !ACTIVE.includes(statusOf(user)) || !same(pinMark(user), s.p)) return deny(401, '다시 로그인해 주세요.', 'expired');
    return { status: 200, body: { result: 'success', token: issue(user) } };
  }

  if (b.op === 'signup') {
    if (recent(`signup:${ip}`).length >= 5) return deny(429, '가입 신청이 너무 자주 들어왔습니다. 15분 뒤 다시 시도하세요.');
    const id = str(b.id), pin = str(b.pin);
    if (!/^[^\s=+\-@,|][^\s,|]{1,39}$/.test(id) || !str(b.name)) return deny(400, '성명과 아이디를 확인하세요.');
    if (pin.length < 4 || pin.length > 40 || /^[=+\-@]/.test(pin)) return deny(400, '비밀번호(PIN)는 4자리 이상으로 정하세요.');
    const users = await readUsers(ctx.gasUrl);
    if (!users) return deny(502, '구글시트를 읽지 못했습니다.');
    if (users.some((u) => idOf(u).toLowerCase() === id.toLowerCase())) return deny(409, '이미 사용 중인 아이디입니다.', 'duplicate');
    addFail(`signup:${ip}`);
    const data = {
      '아이디': id, '이름': noFormula(b.name, 40), '휴대폰': noFormula(b.phone, 20), '부서': noFormula(b.department, 20),
      '이메일': noFormula(b.email), 'PIN': pin, '권한레벨': 'Guest', '상태': '승인대기',
      '등록일': new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }),
    };
    const out = await callSheet(ctx.gasUrl, { action: 'create', sheetName: 'User_Master', sheet: 'User_Master', data });
    if (!out || out.result === 'error' || out.error) return deny(502, '회원가입 요청에 실패했습니다.');
    await notifySignup({ name: data['이름'], id, department: data['부서'], phone: data['휴대폰'] });
    return { status: 200, body: { result: 'success' } };
  }
  return deny(400, '알 수 없는 요청입니다.');
}

/** 관리자가 아니어도 메뉴 권한을 받은 사람인지 확인 */
const hasMenu = async (gasUrl: string, userId: string, menu: string): Promise<boolean> => {
  const data = await callSheet(gasUrl, { sheets: ['Menu_Permissions'] });
  const row = (data?.Menu_Permissions || []).find((p: Row) => str(p['메뉴ID'] || p.menuId) === menu);
  return !!row && str(row['접근가능아이디'] || row['접근가능레벨'] || row.allowedRoles || row.allowedUserIds).split(',').map((x) => x.trim()).includes(userId);
};
/** 로그인·로그아웃 기록처럼 본인 접속 상태만 바꾸는 요청 */
const onlyOwnStatus = (s: Session, action: string, data: Row) =>
  action === 'update' && str(data['아이디'] || data.id) === s.u && Object.keys(data).every((k) => ['아이디', 'id'].includes(k) || k.includes('접속') || k.includes('로그아웃'));

/** /api/sheet : 로그인한 사람만 시트를 읽고 씀 */
export async function handleSheet(b: Row, ctx: Ctx): Promise<ApiResult> {
  const s = session(ctx.headers);
  if (!s) return deny(401, '로그인이 필요합니다.', 'expired');
  try {
    if (Array.isArray(b.sheets)) {
      const sheets = [...new Set(b.sheets.map(str))].filter((n) => n && n.length <= 60 && !n.includes(','));
      if (!sheets.length || sheets.length > 20) return deny(400, '시트 이름을 확인하세요.');
      const data = await callSheet(ctx.gasUrl, { sheets });
      if (!data || data.result === 'error' || data.status === 'error') return deny(502, str(data?.message) || '구글시트를 읽지 못했습니다.');
      if (Array.isArray(data.User_Master) && !isAdmin(s.r)) data.User_Master = data.User_Master.map(withoutPin);
      return { status: 200, body: data };
    }

    const data: Row = b.data && typeof b.data === 'object' ? b.data : {};
    if (b.action === 'uploadImage' || b.action === 'sendEmail') {
      return { status: 200, body: await callSheet(ctx.gasUrl, { action: b.action, data }) };
    }
    const sheet = str(b.sheet), action = str(b.action);
    if (!ACTIONS.includes(action) || !sheet || sheet.length > 60) return deny(400, '요청 내용을 확인하세요.');
    if (sheet === 'User_Master') {
      for (const k of PIN_KEYS) if (k in data && !str(data[k])) delete data[k]; // 빈 값으로 비밀번호를 지우지 않음
    }
    const menu = ({ User_Master: 'accounts', Menu_Permissions: 'accounts', AdminCodes: 'settings', Homepage_Settings: 'settings' } as Record<string, string>)[sheet];
    if (menu && !isAdmin(s.r) && !(sheet === 'User_Master' && onlyOwnStatus(s, action, data))) {
      if (action === 'overwrite' && sheet === 'User_Master') return deny(403, '관리자만 할 수 있는 작업입니다.');
      if (!(await hasMenu(ctx.gasUrl, s.u, menu))) return deny(403, '관리자만 할 수 있는 작업입니다.');
    }
    const send = (act: string) => callSheet(ctx.gasUrl, { action: act, sheetName: sheet, sheet, data, payload: data });
    let out = await send(action);
    // 시트가 아직 없으면 고치기 대신 새로 만들어 저장 (새 시트 코드는 '고치기'로는 시트를 만들지 않음)
    if (action === 'update' && out?.result === 'not_found') out = await send('create');
    return { status: 200, body: out };
  } catch (e) {
    console.error('[Sheet] relay failed', (e as Error).name);
    return deny(502, '구글시트에 연결하지 못했습니다. 잠시 후 다시 시도하세요.');
  }
}

/** /api/homepage : 새 홈페이지(homepage 폴더)가 쓰는 창구. 로그인 없이 되는 것은 설정 읽기와 새 신청 저장뿐 */
const APPLY_KEYS = ['성명', '성별', '생년월일', '나이', '전화번호', '이메일', '우편번호', '자택주소', '교단', '교회', '교회주소', '수강과목', '수강명칭', '구분', '수강료', '등록일', '비고', '개인정보동의', '개인 정보 수집 및 이용 동의'];
export async function handleHomepage(method: string, b: Row, gasUrl: string): Promise<ApiResult> {
  try {
    const data = await callSheet(gasUrl, { sheets: ['Homepage_Settings'] }, 20000);
    if (!Array.isArray(data?.Homepage_Settings)) return deny(502, '설정을 읽지 못했습니다.');
    const site: Record<string, unknown> = {};
    for (const r of data.Homepage_Settings as Row[]) if (/^[a-zA-Z]{2,20}$/.test(str(r['키']))) site[str(r['키'])] = r['값'];
    const off = (k: string) => ['0', 'false', 'off'].includes(str(site[k]).toLowerCase());
    if (method === 'GET') {
      if (off('repOpen')) delete site.rep;
      if (off('phoneOpen') && str(site.email)) delete site.phone; // 공개하지 않기로 한 번호는 밖으로 내보내지 않음
      return { status: 200, body: { result: 'success', site } };
    }
    if (method !== 'POST') return deny(405, 'Method not allowed');
    if (off('open') || off('apply')) return deny(403, '지금은 수강 신청을 받지 않습니다.', 'closed');
    const id = str(b.id), row: Row = b.row && typeof b.row === 'object' ? b.row : {};
    if (!/^WEB-\d{6}-[0-9a-f]{8}$/.test(id) || !str(row['성명'])) return deny(400, '신청 내용을 확인해 주세요.');
    const clean: Row = { '수강생번호': id };
    for (const k of APPLY_KEYS) if (k in row) clean[k] = typeof row[k] === 'number' ? row[k] : noFormula(str(row[k]).replace(/^'/, ''), 300);
    // 같은 신청을 다시 보내면 수강생번호가 같아 한 줄로 저장됨
    const out = await callSheet(gasUrl, { action: 'update', sheetName: 'Students', sheet: 'Students', data: { ...clean, '상태': '미등록', '등록상태': '미등록' } });
    if (out?.result !== 'success') return deny(502, '저장하지 못했습니다.');
    return { status: 200, body: { result: 'success' } };
  } catch (e) {
    console.error('[Homepage] failed', (e as Error).name);
    return deny(502, '구글시트에 연결하지 못했습니다.');
  }
}
