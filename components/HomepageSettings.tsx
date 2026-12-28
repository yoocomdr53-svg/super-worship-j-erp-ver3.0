import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, Save } from 'lucide-react';
import { sheetService } from '../sheetService';
import { HOMEPAGE_URL } from '../constants';

/**
 * 홈페이지에 보이는 정보와 공개 여부. 구글시트 'Homepage_Settings' 에 키/값으로 저장하고,
 * 홈페이지(homepage/lib/site.js)가 같은 키를 읽습니다. 기본값도 그 파일과 같게 유지하세요.
 */
const DEFAULTS: Record<string, string> = {
  open: '1', apply: '1', search: '1', phoneOpen: '1', repOpen: '1',
  org: 'Super J Worship', rep: '', officer: '유원희', phone: '010-8905-6235', email: '',
  keep: '1년', pay: '신청 확인 후 개별 안내', refund: '신청 확인 때 개별 안내', start: '2026년 12월 28일',
};
const SHEET = 'Homepage_Settings';

const SWITCHES = [
  { key: 'open', label: '홈페이지 공개', on: '누구나 볼 수 있습니다.', off: "'준비하고 있습니다' 화면만 보입니다." },
  { key: 'apply', label: '수강 신청 받기', on: '신청서를 보낼 수 있습니다.', off: '신청서를 보낼 수 없고 안내 문구가 나옵니다.' },
  { key: 'phoneOpen', label: '전화번호 공개', on: '전화번호가 보입니다.', off: '전화번호 대신 이메일이 보입니다.' },
  { key: 'repOpen', label: '대표자 이름 공개', on: '개인정보처리방침에 보입니다.', off: '보이지 않습니다.' },
  { key: 'search', label: '검색에 나오기', on: '네이버, 구글 검색에 나올 수 있습니다.', off: '검색에 나오지 않게 요청합니다.' },
];
const FIELDS = [
  { key: 'org', label: '단체명', required: true },
  { key: 'rep', label: '대표자 이름', hint: '비워 두면 홈페이지에 보이지 않습니다.' },
  { key: 'officer', label: '개인정보 담당자 이름', required: true },
  { key: 'phone', label: '전화번호', required: true, type: 'tel' },
  { key: 'email', label: '이메일', type: 'email', hint: '전화번호를 공개하지 않을 때 대신 보입니다.' },
  { key: 'start', label: '개인정보처리방침 시행일', required: true, hint: '예: 2026년 12월 28일' },
  { key: 'keep', label: '신청 정보 보관 기간', required: true, hint: "'수강을 마친 뒤 ○○까지 보관'으로 나옵니다. 예: 1년" },
  { key: 'pay', label: '수강료 납부 방법', required: true, hint: '예: ○○은행 000-000-000000 홍길동' },
  { key: 'refund', label: '환불 기준', required: true, wide: true, hint: '120자까지 적을 수 있습니다. 예: 개강 전 전액 환불, 개강 후에는 남은 수업만큼 환불' },
];

/** 구글시트가 날짜로 바꿔 저장한 시행일(…T15:00:00.000Z)을 '2026년 12월 28일' 모양으로 되돌림 */
const korDate = (v: string) => {
  if (!/^\d{4}-\d\d-\d\dT.*Z$/.test(v)) return v;
  const [y, m, d] = new Date(Date.parse(v) + 9 * 3600e3).toISOString().slice(0, 10).split('-').map(Number);
  return `${y}년 ${m}월 ${d}일`;
};

/** 처음 넣어 둔 임시 문구 그대로이거나 비어 있어서 관리자가 채워야 하는 칸 */
const TODO = ['rep', 'pay', 'refund'];
const isTodo = (form: Record<string, string>, key: string) => TODO.includes(key) && (!form[key].trim() || form[key].trim() === DEFAULTS[key]);

