/** 여러 함수가 같이 쓰는 것: 같은 사이트 확인, 쿠키, 잦은 요청 막기 */
export const COOKIE = 'sjw';
export const token = (req) => (/(?:^|;\s*)sjw=([\w.-]+)/.exec(req.headers.cookie || '') || [])[1] || '';
export const cookie = (value) => `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${value ? 14 * 86400 : 0}`;
export const sameSite = (req) => {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
};
export const readBody = (req) => {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  return b && typeof b === 'object' && !Array.isArray(b) ? b : null;
};
const hits = new Map();
export const tooMany = (req, name, max) => {
  const key = name + String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const now = Date.now(), list = (hits.get(key) || []).filter((t) => now - t < 10 * 60e3);
  list.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(key, list);
  return list.length > max;
};
