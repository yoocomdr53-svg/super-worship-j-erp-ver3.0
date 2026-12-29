/** 자료 내려받기. 공개범위는 ERP 서버가 확인하고, 파일은 조각으로 받아 이어서 보냄 */
import { token } from '../lib/http.js';
import { ask } from './edu.js';

const CHUNK = 9 * 256 * 1024;
export default async function handler(req, res) {
  const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '').slice(0, 60), me = token(req);
  res.setHeader('Cache-Control', 'no-store');
  const say = (status, text) => { res.setHeader('Content-Type', 'text/plain; charset=utf-8'); return res.status(status).send(text); };
  const go = (to) => { res.statusCode = 302; res.setHeader('Location', to); return res.end(); };
  if (req.method !== 'GET' || !id) return say(400, '주소를 확인해 주세요.');
  // 다른 사이트의 화면 속에서 몰래 부르지 못하게 함
  if (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-dest'] !== 'document') return say(403, '홈페이지에서 내려받아 주세요.');
  const part = (offset) => ask({ do: 'file', id, token: me, offset });
  let first;
  try { first = await part(0); } catch (e) { console.error('[file] failed', e?.name); return say(502, '파일을 읽지 못했습니다. 잠시 뒤 다시 해 주세요.'); }
  if (first.status === 401) return go('/#login');
  if (first.result !== 'success') return say(first.status || 502, first.message || '파일을 읽지 못했습니다.');
  if (first.link) return go(first.link);
  const { size, name } = first;
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Length', String(size));
  res.setHeader('Content-Disposition', `attachment; filename="file"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`);
  res.statusCode = 200;
  res.write(Buffer.from(first.data, 'base64'));
  // 세 조각씩 미리 받아 두고 순서대로 보냄
  const wait = []; let next = CHUNK;
  const more = () => { if (next < size) { const p = part(next); p.catch(() => {}); wait.push(p); next += CHUNK; } };
  more(); more(); more();
  try {
    while (wait.length) {
      const p = await wait.shift(); more();
      if (p.result !== 'success') throw new Error('part failed');
      res.write(Buffer.from(p.data, 'base64'));
    }
    res.end();
  } catch (e) { console.error('[file] cut', e?.message); res.destroy(); }
}
