/** 관리 페이지(/admin) 창구. 확인과 저장은 모두 ERP 서버가 하고, 로그인 표시는 스크립트가 읽을 수 없는 쿠키에만 보관 */
import { DEFAULTS, ERP_URL, toSite } from '../lib/site.js';
import { readBody, sameSite, tooMany } from '../lib/http.js';

const LIMIT = { login: 15, load: 200, settings: 100, photo: 40, notice: 60, noticeDelete: 60, member: 60, perm: 60, logout: 60, eduState: 200, eduSave: 200, eduDelete: 100, eduUploadStart: 60, eduUploadChunk: 600, eduImage: 400 };
const FIELDS = ['id', 'pin', 'values', 'key', 'data', 'title', 'text', 'kind', 'top', 'show', 'no', 'act', 'on', 'menus', 'state', 'name', 'mime', 'size', 'upload', 'offset', 'total'];
const cookie = (v) => `sjwa=${v}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${v ? 8 * 3600 : 0}`;

export default async function handler(req, res) {
  const end = (status, body) => { res.setHeader('Cache-Control', 'no-store'); res.status(status).json(body); };
  if (req.method !== 'POST') return end(405, { ok: false });
  const b = readBody(req);
  if (!req.headers.origin || !sameSite(req) || !b || !Object.hasOwn(LIMIT, String(b.do))) return end(400, { ok: false, message: '화면을 새로고침한 뒤 다시 해 주세요.' });
  if (tooMany(req, `admin-${b.do}:`, LIMIT[b.do])) return end(429, { ok: false, message: '요청이 너무 많습니다. 10분 뒤 다시 해 주세요.' });
  if (b.do === 'logout') { res.setHeader('Set-Cookie', cookie('')); return end(200, { ok: true }); }
  const token = (/(?:^|;\s*)sjwa=([\w.-]+)/.exec(req.headers.cookie || '') || [])[1] || '';
  if (b.do !== 'login' && !token) return end(401, { ok: false, message: '' });
  const send = { op: 'admin', do: b.do, token };
  for (const k of FIELDS) if (k in b) send[k] = b[k];
  try {
    const r = await fetch(`${ERP_URL}/api/homepage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(send), signal: AbortSignal.timeout(55000) });
    const { token: next, result, ...out } = await r.json();
    if (next) res.setHeader('Set-Cookie', cookie(next));
    else if (r.status === 401 && b.do !== 'login') res.setHeader('Set-Cookie', cookie(''));
    if (out.settings) { out.site = toSite(out.settings); delete out.settings; }
    if (b.do === 'load' && result === 'success') out.defaults = DEFAULTS;
    return end(r.status, { ...out, ok: result === 'success' });
  } catch (e) {
    console.error('[admin] failed', b.do, e?.name);
    return end(502, { ok: false, message: '잠시 연결이 되지 않습니다. 조금 뒤 다시 해 주세요.' });
  }
}
