/** 게시판, 자료, 사진, 일정, FAQ, 챗봇 창구. GET 은 공개된 것만 (잠깐 보관), POST 는 회원 글쓰기와 챗봇 */
import { ERP_URL, readSite } from '../lib/site.js';
import { cookie, readBody, sameSite, token, tooMany } from '../lib/http.js';

const LIMIT = { mine: 200, post: 20, postDelete: 30, comment: 40, commentDelete: 40, view: 200, chat: 40 };
const FIELDS = ['id', 'post', 'kind', 'title', 'text', 'q', 'past'];
export const ask = async (body, timeout = 50000) => {
  const r = await fetch(`${ERP_URL}/api/homepage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, op: 'edu' }), signal: AbortSignal.timeout(timeout) });
  return { status: r.status, ...(await r.json()) };
};
const EMPTY = { posts: [], materials: [], photos: [], events: [], faqs: [] };

export default async function handler(req, res) {
  const end = (status, body) => { res.setHeader('Cache-Control', 'no-store'); res.status(status).json(body); };
  if (req.method === 'GET') {
    try {
      const [{ site }, { result, status, ...d }] = await Promise.all([readSite(), ask({ do: 'public' }, 28000)]);
      if (result !== 'success') throw new Error('not ready');
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      res.setHeader('Vercel-CDN-Cache-Control', 'max-age=45, stale-while-revalidate=300');
      return res.status(200).json({ ok: true, ...(site.open === '1' ? d : EMPTY) });
    } catch (e) { console.error('[edu] read failed', e?.message); return end(502, { ok: false }); }
  }
  if (req.method !== 'POST') return end(405, { ok: false });
  const b = readBody(req);
  if (!sameSite(req) || !b || !Object.hasOwn(LIMIT, String(b.do))) return end(400, { ok: false, message: '화면을 새로고침한 뒤 다시 해 주세요.' });
  if (tooMany(req, `edu-${b.do}:`, LIMIT[b.do])) return end(429, { ok: false, message: '요청이 너무 많습니다. 10분 뒤 다시 해 주세요.' });
  const send = { do: b.do, token: token(req), ip: String(req.headers['x-real-ip'] || '').slice(0, 45) };
  for (const k of FIELDS) if (k in b) send[k] = typeof b[k] === 'string' ? b[k].slice(0, 6000) : k === 'past' && Array.isArray(b[k]) ? b[k].slice(-6) : undefined;
  try {
    const { status, result, ...out } = await ask(send);
    if (status === 401) res.setHeader('Set-Cookie', cookie(''));
    return end(status, { ...out, ok: result === 'success' });
  } catch (e) { console.error('[edu] failed', b.do, e?.name); return end(502, { ok: false, message: '잠시 연결이 되지 않습니다. 조금 뒤 다시 해 주세요.' }); }
}
