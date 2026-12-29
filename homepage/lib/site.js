import CONTENT from './content.js';

/**
 * 홈페이지 설정값. ERP 의 [설정 → 홈페이지] 에서 저장한 값을 ERP 서버에서 읽음.
 * ERP 를 읽지 못하면 마지막으로 읽은 값, 그것도 없으면 아래 기본값을 씀.
 */
export const ERP_URL = process.env.ERP_URL || 'https://super-worship-j-erp-ver3-0.vercel.app';
export const DEFAULTS = {
  open: '1', apply: '1', search: '1', phoneOpen: '1', repOpen: '1',
  org: 'Super J Worship', rep: '', officer: '유원희', phone: '010-8905-6235', email: '',
  keep: '1년', pay: '신청 확인 후 개별 안내', refund: '신청 확인 때 개별 안내', start: '2026년 12월 28일',
  ...CONTENT,
};
const FLAGS = ['open', 'apply', 'search', 'phoneOpen', 'repOpen', ...Object.keys(CONTENT).filter((k) => /^f[A-Z]/.test(k))];
const isWords = (k) => /^[tc][A-Z]/.test(k), isPhoto = (k) => /^p[A-Z]/.test(k);

/** 화면에 넣어도 안전한 글자만 남김 (값은 HTML 과 스크립트 두 곳에 들어감) */
export const clean = (v, max = 120) => String(v ?? '').replace(/^'/, '').replace(/[<>"'`\\&{}$\u0000-\u001f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** 문구: 줄바꿈은 살리고, 따옴표는 화면을 깨지 않는 둥근 따옴표로 바꿈 */
export const prose = (v, max = 300) => String(v ?? '').replace(/^'/, '').replace(/\r\n?/g, '\n')
  .replace(/(^|[\s(])"/g, '$1“').replace(/"/g, '”').replace(/(^|[\s(])'/g, '$1‘').replace(/'/g, '’')
  .replace(/[<>`\\{}$\u0000-\u0009\u000b-\u001f\u2028\u2029]|%%/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const date = (v) => {
  const s = String(v ?? '');
  const d = /T.*Z$/.test(s) ? new Date(Date.parse(s) + 9 * 3600e3).toISOString() : s;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(d);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : clean(s, 30);
};

export function toSite(saved) {
  const site = { ...DEFAULTS };
  for (const [k, raw] of Object.entries(saved || {})) {
    if (!Object.hasOwn(DEFAULTS, k)) continue;
    if (FLAGS.includes(k)) site[k] = ['0', 'false', 'off'].includes(String(raw).toLowerCase()) ? '0' : '1';
    else if (isPhoto(k)) { const id = String(raw).replace(/^'/, ''); site[k] = /^[\w-]{10,100}$/.test(id) ? id : ''; }
    else if (isWords(k)) site[k] = (k[0] === 'c' ? prose(raw, 40).replace(/\n/g, ' ') : prose(raw)) || DEFAULTS[k];
    else {
      const v = k === 'start' ? date(String(raw ?? '').replace(/^'/, '')) : clean(raw);
      if (v || k === 'rep' || k === 'email') site[k] = v; // 꼭 필요한 칸은 비워 두면 기본값
    }
  }
  if (!/^[\d+() -]{8,20}$/.test(site.phone)) site.phone = DEFAULTS.phone;
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(site.email)) site.email = '';
  // 연락처가 하나도 없으면 개인정보 문의를 받을 수 없으므로 전화를 보여 줌
  site.contact = site.phoneOpen === '1' || !site.email ? site.phone : site.email;
  return site;
}

let last = null, news = null, at = 0;
export async function readSite(timeout = 9000, maxAge = 30e3) {
  if (last && Date.now() - at < maxAge) return { site: last, notices: news, fresh: true };
  try {
    const data = await (await fetch(`${ERP_URL}/api/homepage`, { signal: AbortSignal.timeout(timeout) })).json();
    if (data?.result !== 'success') throw new Error('no settings');
    last = toSite(data.site); news = Array.isArray(data.notices) ? data.notices : []; at = Date.now();
    return { site: last, notices: news, fresh: true };
  } catch (e) {
    console.error('[site] settings read failed', e?.message);
    return { site: last || toSite({}), notices: news, fresh: false };
  }
}
