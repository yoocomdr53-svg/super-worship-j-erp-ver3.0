/** 회원 기능 창구. 로그인 표시는 화면의 스크립트가 읽을 수 없는 쿠키에만 보관 */
import { ERP_URL } from '../lib/site.js';
import { cookie, readBody, sameSite, token, tooMany } from '../lib/http.js';

const LIMIT = { check: 40, join: 6, login: 20, me: 200, update: 20, password: 10, leave: 10, forgot: 5, reset: 15, logout: 100 };
const FIELDS = ['id', 'email', 'pw', 'next', 'name', 'phone', 'hello', 'agreed', 'sms', 'mail', 'ticket', 'code'];

export default async function handler(req, res) {
  const end = (status, body) => { res.setHeader('Cache-Control', 'no-store'); res.status(status).json(body); };
  if (req.method !== 'POST') return end(405, { ok: false });
  const b = readBody(req);
  if (!sameSite(req) || !b || !Object.hasOwn(LIMIT, String(b.op))) return end(400, { ok: false, message: '화면을 새로고침한 뒤 다시 해 주세요.' });
  if (tooMany(req, b.op + ':', LIMIT[b.op])) return end(429, { ok: false, message: '요청이 너무 많습니다. 10분 뒤 다시 해 주세요.' });
  if (b.op === 'logout') { res.setHeader('Set-Cookie', cookie('')); return end(200, { ok: true }); }
  const send = { op: b.op, token: token(req) };
  for (const k of FIELDS) if (k in b) send[k] = typeof b[k] === 'string' ? b[k].slice(0, 2000) : b[k];
  try {
    const r = await fetch(`${ERP_URL}/api/homepage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(send), signal: AbortSignal.timeout(50000) });
    const { token: next, result, ...out } = await r.json();
    if (next) res.setHeader('Set-Cookie', cookie(next));
    else if ((r.status === 401 && b.op !== 'login') || (b.op === 'leave' && result === 'success')) res.setHeader('Set-Cookie', cookie(''));
    return end(r.status, { ...out, ok: result === 'success' });
  } catch (e) {
    console.error('[member] failed', b.op, e?.name);
    return end(502, { ok: false, message: '잠시 연결이 되지 않습니다. 조금 뒤 다시 해 주세요.' });
  }
}
