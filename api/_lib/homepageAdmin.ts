/**
 * /api/homepage {op:'admin', do} : 홈페이지 관리 페이지(super-j-worship.vercel.app/admin)가 쓰는 창구.
 * ERP 직원 계정으로 로그인하고, 요청마다 계정이 살아 있는지와 '홈페이지 관리' 권한을 다시 확인합니다.
 *
 * 권한: SuperAdmin 은 언제나. 그 밖에는 Menu_Permissions 의 homepage_admin 줄에 있는 아이디.
 *       그 줄이 아직 없으면 Admin 까지 허용(ERP 메뉴 권한과 같은 규칙). 권한은 SuperAdmin 만 바꿀 수 있음.
 */
import { randomBytes } from 'node:crypto';
import type { ApiResult } from './core.js';
import { EDU_ADMIN, EDU_URL, eduAdmin, eduAdminLoad } from './edu.js';
import { members, save } from './homepage.js';
import { ACTIVE, callSheet, deny, handleSession, idOf, mac, nameOf, pinMark, roleOf, same, statusOf, str } from './secure.js';

type Row = Record<string, any>;
const MENU = 'homepage_admin';
const TOKEN_MS = 8 * 3600e3;
const SETTINGS = 'Homepage_Settings';
const ok = (body: Row = {}): ApiResult => ({ status: 200, body: { result: 'success', ...body } });
const plain = (v: unknown) => str(v).replace(/^'/, '');
const safe = (v: string) => (/^[=+\-@]/.test(v) ? `'${v}` : v);
/** 줄바꿈은 살리고 그 밖의 제어 문자는 뺌 */
const words = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029]/g, ' ').trim().slice(0, max);

const FLAGS = ['open', 'apply', 'search', 'phoneOpen', 'repOpen', 'fBanner', 'fSubjects', 'fCue', 'fStrip', 'fApply', 'fStock', 'fChat'];
/** 글자 수 한도. 홈페이지(homepage/lib/site.js)의 이름과 같아야 함 */
const TEXTS: Record<string, number> = {
  org: 120, rep: 120, officer: 120, phone: 20, email: 100, keep: 120, pay: 120, refund: 120, start: 30,
  tBanner: 80, tHeroTitle: 40, tHeroText: 200, tEduText: 200, tCueTitle: 40, tApplyTitle: 40, tApplyText: 200, tEndTitle: 40,
  tPraise: 120, tTech: 120, tVideo: 120, tDance: 120, tSuperbook: 120, tGallery: 200, tMaterials: 200,
  cLead: 40, cChurch: 40, cMic: 40, cDesk: 40, cDance: 40, cStage: 40, cHands: 40, cBible: 40, cAmber: 40,
};
const PHOTOS = ['pLead', 'pChurch', 'pMic', 'pDesk', 'pDance', 'pStage', 'pHands', 'pBible', 'pAmber', 'pMix'];

const issue = (u: Row) => { const t = Buffer.from(JSON.stringify({ u: idOf(u), p: pinMark(u), e: Date.now() + TOKEN_MS })).toString('base64url'); return `${t}.${mac(`hpadmin.${t}`)}`; };
const open = (token: unknown): Row | null => {
  const [t, sig] = str(token).split('.');
  if (!t || !sig || !same(sig, mac(`hpadmin.${t}`))) return null;
  try { const d = JSON.parse(Buffer.from(t, 'base64url').toString()); return d.e > Date.now() ? d : null; } catch { return null; }
};

const permRow = (perms: Row[]) => perms.find((p) => str(p['메뉴ID'] || p.menuId) === MENU);
const permIds = (perms: Row[], users: Row[]): string[] => {
  const row = permRow(perms);
  return row ? str(row['접근가능아이디'] || row.allowedUserIds).split(',').map((x) => x.trim()).filter(Boolean) : users.filter((u) => roleOf(u) === 'Admin' && ACTIVE.includes(statusOf(u))).map(idOf);
};
const isSuper = (u: Row) => roleOf(u) === 'SuperAdmin';
const allowed = (u: Row, perms: Row[], users: Row[]) => isSuper(u) || permIds(perms, users).includes(idOf(u));

