/**
 * /api/homepage : 새 홈페이지(homepage 폴더)가 쓰는 창구.
 *  GET            공개 설정과 홈페이지에 올린 공지
 *  POST {op}      apply(수강 신청), check, join, login, me, update, password, leave, forgot, reset
 *
 * 회원은 yoocomdr60 시트의 '회원관리'에 저장하고(연결 전에는 ERP 시트의 Homepage_Members), 비밀번호는 되돌릴 수 없게 암호화(scrypt)합니다.
 * ERP 직원 계정(User_Master)과는 완전히 따로입니다.
 */
import { randomBytes, scrypt } from 'node:crypto';
import type { ApiResult } from './core.js';
import { addFail, callSheet, deny, mac, noFormula, recent, same, str } from './secure.js';
import { EDU_URL, eduRead, eduWrite, handleEdu, T } from './edu.js';

type Row = Record<string, any>;
const MEMBERS = 'Homepage_Members';
const TOKEN_MS = 14 * 24 * 3600e3;
const ok = (body: Row = {}): ApiResult => ({ status: 200, body: { result: 'success', ...body } });
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
const plain = (v: unknown) => str(v).replace(/^'/, '');

const hash = (pw: string, salt: string) => new Promise<string>((res, rej) =>
  scrypt(pw.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k.toString('hex')))));
const seal = async (pw: string) => { const salt = randomBytes(16).toString('hex'); return `s1:${salt}:${await hash(pw, salt)}`; };
const DUMMY = `s1:${'0'.repeat(32)}:${'0'.repeat(64)}`;
const matches = async (pw: string, saved: string) => { const [v, salt, h] = (saved || DUMMY).split(':'); return same(await hash(pw, salt || '0'), h || '') && v === 's1' && !!saved; };

const pack = (kind: string, data: Row) => { const t = Buffer.from(JSON.stringify(data)).toString('base64url'); return `${t}.${mac(`${kind}.${t}`)}`; };
const unpack = (kind: string, token: unknown): Row | null => {
  const [t, sig] = str(token).split('.');
  if (!t || !sig || !same(sig, mac(`${kind}.${t}`))) return null;
  try { const d = JSON.parse(Buffer.from(t, 'base64url').toString()); return d.e > Date.now() ? d : null; } catch { return null; }
};
/** 맞는 회원이 없을 때 넣는 값. 진짜 표시와 모양이 같아, 받은 쪽에서 가입 여부를 알 수 없음 */
const noMark = () => mac(`none:${randomBytes(16).toString('hex')}`).slice(0, 16);
const mark = (m: Row) => mac(`mpw:${str(m['비밀번호'])}`).slice(0, 16);
const issue = (m: Row) => pack('member', { m: str(m['회원번호']), p: mark(m), e: Date.now() + TOKEN_MS });
const show = (m: Row) => ({ id: str(m['아이디']), name: plain(m['이름']), email: plain(m['이메일']), phone: str(m['휴대폰']), joined: str(m['가입일']).slice(0, 10), sms: str(m['문자수신']) === '동의', mail: str(m['이메일수신']) === '동의' });