/** 홈페이지에서 가입한 회원. 비밀번호는 서버가 보내지 않음 */
const Members: React.FC = () => {
  const [rows, setRows] = useState<any[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState('');
  const load = async () => {
    const list = await sheetService.fetchTable<any>('Homepage_Members', true);
    setFailed(!list);
    if (list) setRows(list.filter(m => m['회원번호']).reverse());
  };
  useEffect(() => { load(); }, []);
  const act = async (m: any, action: 'update' | 'delete') => {
    const stopped = String(m['상태']) === '정지';
    if (!window.confirm(action === 'delete' ? `${m['이름']}님의 회원 정보를 지울까요? 되살릴 수 없습니다.` : `${m['이름']}님의 이용을 ${stopped ? '다시 허용' : '정지'}할까요?`)) return;
    setBusy(m['회원번호']);
    const ok = await sheetService.sendAction('Homepage_Members', action, action === 'delete' ? { '회원번호': m['회원번호'] } : { '회원번호': m['회원번호'], '상태': stopped ? '활성' : '정지' });
    if (!ok) window.alert('저장하지 못했습니다. 잠시 뒤 다시 해 주세요.');
    await load();
    setBusy('');
  };
  const text = (v: unknown) => String(v ?? '').replace(/^'/, '');
  const view = (rows || []).filter(m => !word.trim() || ['이름', '아이디', '이메일', '휴대폰'].some(k => text(m[k]).toLowerCase().includes(word.trim().toLowerCase())));
  return (
    <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-lg font-bold text-slate-800">홈페이지 회원 {rows ? `${rows.length}명` : ''}</h2>
        {!!rows?.length && <input type="search" aria-label="회원 찾기" placeholder="이름, 아이디, 연락처" value={word} onChange={e => setWord(e.target.value)} className="px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500" />}
      </div>
      {failed ? <p className="text-sm text-slate-500">회원 목록을 불러오지 못했습니다. <button type="button" onClick={load} className="font-bold text-blue-600 underline">다시 불러오기</button></p>
        : !rows ? <p className="text-sm text-slate-500">회원 목록을 불러오는 중입니다.</p>
        : !rows.length ? <p className="text-sm text-slate-500">아직 가입한 회원이 없습니다.</p>
        : <div className="overflow-x-auto"><table className="w-full text-sm text-left whitespace-nowrap">
            <thead className="text-slate-500 border-b border-slate-200"><tr>{['이름', '아이디', '휴대폰', '이메일', '가입일', '상태', ''].map(h => <th key={h} className="py-2 pr-4 font-bold">{h}</th>)}</tr></thead>
            <tbody>{view.map(m => { const stopped = String(m['상태']) === '정지'; return (
              <tr key={m['회원번호']} className="border-b border-slate-100">
                <td className="py-3 pr-4 font-bold text-slate-800">{text(m['이름'])}</td><td className="pr-4">{text(m['아이디'])}</td><td className="pr-4">{text(m['휴대폰'])}</td><td className="pr-4">{text(m['이메일'])}</td><td className="pr-4">{text(m['가입일']).slice(0, 10)}</td>
                <td className={`pr-4 font-bold ${stopped ? 'text-rose-600' : 'text-emerald-600'}`}>{stopped ? '정지' : '이용 중'}</td>
                <td className="text-right"><button type="button" disabled={!!busy} onClick={() => act(m, 'update')} className="px-3 py-1.5 rounded-lg bg-slate-100 font-bold text-slate-600 disabled:opacity-50">{stopped ? '정지 풀기' : '이용 정지'}</button> <button type="button" disabled={!!busy} onClick={() => act(m, 'delete')} className="px-3 py-1.5 rounded-lg bg-rose-50 font-bold text-rose-600 disabled:opacity-50">삭제</button></td>
              </tr>); })}</tbody>
          </table></div>}
    </div>
  );
};

const HomepageSettings: React.FC = () => {
  const [form, setForm] = useState<Record<string, string>>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    const rows = await sheetService.fetchTable<any>(SHEET, true);
    setLoadFailed(!rows);
    if (rows) {
      const next = { ...DEFAULTS };
      rows.forEach(r => { const k = String(r['키'] ?? '').trim(); if (k in next) next[k] = korDate(String(r['값'] ?? '').replace(/^'/, '')); });
      setForm(next);
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const set = (key: string, value: string) => { setForm(f => ({ ...f, [key]: value })); setMessage(null); };

  const problem = (): string => {
    const empty = FIELDS.find(f => f.required && !form[f.key].trim());
    if (empty) return `${empty.label}을(를) 적어 주세요.`;
    if (!/^[\d+() -]{8,20}$/.test(form.phone.trim())) return '전화번호를 확인해 주세요. 예: 010-1234-5678';
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(form.email.trim())) return '이메일을 확인해 주세요.';
    if (form.phoneOpen !== '1' && !form.email.trim()) return '전화번호를 공개하지 않으려면 이메일을 적어 주세요. 문의받을 연락처가 하나는 있어야 합니다.';
    return '';
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = problem();
    if (text) { setMessage({ ok: false, text }); return; }
    setSaving(true);
    const rows = Object.keys(DEFAULTS).map(k => {
      const v = form[k].trim();
      return { '키': k, '값': /^[=+\-@]/.test(v) ? `'${v}` : v };
    });
    const ok = await sheetService.sendAction(SHEET, 'overwrite', { headers: ['키', '값'], rows });
    setSaving(false);
    setMessage(ok
      ? { ok: true, text: '저장했습니다. 홈페이지에는 1~2분 안에 반영됩니다.' }
      : { ok: false, text: '저장하지 못했습니다. 관리자 계정인지 확인하고 다시 눌러 주세요.' });
  };

  if (loading) return <div className="bg-white p-10 rounded-[2rem] border border-slate-100 flex items-center justify-center gap-3 text-slate-500 font-bold"><Loader2 className="animate-spin" size={20} /> 홈페이지 설정을 불러오는 중입니다</div>;
  if (loadFailed) return (
    <div className="bg-white p-10 rounded-[2rem] border border-slate-100 text-center space-y-4">
      <p className="font-bold text-slate-700">홈페이지 설정을 불러오지 못했습니다.</p>
      <button onClick={load} className="px-6 py-3 bg-blue-600 text-white rounded-xl font-bold">다시 불러오기</button>
    </div>
  );

  return (
    <div className="space-y-6">
    <form onSubmit={save} className="space-y-6">
      <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="text-lg font-bold text-slate-800">공개 설정</h2>
          <a href={HOMEPAGE_URL} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm font-bold text-blue-600 hover:underline">홈페이지 열기 <ExternalLink size={15} /></a>
        </div>
        <div className="divide-y divide-slate-100">
          {SWITCHES.map(s => {
            const on = form[s.key] === '1';
            return (
              <div key={s.key} className="flex items-center justify-between gap-4 py-4">
                <div>
                  <p id={`hp-${s.key}`} className="font-bold text-slate-800">{s.label}</p>
                  <p className="text-sm text-slate-500 mt-0.5">{on ? s.on : s.off}</p>
                </div>
                <button type="button" role="switch" aria-checked={on} aria-labelledby={`hp-${s.key}`} onClick={() => set(s.key, on ? '0' : '1')} className={`relative shrink-0 w-14 h-8 rounded-full transition-colors focus-visible:ring-4 focus-visible:ring-blue-200 outline-none ${on ? 'bg-blue-600' : 'bg-slate-300'}`}>
                  <span className={`absolute top-1 left-1 w-6 h-6 bg-white rounded-full shadow transition-transform ${on ? 'translate-x-6' : ''}`} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
        <h2 className="text-lg font-bold text-slate-800 mb-1">홈페이지에 보이는 정보</h2>
        <p className="text-sm text-slate-500 mb-5">수강 신청서와 개인정보처리방침에 그대로 나옵니다. 고친 뒤 아래 [저장]을 누르세요.</p>
        {FIELDS.some(f => isTodo(form, f.key)) && <p className="flex items-start gap-2 mb-5 px-4 py-3 bg-amber-50 rounded-xl text-sm font-bold text-amber-800"><AlertCircle size={18} className="shrink-0 mt-0.5" /> 채워야 할 칸: {FIELDS.filter(f => isTodo(form, f.key)).map(f => f.label).join(', ')}</p>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {FIELDS.map(f => (
            <div key={f.key} className={f.wide ? 'md:col-span-2' : ''}>
              <label htmlFor={`hp-in-${f.key}`} className="block text-sm font-bold text-slate-700 mb-1.5">{f.label}{f.required && <span className="text-rose-500"> *</span>}{isTodo(form, f.key) && <span className="ml-2 text-xs text-amber-700">아직 안 채움</span>}</label>
              <input id={`hp-in-${f.key}`} type={f.type || 'text'} maxLength={120} value={form[f.key]} onChange={e => set(f.key, e.target.value)} className={`w-full px-4 py-3 border ${isTodo(form, f.key) ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'} rounded-xl font-medium text-slate-800 outline-none focus:ring-2 focus:ring-blue-500`} />
              {f.hint && <p className="text-xs text-slate-500 mt-1.5">{f.hint}</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={saving} className="flex items-center gap-2 px-8 py-4 bg-blue-600 text-white rounded-xl font-bold shadow-lg hover:bg-blue-700 disabled:opacity-60">{saving ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />} {saving ? '저장하는 중' : '저장'}</button>
        <p role="status" className={`flex items-center gap-2 text-sm font-bold ${message?.ok ? 'text-emerald-600' : 'text-rose-600'}`}>{message && <>{message.ok ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}{message.text}</>}</p>
      </div>
    </form>
    <Members />
    </div>
  );
};

export default HomepageSettings;