const read = async (gasUrl: string, sheets: string[]) => {
  const d = await callSheet(gasUrl, { sheets });
  for (const n of sheets) if (!Array.isArray(d?.[n])) throw new Error(`read failed: ${n}`);
  return d as Record<string, Row[]>;
};
const write = async (gasUrl: string, sheet: string, action: string, data: Row) => {
  const out = await callSheet(gasUrl, { action, sheetName: sheet, sheet, data, payload: data });
  if (out?.result === 'not_found') return false;
  if (!['success', 'deleted'].includes(out?.result)) throw new Error(`write failed: ${sheet}`);
  return true;
};

const settingsOf = (rows: Row[]) => Object.fromEntries(rows.filter((r) => str(r['키'])).map((r) => [str(r['키']), plain(r['값'])]));
/** 바꾼 값만 합쳐서 저장. 이 화면이 모르는 값도 그대로 둠 */
async function saveSettings(gasUrl: string, rows: Row[], change: Row): Promise<Row> {
  const next: Row = { ...settingsOf(rows), ...change };
  // 날짜나 숫자로 바뀌지 않게 글자로 저장
  const out = Object.keys(next).map((k) => ({ '키': k, '값': FLAGS.includes(k) || next[k] === '' ? next[k] : `'${next[k]}` }));
  await write(gasUrl, SETTINGS, 'overwrite', { headers: ['키', '값'], rows: out });
  return next;
}
const checkInfo = (v: Row): string => {
  if ('phone' in v && !/^[\d+() -]{8,20}$/.test(v.phone)) return '전화번호를 확인해 주세요. 예: 010-1234-5678';
  if (v.email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(v.email)) return '이메일을 확인해 주세요.';
  if (v.phoneOpen === '0' && !v.email) return '전화번호를 공개하지 않으려면 이메일을 적어 주세요.';
  return '';
};

const noticeKey = (n: Row) => ['ID', 'id', '아이디', '번호'].find((k) => str(n[k])) || '';
const isOn = (v: unknown) => ['true', '1'].includes(str(v).toLowerCase());
const day = (v: unknown) => { const s = str(v); return (/T.*Z$/.test(s) ? new Date(Date.parse(s) + 9 * 3600e3).toISOString() : s).slice(0, 10); };
const showNotice = (n: Row) => ({
  id: str(n[noticeKey(n)]), title: plain(n['제목'] || n.title), text: plain(n['내용'] || n.content), kind: str(n['카테고리'] || n.category) || '일반',
  date: day(n['작성일'] || n.date), by: plain(n['작성자'] || n.author), top: str(n['상태']) === '중요' || isOn(n['필독']), show: isOn(n['홈페이지']) && str(n['상태'] || n.status) !== '비공개',
});
const showApply = (s: Row) => ({
  id: str(s['수강생번호']), name: plain(s['성명']), phone: str(s['전화번호']), email: plain(s['이메일']), course: str(s['수강과목']), kind: str(s['구분']),
  fee: Number(s['수강료']) || 0, church: plain(s['교회']), date: day(s['등록일']), state: str(s['상태']) || '미등록', member: str(s['회원아이디']),
});
const showMember = (m: Row) => ({ no: str(m['회원번호']), id: str(m['아이디']), name: plain(m['이름']), phone: str(m['휴대폰']), email: plain(m['이메일']), date: day(m['가입일']), on: str(m['상태']) === '활성' });
const showStaff = (u: Row, ids: string[]) => ({ id: idOf(u), name: nameOf(u), dept: str(u['부서']), role: roleOf(u), fixed: isSuper(u), on: isSuper(u) || ids.includes(idOf(u)) });