/** 회원관리 탭의 칸 이름 ↔ 이 파일에서 쓰는 이름 */
const fromEdu = (m: Row): Row => ({ ...m, '휴대폰': m['휴대폰번호'], '상태': str(m['회원상태']) === '정상' ? '활성' : '정지' });
const toEdu = (m: Row): Row => {
  const { '회원번호': _n, '휴대폰': phone, '상태': st, ...o } = m;
  for (const k of Object.keys(o)) o[k] = plain(o[k]);
  return { ...o, ...(phone !== undefined ? { '휴대폰번호': plain(phone) } : {}), ...(st !== undefined ? { '회원상태': st === '활성' ? '정상' : '정지' } : {}) };
};
const oldMembers = async (gasUrl: string): Promise<Row[]> => {
  const d = await callSheet(gasUrl, { sheets: [MEMBERS] });
  if (!Array.isArray(d?.[MEMBERS])) throw new Error('members read failed');
  return d[MEMBERS].filter((m: Row) => str(m['회원번호']));
};
let moved = false;
/** ERP 시트에 남은 회원을 yoocomdr60 으로 옮김. 옮긴 것을 확인한 뒤에만 예전 줄을 지움 */
async function moveMembers(gasUrl: string, now: Row[]): Promise<boolean> {
  const old = await oldMembers(gasUrl);
  for (const m of old) {
    const no = str(m['회원번호']);
    if (!now.some((x) => str(x['회원번호']) === no || str(x['아이디']) === str(m['아이디']))) await eduWrite(T.member, 'add', no, { ...toEdu(m), '권한': '회원' });
  }
  if (old.length) {
    const check = (await eduRead([T.member]))[T.member];
    for (const m of old) if (check.some((x) => str(x['회원번호']) === str(m['회원번호']) && str(x['비밀번호']) === str(m['비밀번호']))) await callSheet(gasUrl, { action: 'delete', sheetName: MEMBERS, sheet: MEMBERS, data: { '회원번호': m['회원번호'] } });
  }
  moved = true;
  return old.length > 0;
}
export const members = async (gasUrl: string): Promise<Row[]> => {
  if (!EDU_URL()) return oldMembers(gasUrl);
  let rows = (await eduRead([T.member]))[T.member];
  if (!moved && await moveMembers(gasUrl, rows)) rows = (await eduRead([T.member]))[T.member];
  return rows.filter((m) => str(m['회원번호'])).map(fromEdu);
};
export const save = async (gasUrl: string, action: 'create' | 'update' | 'delete', data: Row) => {
  if (EDU_URL()) {
    if (!(await eduWrite(T.member, action === 'create' ? 'add' : action, str(data['회원번호']), action === 'delete' ? {} : { ...toEdu(data), ...(action === 'create' ? { '권한': '회원' } : {}) }))) throw new Error('member not found');
    return;
  }
  const out = await callSheet(gasUrl, { action, sheetName: MEMBERS, sheet: MEMBERS, data });
  if (!['success', 'deleted'].includes(out?.result)) throw new Error('member write failed');
};
const signedIn = async (gasUrl: string, token: unknown): Promise<Row | null> => {
  const t = unpack('member', token);
  if (!t) return null;
  const m = (await members(gasUrl)).find((x) => str(x['회원번호']) === t.m);
  return m && str(m['상태']) === '활성' && same(mark(m), str(t.p)) ? m : null;
};

