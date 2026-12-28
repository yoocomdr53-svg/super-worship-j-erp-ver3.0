/**
 * 홈페이지 설정값. ERP 의 [설정 → 홈페이지] 에서 저장한 구글시트 'Homepage_Settings' 를 읽음.
 * 시트를 읽지 못하면 마지막으로 읽은 값, 그것도 없으면 아래 기본값을 씀.
 */
export const GAS_URL = process.env.GAS_URL || 'https://script.google.com/macros/s/AKfycbym7e2ne4n1cBLlf5kM4SozWqa689pU1Vq6eQBfcGQV_xkwhlpQE4v_kfOFHjdF-pWm/exec';
export const DEFAULTS = {
  open: '1', apply: '1', search: '1', phoneOpen: '1', repOpen: '1',
  org: 'Super J Worship', rep: '', officer: '유원희', phone: '010-8905-6235', email: '',
  keep: '1년', pay: '신청 확인 후 개별 안내', refund: '신청 확인 때 개별 안내', start: '2026년 12월 28일',
};
const FLAGS = ['open', 'apply', 'search', 'phoneOpen', 'repOpen'];

/** 화면에 넣어도 안전한 글자만 남김 (값은 HTML 과 스크립트 두 곳에 들어감) */
export const clean = (v, max = 120) => String(v ?? '').replace(/^'/, '').replace(/[<>"'`\\&{}$\u0000-\u001f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const date = (v) => {
  const s = String(v ?? '');
  const d = /T.*Z$/.test(s) ? new Date(Date.parse(s) + 9 * 3600e3).toISOString() : s;
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(d);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : clean(s, 30);
};

export function toSite(rows) {
  const site = { ...DEFAULTS };
  for (const row of Array.isArray(rows) ? rows : []) {
    const k = String(row['키'] ?? '').trim();
    if (!(k in DEFAULTS)) continue;
    const raw = row['값'];
    if (FLAGS.includes(k)) site[k] = ['0', 'false', 'off'].includes(String(raw).toLowerCase()) ? '0' : '1';
    else {
      const v = k === 'start' ? date(raw) : clean(raw);
      if (v || k === 'rep' || k === 'email') site[k] = v; // 꼭 필요한 칸은 비워 두면 기본값
    }
  }
  if (!/^[\d+() -]{8,20}$/.test(site.phone)) site.phone = DEFAULTS.phone;
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(site.email)) site.email = '';
  // 연락처가 하나도 없으면 개인정보 문의를 받을 수 없으므로 전화를 보여 줌
  site.contact = site.phoneOpen === '1' || !site.email ? site.phone : site.email;
  return site;
}

let last = null, at = 0;
export async function readSite(timeout = 9000) {
  if (last && Date.now() - at < 30e3) return { site: last, fresh: true };
  try {
    const q = new URLSearchParams({ sheets: 'Homepage_Settings', cache_bust: String(Date.now()) });
    if (process.env.SHEET_KEY) q.set('key', process.env.SHEET_KEY);
    const data = await (await fetch(`${GAS_URL}?${q}`, { redirect: 'follow', signal: AbortSignal.timeout(timeout) })).json();
    if (!Array.isArray(data?.Homepage_Settings)) throw new Error('no settings');
    last = toSite(data.Homepage_Settings); at = Date.now();
    return { site: last, fresh: true };
  } catch (e) {
    console.error('[site] settings read failed', e?.message);
    return { site: last || toSite([]), fresh: false };
  }
}
