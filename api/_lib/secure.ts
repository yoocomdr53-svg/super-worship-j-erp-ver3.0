/**
 * 로그인 확인 + 구글시트 중계.
 * 브라우저는 시트 주소를 모르고, 로그인할 때 받은 출입증(token)으로 이 서버를 거쳐서만 시트를 씁니다.
 *
 * 환경변수: SHEET_KEY = Apps Script '잠금' 파일에서 만든 비밀 열쇠
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { ApiResult } from './core.js';

type Row = Record<string, any>;
type Session = { u: string; r: string; p: string; e: number };
type Ctx = { headers?: Record<string, unknown>; gasUrl: string };

const TOKEN_MS = 6 * 3600e3;          // 6시간마다 계정이 살아 있는지 다시 확인
const RENEW_MS = 30 * 24 * 3600e3;    // 30일 넘게 쓰지 않으면 다시 로그인
export const ACTIVE = ['활성', 'Active', '정상'];
const PIN_KEYS = ['PIN', '접속PIN', '비밀번호', 'pin', 'password'];
const ACTIONS = ['create', 'add', 'update', 'delete', 'overwrite', 'create_sheet'];

export const deny = (status: number, message: string, code = ''): ApiResult => ({ status, body: { result: 'error', message, code } });
export const str = (v: unknown) => String(v ?? '').trim();
export const idOf = (u: Row) => str(u['아이디'] || u.id);
const pinOf = (u: Row) => str(u['PIN'] || u.pin).replace(/^'/, '');
export const roleOf = (u: Row) => str(u['권한레벨'] || u.role) || 'User';
export const statusOf = (u: Row) => str(u['상태'] || u.status) || '비활성';
const isAdmin = (r: string) => r === 'SuperAdmin' || r === 'Admin';
export const same = (a: string, b: string) => {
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
export const mac = (text: string) => createHmac('sha256', secret()).update(text).digest('base64url');
export const pinMark = (u: Row) => mac(`pin:${idOf(u)}:${pinOf(u)}`).slice(0, 16);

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
export const recent = (key: string) => (fails.get(key) || []).filter((t) => Date.now() - t < 15 * 60e3);
export const addFail = (key: string) => { if (fails.size > 5000) fails.clear(); fails.set(key, [...recent(key), Date.now()]); };
const ipOf = (h: Record<string, unknown> = {}) => str(h['x-real-ip'] || h['x-forwarded-for']).split(',')[0].trim() || 'local';

export const noFormula = (v: unknown, max = 100) => { const s = str(v).replace(/[\u0000-\u001f]/g, ' ').slice(0, max); return /^[=+\-@]/.test(s) ? `'${s}` : s; };

const mailOf = (u: Row) => str(u['이메일'] || u.email).replace(/^'/, '').toLowerCase();
export const nameOf = (u: Row) => str(u['이름'] || u.name).replace(/^'/, '');
const MAIL = /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i;

/** 비밀번호 확인 코드와 짝이 되는 표. 로그인 출입증과는 서명이 달라 서로 바꿔 쓸 수 없음 */
type Ticket = { i: string; p: string; c: string; e: number };
const packTicket = (t: Ticket) => { const x = Buffer.from(JSON.stringify(t)).toString('base64url'); return `${x}.${mac(`staff-find:${x}`)}`; };
const openTicket = (v: unknown): Ticket | null => {
  const [x, sig] = str(v).split('.');
  if (!x || !sig || !same(sig, mac(`staff-find:${x}`))) return null;
  try { const t = JSON.parse(Buffer.from(x, 'base64url').toString()); return t.e > Date.now() ? t : null; } catch { return null; }
};
const sendMail = async (gasUrl: string, to: Row, subject: string, body: string): Promise<boolean> => {
  const out = await callSheet(gasUrl, { action: 'sendEmail', data: { recipients: [{ name: nameOf(to), email: mailOf(to) }], subject, body } });
  if (out?.result === 'success' && !out.failed) return true;
  console.error('[Find] mail failed', out?.result, out?.failed);
  return false;
};

