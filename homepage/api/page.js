/** 홈페이지 화면: template.html 에 관리자 설정값을 넣어 보여 줌 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readSite } from '../lib/site.js';

const html = readFileSync(join(process.cwd(), 'template.html'), 'utf8');

export function render(s, src = html) {
  const mail = s.contact.includes('@');
  const put = {
    ORG: s.org, REP: s.repOpen === '1' ? s.rep : '', OFFICER: s.officer, KEEP: s.keep, PAY: s.pay, REFUND: s.refund.replace(/\.$/, ''), START: s.start,
    APPLY: s.apply, HASREP: s.rep && s.repOpen === '1' ? '1' : '0', MAIL: mail ? '1' : '0',
    ROBOTS: s.search === '1' ? '' : '<meta name="robots" content="noindex">\n',
  };
  return src
    .replaceAll('tel:01053048532', mail ? `mailto:${s.contact}` : `tel:${s.contact.replace(/[^0-9+]/g, '')}`)
    .replaceAll('010-5304-8532', () => s.contact)
    .replace(/%%([A-Z]+)%%/g, (m, k) => (k in put ? put[k] : m));
}

const closed = (s) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Super J Worship</title><link rel="icon" href="/icon.svg"><style>body{margin:0;min-height:100vh;display:grid;align-content:center;padding:24px clamp(24px,8vw,120px);box-sizing:border-box;background:#0E1533;color:#fff;font:18px/1.7 "Apple SD Gothic Neo","Malgun Gothic",sans-serif;word-break:keep-all}h1{margin:0 0 12px;font-size:clamp(34px,7vw,64px);line-height:1.25;letter-spacing:-.04em}p{margin:0 0 6px}a{color:#FFD94A}</style></head><body><h1>홈페이지를<br>준비하고 있습니다</h1><p>궁금한 점은 연락해 주세요. <a href="${s.contact.includes('@') ? 'mailto:' + s.contact : 'tel:' + s.contact.replace(/[^0-9+]/g, '')}">${s.contact}</a></p></body></html>`;

export default async function handler(req, res) {
  const { site, fresh } = await readSite();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Vercel-CDN-Cache-Control', fresh ? 'max-age=60, stale-while-revalidate=600' : 'max-age=10');
  res.status(200).send(site.open === '1' ? render(site) : closed(site));
}