/* ---- 입력 확인 (화면과 같은 기준) ---- */
const badId = (v: string) => !/^[a-z][a-z0-9]{3,19}$/.test(v);
const badMail = (v: string) => v.length > 100 || !/^[^\s@,;"'<>]+@[^\s@,;"'<>]+\.[a-z]{2,}$/i.test(v);
const badPhone = (v: string) => !/^(010-\d{4}|01[16789]-\d{3,4})-\d{4}$/.test(v);
const badName = (v: string) => !/^[가-힣a-zA-Z\s]{2,40}$/.test(v);
const badPw = (v: string, id: string) => v.length < 8 || v.length > 100 || /\s/.test(v) || !/[a-z]/i.test(v) || !/\d/.test(v) || v.toLowerCase().includes(id);

const APPLY_KEYS = ['성명', '성별', '생년월일', '나이', '전화번호', '이메일', '우편번호', '자택주소', '교단', '교회', '교회주소', '수강과목', '수강명칭', '구분', '수강료', '등록일', '비고', '개인정보동의', '개인 정보 수집 및 이용 동의'];

const siteOf = (rows: Row[]) => {
  const site: Row = {};
  for (const r of rows) if (/^[a-zA-Z]{2,20}$/.test(str(r['키']))) site[str(r['키'])] = r['값'];
  return { site, off: (k: string) => ['0', 'false', 'off'].includes(str(site[k]).toLowerCase()) };
};
/** ERP 공지 가운데 '홈페이지에도 보이기'를 켠 글만. 작성한 직원 이름은 보내지 않음 */
export const publicNotices = (rows: Row[]) => rows
  .filter((n) => ['true', '1'].includes(str(n['홈페이지']).toLowerCase()) && str(n['상태'] || n.status) !== '비공개' && str(n['제목'] || n.title))
  .map((n) => {
    const raw = str(n['작성일'] || n.date), d = /T.*Z$/.test(raw) ? new Date(Date.parse(raw) + 9 * 3600e3).toISOString() : raw;
    return { id: str(n.ID || n.id), title: plain(n['제목'] || n.title).slice(0, 200), text: plain(n['내용'] || n.content).slice(0, 10000), kind: str(n['카테고리'] || n.category || '일반'), date: d.slice(0, 10), top: str(n['상태']) === '중요' || str(n['필독']).toLowerCase() === 'true' };
  })
  .sort((a, b) => Number(b.top) - Number(a.top) || b.date.localeCompare(a.date)).slice(0, 200);

export async function handleHomepage(method: string, b: Row, gasUrl: string, notifyJoin: (name: string) => Promise<unknown>, notify: (text: string[]) => Promise<unknown>): Promise<ApiResult> {
  if (method === 'POST' && b.op === 'edu') return handleEdu(b, gasUrl, /^[\da-f.:]{3,45}$/i.test(str(b.ip)) ? str(b.ip) : 'local', () => (b.token ? signedIn(gasUrl, b.token) : Promise.resolve(null)), notify);
  try {
    if (method === 'GET') {
      const data = await callSheet(gasUrl, { sheets: ['Homepage_Settings', 'Notices'] }, 20000);
      if (!Array.isArray(data?.Homepage_Settings)) return deny(502, '설정을 읽지 못했습니다.');
      const { site, off } = siteOf(data.Homepage_Settings);
      if (off('repOpen')) delete site.rep;
      if (off('phoneOpen') && str(site.email)) delete site.phone; // 공개하지 않기로 한 번호는 밖으로 내보내지 않음
      return ok({ site, notices: publicNotices(data.Notices || []) });
    }
    if (method !== 'POST') return deny(405, 'Method not allowed');
    switch (b.op || (b.row ? 'apply' : '')) {
      case 'apply': return await apply(b, gasUrl);

      case 'check': {
        const id = str(b.id);
        if (badId(id)) return deny(400, '아이디를 확인해 주세요.');
        return ok({ free: !(await members(gasUrl)).some((m) => str(m['아이디']) === id) });
      }

      case 'join': {
        const id = str(b.id), email = str(b.email), phone = str(b.phone), name = str(b.name), pw = String(b.pw ?? '');
        if (badId(id)) return deny(400, '아이디를 확인해 주세요.');
        if (badMail(email)) return deny(400, '이메일을 확인해 주세요.');
        if (badPw(pw, id)) return deny(400, '비밀번호를 확인해 주세요.');
        if (badName(name) || badPhone(phone)) return deny(400, '성명과 휴대폰 번호를 확인해 주세요.');
        if (!Array.isArray(b.agreed) || b.agreed.length !== 3 || !b.agreed.every((x: unknown) => x === true)) return deny(400, '필수 약관에 동의해 주세요.');
        const list = await members(gasUrl);
        if (list.some((m) => str(m['아이디']) === id)) return deny(409, '이미 사용 중인 아이디입니다.', 'id');
        if (list.some((m) => plain(m['이메일']).toLowerCase() === email.toLowerCase())) return deny(409, '이미 가입한 이메일입니다. 로그인해 주세요.', 'email');
        const m: Row = {
          '회원번호': `M-${randomBytes(6).toString('hex')}`, '아이디': id, '이름': name, '이메일': noFormula(email), '휴대폰': phone, '가입인사': noFormula(b.hello, 200),
          '상태': '활성', '가입일': kst(), '약관동의일시': kst(), '문자수신': b.sms === true ? '동의' : '안 함', '이메일수신': b.mail === true ? '동의' : '안 함', '수신동의일시': b.sms === true || b.mail === true ? kst() : '', '비밀번호': await seal(pw),
        };
        await save(gasUrl, 'create', m);
        await notifyJoin(name);
        return ok({ token: issue(m), user: show(m) });
      }

      case 'login': {
        const id = str(b.id).toLowerCase(), pw = String(b.pw ?? '').slice(0, 200), key = `member:${id}`;
        if (!id || !pw) return deny(400, '아이디와 비밀번호를 적어 주세요.');
        if (recent(key).length >= 8) return deny(429, '비밀번호를 여러 번 틀려 잠시 막았습니다. 15분 뒤 다시 로그인해 주세요.');
        const m = (await members(gasUrl)).find((x) => str(x['아이디']) === id || plain(x['이메일']).toLowerCase() === id);
        if (!(await matches(pw, str(m?.['비밀번호']))) || !m) { addFail(key); return deny(401, '아이디 또는 비밀번호가 맞지 않습니다.'); }
        if (str(m['상태']) !== '활성') return deny(403, '이용이 정지된 계정입니다. 교육원에 문의해 주세요.');
        if (EDU_URL()) await eduWrite(T.member, 'update', str(m['회원번호']), { '마지막 로그인 시간': kst() }).catch(() => null);
        return ok({ token: issue(m), user: show(m) });
      }

      case 'me': {
        const m = await signedIn(gasUrl, b.token);
        if (!m) return deny(401, '다시 로그인해 주세요.');
        const st = (await callSheet(gasUrl, { sheets: ['Students'] }))?.Students || [];
        const mine = st.filter((s: Row) => str(s['회원아이디']) === str(m['아이디'])).map((s: Row) => ({ course: str(s['수강과목']), date: str(s['등록일']).slice(0, 10), state: str(s['상태']) }));
        return ok({ user: show(m), applied: mine.reverse().slice(0, 20) });
      }

      case 'update': {
        const m = await signedIn(gasUrl, b.token);
        if (!m) return deny(401, '다시 로그인해 주세요.');
        const email = str(b.email), phone = str(b.phone);
        if (badMail(email) || badPhone(phone)) return deny(400, '이메일과 휴대폰 번호를 확인해 주세요.');
        if ((await members(gasUrl)).some((x) => x['회원번호'] !== m['회원번호'] && plain(x['이메일']).toLowerCase() === email.toLowerCase())) return deny(409, '다른 회원이 쓰는 이메일입니다.');
        const next = { '회원번호': m['회원번호'], '이메일': noFormula(email), '휴대폰': phone, '문자수신': b.sms === true ? '동의' : '안 함', '이메일수신': b.mail === true ? '동의' : '안 함', '수신동의일시': kst() };
        await save(gasUrl, 'update', next);
        return ok({ user: show({ ...m, ...next }) });
      }

      case 'password':
      case 'leave': {
        const m = await signedIn(gasUrl, b.token);
        if (!m) return deny(401, '다시 로그인해 주세요.');
        const key = `member:${str(m['아이디'])}`;
        if (recent(key).length >= 8) return deny(429, '비밀번호를 여러 번 틀려 잠시 막았습니다. 15분 뒤 다시 해 주세요.');
        if (!(await matches(String(b.pw ?? '').slice(0, 200), str(m['비밀번호'])))) { addFail(key); return deny(400, '지금 비밀번호가 맞지 않습니다.'); }
        if (b.op === 'leave') { await save(gasUrl, 'delete', { '회원번호': m['회원번호'] }); return ok(); }
        if (badPw(String(b.next ?? ''), str(m['아이디']))) return deny(400, '새 비밀번호를 확인해 주세요.');
        const next = { '회원번호': m['회원번호'], '비밀번호': await seal(String(b.next)) };
        await save(gasUrl, 'update', next);
        return ok({ token: issue(next) });
      }

      // 비밀번호 찾기: 맞는 회원이 없어도 같은 답을 보내 가입 여부를 알 수 없게 함
      case 'forgot': {
        const id = str(b.id).toLowerCase(), email = str(b.email).toLowerCase(), key = `forgot:${id}`;
        if (badId(id) || badMail(email)) return deny(400, '아이디와 이메일을 확인해 주세요.');
        if (recent(key).length >= 3 || recent('forgot:all').length >= 30) return deny(429, '메일을 여러 번 보냈습니다. 15분 뒤 다시 해 주세요.');
        addFail(key); addFail('forgot:all');
        const m = (await members(gasUrl)).find((x) => str(x['아이디']) === id && plain(x['이메일']).toLowerCase() === email && str(x['상태']) === '활성');
        const code = Array.from(randomBytes(8), (x) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[x % 31]).join('');
        if (m) {
          const out = await callSheet(gasUrl, { action: 'sendEmail', data: { recipients: [{ name: plain(m['이름']), email: plain(m['이메일']) }], subject: '[Super J Worship] 비밀번호 확인 코드', body: `{{name}}님, 안녕하세요.\n\n비밀번호를 새로 정할 때 쓰는 확인 코드입니다.\n\n${code}\n\n30분 안에 홈페이지에 적어 주세요. 요청하지 않으셨다면 이 메일은 무시하셔도 됩니다.\n\nSuper J Worship` } });
          if (out?.result !== 'success' || out.failed) return deny(502, '메일을 보내지 못했습니다. 잠시 뒤 다시 해 주세요.');
        }
        return ok({ ticket: pack('reset', { p: m ? mark(m) : noMark(), c: mac(`code:${id}:${code}`), i: id, e: Date.now() + 30 * 60e3 }) });
      }
      case 'reset': {
        const t = unpack('reset', b.ticket), code = str(b.code).toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!t) return deny(400, '시간이 지났습니다. 확인 코드를 다시 받아 주세요.');
        const key = `reset:${t.i}`;
        if (recent(key).length >= 8) return deny(429, '코드를 여러 번 틀려 잠시 막았습니다. 15분 뒤 다시 해 주세요.');
        const m = same(mac(`code:${t.i}:${code}`), t.c) ? (await members(gasUrl)).find((x) => str(x['아이디']) === t.i && str(x['상태']) === '활성' && same(mark(x), str(t.p))) : null;
        if (!m) { addFail(key); return deny(400, '확인 코드가 맞지 않습니다. 메일을 다시 확인해 주세요.'); }
        if (badPw(String(b.next ?? ''), t.i)) return deny(400, '새 비밀번호를 확인해 주세요.');
        const next = { '회원번호': m['회원번호'], '비밀번호': await seal(String(b.next)) };
        await save(gasUrl, 'update', next);
        return ok();
      }
      default: return deny(400, '알 수 없는 요청입니다.');
    }
  } catch (e) {
    console.error('[Homepage] failed', (e as Error).message);
    return deny(502, '잠시 연결이 되지 않습니다. 조금 뒤 다시 해 주세요.');
  }
}