/** 로그인 화면의 ID 찾기, PW 찾기. 맞는 계정이 없어도 같은 답을 보내 계정이 있는지 알 수 없게 함 */
async function findAccount(b: Row, gasUrl: string, ip: string): Promise<ApiResult> {
  if (b.op === 'reset') {
    const t = openTicket(b.ticket), code = str(b.code).toUpperCase().replace(/[^A-Z0-9]/g, ''), pin = String(b.pin ?? '');
    if (!t) return deny(400, '시간이 지났습니다. 확인 코드를 다시 받아 주세요.', 'late');
    const key = `find-code:${t.i.toLowerCase()}`;
    if (recent(key).length >= 8) return deny(429, '코드를 여러 번 틀려 잠시 막았습니다. 15분 뒤 다시 시도하세요.');
    if (!/^[A-Za-z0-9!@#$%^&*_.-]{4,40}$/.test(pin)) return deny(400, '새 비밀번호(PIN)는 4자리 이상으로, 띄어쓰기 없이 영문·숫자·기호로 정하세요.');
    if (!same(mac(`staff-code:${t.i}:${code}`), t.c)) { addFail(key); return deny(400, '확인 코드가 맞지 않습니다. 메일을 다시 확인해 주세요.', 'code'); }
    const users = await readUsers(gasUrl);
    if (!users) return deny(502, '구글시트를 읽지 못했습니다.');
    const user = users.find((u) => idOf(u).toLowerCase() === t.i.toLowerCase() && same(pinMark(u), t.p));
    if (!user || !ACTIVE.includes(statusOf(user))) return deny(400, '이미 쓴 코드입니다. 확인 코드를 다시 받아 주세요.', 'late');
    if (same(pinOf(user), pin)) return deny(400, '지금 쓰는 비밀번호와 다르게 정하세요.');
    // 0으로 시작하는 번호나 날짜처럼 보이는 글자를 시트가 바꾸지 않도록 글자로 저장
    const data = { [user['아이디'] !== undefined ? '아이디' : 'id']: user['아이디'] ?? user.id, [user['PIN'] !== undefined ? 'PIN' : 'pin']: /^[1-9]\d{0,14}$/.test(pin) ? pin : `'${pin}` };
    const out = await callSheet(gasUrl, { action: 'update', sheetName: 'User_Master', sheet: 'User_Master', data, payload: data });
    const saved = out && out.result !== 'error' && !out.error ? (await readUsers(gasUrl))?.find((u) => idOf(u) === idOf(user)) : null;
    if (!saved || !same(pinOf(saved), pin)) return deny(502, '새 비밀번호를 저장하지 못했습니다. 관리자에게 문의하세요.');
    fails.delete(`id:${t.i.toLowerCase()}`);
    return { status: 200, body: { result: 'success' } };
  }

  const email = str(b.email).toLowerCase(), byId = b.op === 'findPw', word = str(byId ? b.id : b.name);
  if (!word || word.length > 60 || !MAIL.test(email)) return deny(400, byId ? '아이디와 이메일을 확인하세요.' : '성명과 이메일을 확인하세요.');
  const keys = [`find:${email}`, `find-ip:${ip}`];
  if (recent(keys[0]).length >= 3 || recent(keys[1]).length >= 10 || recent('forgot:all').length >= 30) return deny(429, '메일을 여러 번 요청했습니다. 15분 뒤 다시 시도하세요.');
  const users = await readUsers(gasUrl);
  if (!users) return deny(502, '구글시트를 읽지 못했습니다.');
  [...keys, 'forgot:all'].forEach(addFail);
  const found = users.filter((u) => mailOf(u) === email && ACTIVE.includes(statusOf(u)) && (byId ? idOf(u).toLowerCase() === word.toLowerCase() : nameOf(u).replace(/\s/g, '') === word.replace(/\s/g, '')));

  if (!byId) {
    if (found.length && !(await sendMail(gasUrl, found[0], '[Super j Worship ERP] 아이디 안내', `{{name}}님, 안녕하세요.\n\nERP에 등록된 아이디입니다.\n\n${found.map(idOf).join('\n')}\n\n요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.\n\nSuper j Worship ERP`))) return deny(502, '메일을 보내지 못했습니다. 잠시 뒤 다시 시도하세요.');
    return { status: 200, body: { result: 'success' } };
  }
  // 표에는 적은 그대로의 아이디와, 계정이 없어도 모양이 같은 값을 넣어 계정이 있는지 알 수 없게 함
  const user = found[0], id = word;
  const code = Array.from(randomBytes(8), (x) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[x % 31]).join('');
  if (user && !(await sendMail(gasUrl, user, '[Super j Worship ERP] 비밀번호 확인 코드', `{{name}}님, 안녕하세요.\n\nERP 비밀번호(PIN)를 새로 정할 때 쓰는 확인 코드입니다.\n\n${code}\n\n30분 안에 로그인 화면에 적어 주세요. 요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.\n\nSuper j Worship ERP`))) return deny(502, '메일을 보내지 못했습니다. 잠시 뒤 다시 시도하세요.');
  return { status: 200, body: { result: 'success', ticket: packTicket({ i: id, p: user ? pinMark(user) : mac(`none:${randomBytes(16).toString('hex')}`).slice(0, 16), c: mac(`staff-code:${id}:${code}`), e: Date.now() + 30 * 60e3 }) } };
}

/** /api/session : 로그인, 출입증 갱신, 직원 가입 신청, ID·PW 찾기 */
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

  if (b.op === 'findId' || b.op === 'findPw' || b.op === 'reset') {
    try { return await findAccount(b, ctx.gasUrl, ip); }
    catch (e) { console.error('[Find] failed', (e as Error).name); return deny(502, '잠시 연결이 되지 않습니다. 조금 뒤 다시 시도하세요.'); }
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
      if (sheets.includes('Homepage_Members') && !isAdmin(s.r) && !(await hasMenu(ctx.gasUrl, s.u, 'settings'))) return deny(403, '관리자만 볼 수 있습니다.');
      const data = await callSheet(ctx.gasUrl, { sheets });
      if (!data || data.result === 'error' || data.status === 'error') return deny(502, str(data?.message) || '구글시트를 읽지 못했습니다.');
      if (Array.isArray(data.Homepage_Members)) data.Homepage_Members = data.Homepage_Members.map(withoutPin);
      if (Array.isArray(data.User_Master) && !isAdmin(s.r)) data.User_Master = data.User_Master.map(withoutPin);
      return { status: 200, body: data };
    }

    const data: Row = b.data && typeof b.data === 'object' ? b.data : {};
    if (b.action === 'uploadImage' || b.action === 'sendEmail') {
      return { status: 200, body: await callSheet(ctx.gasUrl, { action: b.action, data }) };
    }
    const sheet = str(b.sheet), action = str(b.action);
    if (!ACTIONS.includes(action) || !sheet || sheet.length > 60) return deny(400, '요청 내용을 확인하세요.');
    if (sheet === 'Homepage_Members') {
      // ERP 에서는 이용 상태만 바꾸거나 삭제할 수 있음
      const id = str(data['회원번호']);
      if (!/^M-[0-9a-f]{12}$/.test(id) || !['update', 'delete'].includes(action)) return deny(400, '요청 내용을 확인하세요.');
      if (action === 'update' && (!['활성', '정지'].includes(str(data['상태'])) || Object.keys(data).length !== 2)) return deny(400, '요청 내용을 확인하세요.');
    }
    if (sheet === 'User_Master') {
      for (const k of PIN_KEYS) if (k in data && !str(data[k])) delete data[k]; // 빈 값으로 비밀번호를 지우지 않음
    }
    const menu = ({ User_Master: 'accounts', Menu_Permissions: 'accounts', AdminCodes: 'settings', Homepage_Settings: 'settings', Homepage_Members: 'settings', System_Settings: 'settings' } as Record<string, string>)[sheet];
    if (menu && !isAdmin(s.r) && !(sheet === 'User_Master' && onlyOwnStatus(s, action, data))) {
      if (action === 'overwrite' && sheet === 'User_Master') return deny(403, '관리자만 할 수 있는 작업입니다.');
      if (!(await hasMenu(ctx.gasUrl, s.u, menu))) return deny(403, '관리자만 할 수 있는 작업입니다.');
    }
    // 홈페이지 관리 화면의 메뉴별 권한은 그 화면에서 최고 관리자만 바꿀 수 있음
    if (sheet === 'Homepage_Settings' && Array.isArray(data.rows)) data.rows = data.rows.filter((r: Row) => str(r?.['키']).replace(/^'/, '') !== '관리메뉴');
    if (sheet === 'Homepage_Settings' && action !== 'overwrite' && Object.values(data).some((v) => str(v).replace(/^'/, '') === '관리메뉴')) return deny(403, '홈페이지 관리 화면에서 바꿔 주세요.');
    if (sheet === 'Homepage_Settings' && action === 'overwrite') {
      const now = (await callSheet(ctx.gasUrl, { sheets: [sheet] }))?.[sheet];
      if (!Array.isArray(now) || !Array.isArray(data.rows)) return deny(502, '지금 설정을 읽지 못해 저장하지 않았습니다. 잠시 뒤 다시 시도하세요.');
      const given = new Set(data.rows.map((r: Row) => str(r['키'])));
      data.headers = ['키', '값'];
      data.rows = [...data.rows, ...now.filter((r: Row) => str(r['키']) && !given.has(str(r['키']))).map((r: Row) => ({ '키': r['키'], '값': typeof r['값'] === 'string' && /^\S/.test(r['값']) && !/^[01]$|^'/.test(r['값']) ? `'${r['값']}` : r['값'] }))];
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