export async function handleAdmin(b: Row, gasUrl: string, headers?: Record<string, unknown>): Promise<ApiResult> {
  try {
    if (b.do === 'login') {
      const r = await handleSession({ op: 'login', id: b.id, pin: b.pin }, { headers, gasUrl }, async () => {});
      if (r.status !== 200) return r;
      const id = idOf((r.body as Row).user);
      const d = await read(gasUrl, ['User_Master', 'Menu_Permissions']);
      const me = d.User_Master.find((u) => idOf(u) === id);
      if (!me || !allowed(me, d.Menu_Permissions, d.User_Master)) return deny(403, '홈페이지 관리 권한이 없는 계정입니다. 최고 관리자에게 권한을 받아 주세요.', 'perm');
      return ok({ token: issue(me) });
    }

    const s = open(b.token);
    if (!s) return deny(401, '다시 로그인해 주세요.', 'expired');
    const need: Record<string, string[]> = { load: [SETTINGS, 'Notices', 'Students'], settings: [SETTINGS], photo: [SETTINGS], notice: ['Notices'], noticeDelete: ['Notices'], member: [], perm: [], ...Object.fromEntries(EDU_ADMIN.map((k) => [k, []])) };
    if (!Object.hasOwn(need, str(b.do))) return deny(400, '알 수 없는 요청입니다.');
    // 화면을 열 때는 yoocomdr60 시트도 함께 읽음. 그쪽이 안 되어도 나머지는 쓸 수 있게 함
    const more = b.do === 'load' ? Promise.all([members(gasUrl).catch(() => null), EDU_URL() ? eduAdminLoad().catch((e) => { console.error('[HomepageAdmin] edu', e.message); return null; }) : null]) : null;
    const d = await read(gasUrl, ['User_Master', 'Menu_Permissions', ...need[b.do]]);
    const me = d.User_Master.find((u) => idOf(u) === s.u);
    if (!me || !ACTIVE.includes(statusOf(me)) || !same(pinMark(me), str(s.p))) return deny(401, '다시 로그인해 주세요.', 'expired');
    if (!allowed(me, d.Menu_Permissions, d.User_Master)) return deny(403, '홈페이지 관리 권한이 없는 계정입니다. 최고 관리자에게 권한을 받아 주세요.', 'perm');

    if (EDU_ADMIN.includes(b.do)) return await eduAdmin(b, { id: idOf(me) });
    switch (b.do) {
      case 'load': {
        const [people, edu] = await more!;
        const ids = permIds(d.Menu_Permissions, d.User_Master);
        return ok({
          token: issue(me), me: { id: idOf(me), name: nameOf(me), role: roleOf(me), top: isSuper(me) },
          settings: settingsOf(d[SETTINGS]),
          notices: d.Notices.filter((n) => noticeKey(n)).map(showNotice).sort((x, y) => y.date.localeCompare(x.date)),
          applies: d.Students.filter((x) => /^WEB-/.test(str(x['수강생번호']))).map(showApply).reverse().slice(0, 300),
          members: (people || []).map(showMember).reverse(), membersFailed: !people, edu, eduOn: !!EDU_URL(),
          staff: isSuper(me) ? d.User_Master.filter((u) => idOf(u) && ACTIVE.includes(statusOf(u))).map((u) => showStaff(u, ids)) : null,
        });
      }

      case 'settings': {
        const given: Row = b.values && typeof b.values === 'object' ? b.values : {}, change: Row = {};
        for (const [k, v] of Object.entries(given)) {
          if (FLAGS.includes(k)) change[k] = v === '1' || v === true ? '1' : '0';
          else if (Object.hasOwn(TEXTS, k)) change[k] = words(v, TEXTS[k]);
          else if (PHOTOS.includes(k) && v === '') change[k] = ''; // 처음 사진으로 되돌리기
          else return deny(400, '저장할 수 없는 항목이 있습니다. 화면을 새로고침해 주세요.');
        }
        if (!Object.keys(change).length) return deny(400, '바꾼 내용이 없습니다.');
        if (['phone', 'email', 'phoneOpen'].some((k) => k in change)) { const why = checkInfo({ ...settingsOf(d[SETTINGS]), ...change }); if (why) return deny(400, why); }
        return ok({ settings: await saveSettings(gasUrl, d[SETTINGS], change) });
      }

      case 'photo': {
        const key = str(b.key), data = str(b.data);
        if (!PHOTOS.includes(key)) return deny(400, '사진 자리를 확인해 주세요.');
        // JPEG 만 받음 (화면에서 JPEG 로 줄여 보냄)
        if (data.length > 4_000_000 || !/^[A-Za-z0-9+/]+=*$/.test(data) || !data.startsWith('/9j/')) return deny(400, '사진을 읽지 못했습니다. 다른 사진으로 해 주세요.');
        const out = await callSheet(gasUrl, { action: 'uploadImage', data: { base64Data: data, fileName: `homepage-${key}-${randomBytes(4).toString('hex')}.jpg` } });
        const id = (/[?&]id=([\w-]{10,100})/.exec(str(out?.url)) || [])[1];
        if (out?.result !== 'success' || !id) return deny(502, '사진을 올리지 못했습니다. 잠시 뒤 다시 해 주세요.');
        return ok({ settings: await saveSettings(gasUrl, d[SETTINGS], { [key]: id }) });
      }

      case 'notice': {
        const title = words(b.title, 100).replace(/\n/g, ' '), text = words(b.text, 5000), kind = ['일반', '학습', '행사', '모집', '안내'].includes(b.kind) ? b.kind : '일반';
        if (!title || !text) return deny(400, '제목과 내용을 적어 주세요.');
        const old = b.id ? d.Notices.find((n) => noticeKey(n) && str(n[noticeKey(n)]) === str(b.id)) : null;
        if (b.id && !old) return deny(404, '이미 지워진 공지입니다. 화면을 새로고침해 주세요.');
        const row: Row = { '제목': safe(title), '카테고리': kind, '상태': b.top ? '중요' : '공개', '필독': b.top ? 'TRUE' : 'FALSE', '홈페이지': b.show ? 'TRUE' : 'FALSE', '내용': safe(text) };
        // 직원에게만 보이던 글은 홈페이지에 올리지 않는 한 비공개를 지킴
        if (old && !b.show && !b.top && str(old['상태']) === '비공개') row['상태'] = '비공개';
        const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
        const saved = old
          ? await write(gasUrl, 'Notices', 'update', { [noticeKey(old)]: old[noticeKey(old)], ...row })
          : await write(gasUrl, 'Notices', 'create', { ID: `NOTICE-${Date.now()}`, '작성일': today, '작성자': safe(nameOf(me)), ...row });
        return saved ? ok() : deny(404, '이미 지워진 공지입니다. 화면을 새로고침해 주세요.');
      }
      case 'noticeDelete': {
        const old = d.Notices.find((n) => noticeKey(n) && str(n[noticeKey(n)]) === str(b.id));
        if (old) await write(gasUrl, 'Notices', 'delete', { [noticeKey(old)]: old[noticeKey(old)] });
        return ok();
      }

      case 'member': {
        const m = (await members(gasUrl)).find((x) => str(x['회원번호']) === str(b.no));
        if (!m) return deny(404, '이미 탈퇴한 회원입니다. 화면을 새로고침해 주세요.');
        if (b.act === 'delete') await save(gasUrl, 'delete', { '회원번호': m['회원번호'] });
        else if (b.act === 'stop' || b.act === 'allow') await save(gasUrl, 'update', { '회원번호': m['회원번호'], '상태': b.act === 'stop' ? '정지' : '활성' });
        else return deny(400, '요청 내용을 확인하세요.');
        return ok();
      }

      case 'perm': {
        if (!isSuper(me)) return deny(403, '권한은 최고 관리자만 바꿀 수 있습니다.', 'super');
        const who = d.User_Master.find((u) => idOf(u) === str(b.id));
        if (!who || !ACTIVE.includes(statusOf(who))) return deny(404, '쓰고 있는 계정이 아닙니다. 화면을 새로고침해 주세요.');
        if (isSuper(who)) return deny(400, '최고 관리자는 언제나 관리할 수 있습니다.');
        const ids = permIds(d.Menu_Permissions, d.User_Master).filter((x) => x !== idOf(who));
        if (b.on === true) ids.push(idOf(who));
        const data = { '메뉴ID': MENU, '메뉴명': '홈페이지 관리', '접근가능아이디': ids.join(', '), '비고': '홈페이지 관리 화면에서 바꿈' };
        if (!(await write(gasUrl, 'Menu_Permissions', permRow(d.Menu_Permissions) ? 'update' : 'create', data))) throw new Error('perm not found');
        return ok({ staff: d.User_Master.filter((u) => idOf(u) && ACTIVE.includes(statusOf(u))).map((u) => showStaff(u, ids)) });
      }
    }
    return deny(400, '알 수 없는 요청입니다.');
  } catch (e) {
    console.error('[HomepageAdmin] failed', str(b.do), (e as Error).message);
    return deny(502, '잠시 연결이 되지 않습니다. 조금 뒤 다시 해 주세요.');
  }
}