async function apply(b: Row, gasUrl: string): Promise<ApiResult> {
  const data = await callSheet(gasUrl, { sheets: ['Homepage_Settings'] }, 20000);
  if (!Array.isArray(data?.Homepage_Settings)) return deny(502, '설정을 읽지 못했습니다.');
  const { off } = siteOf(data.Homepage_Settings);
  if (off('open') || off('apply')) return deny(403, '지금은 수강 신청을 받지 않습니다.', 'closed');
  const id = str(b.id), row: Row = b.row && typeof b.row === 'object' ? b.row : {};
  if (!/^WEB-\d{6}-[0-9a-f]{8}$/.test(id) || !str(row['성명'])) return deny(400, '신청 내용을 확인해 주세요.');
  const clean: Row = { '수강생번호': id };
  for (const k of APPLY_KEYS) if (k in row) clean[k] = typeof row[k] === 'number' ? row[k] : noFormula(plain(row[k]), 300);
  const m = b.token ? await signedIn(gasUrl, b.token) : null;
  if (m) clean['회원아이디'] = str(m['아이디']);
  // 같은 신청을 다시 보내면 수강생번호가 같아 한 줄로 저장됨
  const out = await callSheet(gasUrl, { action: 'update', sheetName: 'Students', sheet: 'Students', data: { ...clean, '상태': '미등록', '등록상태': '미등록' } });
  return out?.result === 'success' ? ok() : deny(502, '저장하지 못했습니다.');
}
