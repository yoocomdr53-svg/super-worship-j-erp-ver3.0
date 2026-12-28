/** ERP 공지사항에서 '홈페이지에도 보이기'를 켠 글 */
import { readSite } from '../lib/site.js';

export default async function handler(req, res) {
  const { site, notices, fresh } = await readSite();
  res.setHeader('Vercel-CDN-Cache-Control', fresh ? 'max-age=60, stale-while-revalidate=600' : 'max-age=5');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  if (!fresh && !notices) return res.status(502).json({ ok: false });
  res.status(200).json({ ok: true, items: site.open === '1' ? notices || [] : [] });
}
