/**
 * 홈페이지 수강 신청 접수 → ERP 구글시트 Students 에 '미등록'으로 저장.
 * 텔레그램 알림은 ERP 의 /api/notify-new-students 가 보냄 (이미 알린 사람은 건너뜀).
 * 환경변수: SHEET_KEY(구글시트 비밀 열쇠), 선택: GAS_URL, ERP_URL
 */
import { GAS_URL, readSite } from '../lib/site.js';
const ERP_URL = process.env.ERP_URL || 'https://super-worship-j-erp-ver3-0.vercel.app';
const FEES = ['150,000원', '100,000원', '120,000원', '200,000원'];
const COURSES = ['찬양사역', '방송', '영상', '찬양춤', '수퍼북아카데미'];

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
/** 시트에서 수식으로 실행되지 않게 막음 */
const cell = (v) => (/^[=+\-@]/.test(v) ? `'${v}` : v);
const kst = () => new Date(Date.now() + 9 * 3600e3);

export function ageOf(birth, now = kst()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birth);
  if (!m) return -1;
  const [y, mo, d] = m.slice(1).map(Number), b = new Date(Date.UTC(y, mo - 1, d));
  if (b.getUTCMonth() !== mo - 1 || b.getUTCDate() !== d || b > now) return -1;
  const before = now.getUTCMonth() + 1 < mo || (now.getUTCMonth() + 1 === mo && now.getUTCDate() < d);
  return now.getUTCFullYear() - y - (before ? 1 : 0);
}

/** 화면의 검사와 같은 기준으로 서버에서 다시 확인 */
export function toRow(b) {
  const s = { name: text(b.name, 40), birth: text(b.birth, 10), phone: text(b.phone, 13), email: text(b.email, 100), zip: text(b.zip, 5), addr: text(b.addr, 200), body: text(b.body, 40), church: text(b.church, 60), place: text(b.place, 100) };
  const age = ageOf(s.birth);
  if (!/^[0-9a-f]{8}$/.test(String(b.rid))) return { error: '화면을 새로고침한 뒤 다시 신청해 주세요.' };
  if (!COURSES.includes(b.course)) return { error: '수강 과목을 골라 주세요.' };
  if (!['개인', '단체'].includes(b.kind) || !FEES.includes(b.fee)) return { error: '신청 구분과 수강료를 골라 주세요.' };
  if (!/^[가-힣a-zA-Z\s]{2,40}$/.test(s.name)) return { error: '성명을 확인해 주세요.' };
  if (!['남성', '여성'].includes(b.gender)) return { error: '성별을 골라 주세요.' };
  if (age < 0 || age > 110) return { error: '생년월일을 확인해 주세요.' };
  if (age < 14) return { error: '만 14세 미만은 보호자가 연락해 신청해 주세요.' };
  if (!/^(010-\d{4}|01[16789]-\d{3,4})-\d{4}$/.test(s.phone)) return { error: '전화번호를 확인해 주세요.' };
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s.email)) return { error: '이메일을 확인해 주세요.' };
  if (s.zip && !/^\d{5}$/.test(s.zip)) return { error: '우편번호를 확인해 주세요.' };
  if (s.addr.length < 5 || !s.body || !s.church || !s.place) return { error: '주소와 교회 정보를 확인해 주세요.' };
  if (!Array.isArray(b.agreed) || b.agreed.length !== 3 || !b.agreed.every((x) => x === true)) return { error: '필수 항목에 동의해 주세요.' };
  const day = kst().toISOString().slice(0, 10);
  return { row: {
    '수강생번호': `WEB-${day.slice(2).replace(/-/g, '')}-${b.rid}`,
    '성명': s.name, '성별': b.gender[0], '생년월일': s.birth, '나이': age, '전화번호': s.phone, '이메일': cell(s.email),
    '우편번호': s.zip, '자택주소': cell(s.addr), '교단': cell(s.body), '교회': cell(s.church), '교회주소': cell(s.place),
    '수강과목': b.course, '수강명칭': '노베이스 클래스', '구분': b.kind, '수강료': Number(b.fee.replace(/\D/g, '')),
    '상태': '미등록', '등록상태': '미등록', '등록일': day, '비고': '홈페이지 수강신청',
    '개인정보동의': '동의함', '개인 정보 수집 및 이용 동의': '동의함',
  } };
}

const hits = new Map();
const tooMany = (ip) => {
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60e3);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 8;
};

export default async function handler(req, res) {
  const end = (status, body) => { res.setHeader('Cache-Control', 'no-store'); res.status(status).json(body); };
  if (req.method !== 'POST') return end(405, { success: false });
  const origin = req.headers.origin;
  if (origin) { let host = ''; try { host = new URL(origin).host; } catch { /* 잘못된 주소 */ } if (host !== req.headers.host) return end(403, { success: false }); }
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  if (!b || typeof b !== 'object') return end(400, { success: false });
  if (b.website) return end(200, { success: true }); // 자동 입력 프로그램
  const { row, error } = toRow(b);
  if (error) return end(400, { success: false, message: error });
  if (tooMany(String(req.headers['x-forwarded-for'] || '').split(',')[0].trim())) return end(429, { success: false, message: '신청이 너무 자주 들어왔습니다. 10분 뒤 다시 눌러 주세요.' });
  const { site } = await readSite();
  if (site.open !== '1' || site.apply !== '1') return end(403, { success: false, message: '지금은 수강 신청을 받지 않습니다.' });
  try {
    // 같은 신청을 다시 보내도 수강생번호가 같아 한 줄로 저장됨
    const r = await fetch(GAS_URL, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'update', sheetName: 'Students', sheet: 'Students', data: row, ...(process.env.SHEET_KEY ? { key: process.env.SHEET_KEY } : {}) }), signal: AbortSignal.timeout(45000) });
    const out = await r.json();
    if (out?.result !== 'success' && out?.success !== true) throw new Error('sheet rejected');
  } catch (e) {
    console.error('[apply] save failed', e?.message);
    return end(502, { success: false });
  }
  // 바로 알림. 실패해도 5분마다 도는 자동 확인이 다시 보냄
  try { await fetch(`${ERP_URL}/api/notify-new-students`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(5000) }); } catch { /* 자동 확인이 처리 */ }
  return end(200, { success: true });
}
