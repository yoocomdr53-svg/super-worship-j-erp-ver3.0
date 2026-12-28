import React, { useEffect, useState } from 'react';
import { Loader2, Send } from 'lucide-react';
import { authFetch } from '../sheetService';

type Info = { ready?: boolean; wrong?: 'shape' | 'refused'; bot?: string; name?: string; current?: string; taken?: string; chats?: { id: string; name: string; group: boolean }[] };

/** 텔레그램 알림을 받을 대화방 고르기. 봇 토큰은 서버(Vercel)에만 있음 */
const TelegramSettings: React.FC = () => {
  const [info, setInfo] = useState<Info | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [number, setNumber] = useState('');
  const call = async (body: Record<string, unknown>) => {
    try { const r = await authFetch('/api/sheet', { action: 'telegram', ...body }); return { ok: r.ok, ...(await r.json()) }; }
    catch { return { ok: false, message: '연결하지 못했습니다.' }; }
  };
  const load = async (find?: string) => {
    setBusy(true); setMessage('');
    const out = await call(find ? { find } : {});
    if (out.ok) setInfo(out); else if (find) setMessage(out.message || '찾지 못했습니다.'); else { setInfo({}); setMessage(out.message || '불러오지 못했습니다.'); }
    setBusy(false);
  };
  useEffect(() => { load(); }, []);
  const pick = async (id: string) => {
    setBusy(true);
    const out = await call({ pick: id });
    if (out.ok) setInfo(i => ({ ...i, current: id }));
    setMessage(!out.ok ? out.message : out.sent ? '연결했습니다. 텔레그램에 확인 메시지를 보냈습니다.' : '저장했지만 메시지를 보내지 못했습니다. 봇을 차단했는지 확인해 주세요.');
    setBusy(false);
  };
  return (
    <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
      <h2 className="text-lg font-bold text-slate-800 mb-2 flex items-center gap-2"><Send size={20} className="text-blue-500" /> 텔레그램 알림</h2>
      {!info ? <p className="text-sm text-slate-500">연결 상태를 확인하는 중입니다.</p>
        : info.ready === false ? <p className="text-sm text-slate-600 leading-relaxed">아직 봇이 연결되지 않았습니다. Vercel에 TELEGRAM_BOT_TOKEN을 넣고 다시 배포해 주세요.</p>
        : info.wrong ? <p className="text-sm text-rose-600 font-bold">{info.wrong === 'shape' ? 'Vercel에 저장한 값이 봇 토큰 모양이 아닙니다. 토큰은 123456789:AAH… 처럼 숫자, 콜론(:), 긴 영문 순서입니다.' : '토큰 모양은 맞지만 텔레그램이 거절했습니다. 새로 발급하면서 예전 토큰이 되었거나 일부가 빠졌을 수 있습니다. @BotFather에서 다시 복사해 주세요.'}</p>
        : info.bot && <>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">텔레그램에서 <a href={`https://t.me/${info.bot}`} target="_blank" rel="noopener noreferrer" className="font-bold text-blue-600 underline">{info.name} (@{info.bot})</a>을 열고 아무 말이나 보낸 뒤, 아래에서 알림을 받을 대화방을 고르세요.</p>
          {info.chats?.length ? <div className="grid gap-2">{info.chats.map(c => (
            <button key={c.id} type="button" disabled={busy} aria-pressed={info.current === c.id} onClick={() => pick(c.id)} className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left font-bold ${info.current === c.id ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
              <span>{c.name} <span className="font-medium text-slate-500">{c.group ? '단체방' : '1:1 대화'}</span></span><span className="text-sm">{info.current === c.id ? '알림 받는 중' : '여기로 받기'}</span>
            </button>))}</div>
            : <p className="text-sm font-bold text-slate-700">{info.current ? '알림 받을 대화방이 정해져 있습니다. 바꾸려면 새 대화방에서 봇에게 말을 걸어 주세요.' : '아직 봇에게 말을 건 대화방이 없습니다.'}</p>}
          {info.taken && <p className="text-sm text-amber-700 leading-relaxed mt-3">이 봇의 메시지를 다른 프로그램{info.taken === 'polling' ? '이' : `(${info.taken})이`} 받고 있어서 대화방이 저절로 나오지 않습니다. 아래에 대화방 번호를 넣어 주세요. 알림을 보내는 데는 문제가 없습니다.</p>}
          <form onSubmit={e => { e.preventDefault(); if (number.trim()) load(number.trim()); }} className="mt-4 flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[200px] text-sm font-bold text-slate-600">대화방 번호로 찾기
              <input value={number} onChange={e => setNumber(e.target.value)} inputMode="text" autoComplete="off" placeholder="예: 123456789" className="mt-1 w-full px-4 py-3 border border-slate-200 rounded-xl font-medium" />
            </label>
            <button type="submit" disabled={busy || !number.trim()} className="px-5 py-3 bg-blue-600 text-white rounded-xl font-bold disabled:opacity-60">찾기</button>
          </form>
          <p className="text-sm text-slate-500 mt-2">번호는 텔레그램의 @userinfobot에게 말을 걸면 알려 줍니다(Id).</p>
        </>}
      <div className="flex flex-wrap items-center gap-4 mt-4">
        <button type="button" onClick={() => load()} disabled={busy} className="px-5 py-3 bg-slate-100 rounded-xl font-bold text-slate-600 flex items-center gap-2 disabled:opacity-60">{busy && <Loader2 size={16} className="animate-spin" />}다시 확인</button>
        <p role="status" className="text-sm font-bold text-slate-700">{message}</p>
      </div>
    </div>
  );
};

export default TelegramSettings;
