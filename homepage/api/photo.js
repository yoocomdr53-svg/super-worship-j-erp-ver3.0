/** 관리 화면에서 올린 사진 보여 주기. 지금 홈페이지에 쓰는 사진만 내보냄 */
import { readSite } from '../lib/site.js';
import { ask } from './edu.js';

const inUse = (site, id) => Object.entries(site).some(([k, v]) => /^p[A-Z]/.test(k) && v === id);

export default async function handler(req, res) {
  const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '');
  const none = (status) => { res.setHeader('Cache-Control', 'no-store'); res.status(status).send(''); };
  // 갤러리 사진 (yoocomdr60 드라이브에 비공개로 있고, 관리자가 공개를 켠 것만)
  const g = String(new URL(req.url, 'http://x').searchParams.get('g') || '');
  if (g) {
    if (!/^[\w-]{3,60}$/.test(g)) return none(404);
    try {
      const p = await ask({ do: 'image', id: g }, 28000);
      if (p.result !== 'success' || !/^image\/(jpeg|png|webp)$/.test(p.type)) return none(p.status === 404 ? 404 : 502);
      res.setHeader('Content-Type', p.type);
      // 공개를 끄면 한 시간 안에 사라지도록 짧게 보관
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.setHeader('Vercel-CDN-Cache-Control', 'max-age=3600');
      return res.status(200).send(Buffer.from(p.data, 'base64'));
    } catch (e) { console.error('[photo] gallery', e?.name); return none(502); }
  }
  if (!/^[\w-]{10,100}$/.test(id)) return none(404);
  try {
    let { site } = await readSite();
    if (!inUse(site, id)) ({ site } = await readSite(9000, 3e3)); // 방금 바꾼 사진일 수 있음
    if (!inUse(site, id)) return none(404);
    const r = await fetch(`https://drive.google.com/thumbnail?sz=w1800&id=${id}`, { signal: AbortSignal.timeout(15000) });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\/(jpeg|png|webp)/.test(type)) { console.error('[photo] drive', r.status, type); return none(502); }
    res.setHeader('Content-Type', type);
    // 사진을 바꾸면 주소(id)도 바뀌므로 오래 보관해도 됨
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Vercel-CDN-Cache-Control', 'max-age=2592000');
    return res.status(200).send(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    console.error('[photo] failed', e?.name);
    return none(502);
  }
}
