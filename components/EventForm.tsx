import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { CalEvent, KINDS, addDays, addMinutes, daysBetween, expand, overlaps, sayDay, sayWhen, weekday } from '../calendarData';

interface Props {
  value: CalEvent; isNew: boolean; others: CalEvent[]; // others 는 반복까지 펼친 일정
  day?: string; // 반복 일정에서 누른 날
  onSave: (e: CalEvent) => void; onDelete: () => void; onClose: () => void; onSkip: () => void; onSplit: () => void;
}
const box = 'w-full px-3.5 py-3 bg-white border border-slate-300 rounded-xl text-[15px] text-slate-900 outline-none focus:ring-2 focus:ring-blue-500';
const label = 'block text-sm font-bold text-slate-700 mb-1.5';

const EventForm: React.FC<Props> = ({ value, isNew, others, day, onSave, onDelete, onClose, onSkip, onSplit }) => {
  const [v, setV] = useState(value), [error, setError] = useState(''), [sure, setSure] = useState(false);
  const title = useRef<HTMLInputElement>(null);
  const changed = JSON.stringify(v) !== JSON.stringify(value);
  const close = () => { if (!changed || confirm('적던 내용을 저장하지 않고 닫을까요?')) onClose(); };
  useEffect(() => { title.current?.focus(); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });

  const sd = v.start.slice(0, 10), st = v.start.slice(11) || '10:00', ed = v.end.slice(0, 10), et = v.end.slice(11) || '11:00';
  const set = (p: Partial<CalEvent>) => { setV((o) => ({ ...o, ...p })); setError(''); };
  const long = !v.repeat && daysBetween(sd, ed) >= 7; // 한 주를 넘게 이어지면 매주 반복을 잘못 적은 경우가 많음
  /** 매주 반복 켜기. 끝 날짜까지 길게 적어 둔 일정은 그날을 반복이 끝나는 날로 바꿈 */
  const repeatOn = (on: boolean) => {
    if (!on) return set({ repeat: '', until: '', skip: [] });
    const until = daysBetween(sd, ed) >= 7 ? ed : addDays(sd, 7 * 11);
    const end = v.allDay ? sd : `${sd}T${et}`;
    set({ repeat: weekday(sd), until, skip: [], end: !v.allDay && end <= v.start ? addMinutes(v.start, 60) : end });
  };
  const turnDay = (d: string) => set({ repeat: [...'일월화수목금토'].filter((x) => (x === d) !== v.repeat.includes(x)).join(',') });
  /** 시작을 바꾸면 길이를 지킨 채 끝도 함께 옮김 */
  const start = (day: string, time: string) => {
    if (!day) return;
    if (v.repeat && day !== sd && v.repeat === weekday(sd)) set({ repeat: weekday(day) });
    if (v.allDay) return set({ start: day, end: v.repeat || ed < day ? day : ed });
    const next = `${day}T${time || '00:00'}`, len = Math.max(10, Math.round((Date.parse(v.end) - Date.parse(v.start)) / 60000) || 60);
    set({ start: next, end: addMinutes(next, len) });
  };
  const allDay = (on: boolean) => set(on ? { allDay: true, start: sd, end: ed } : { allDay: false, start: `${sd}T10:00`, end: `${ed}T11:00` });
  const bad = v.allDay ? v.end < v.start : v.end <= v.start;
  const turns = bad ? [] : expand(v);
  const same = others.filter((o) => o.id !== v.id && turns.some((t) => overlaps(t, o)));
  const room = same.filter((o) => v.place.trim() && o.place.replace(/\s/g, '') === v.place.replace(/\s/g, ''));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.title.trim()) { title.current?.focus(); return setError('일정 이름을 적어 주세요.'); }
    if (bad) return setError('끝나는 때가 시작보다 늦어야 합니다.');
    if (!v.repeat && v.until) return setError('반복할 요일을 하나 이상 골라 주세요.');
    if (v.repeat && v.until < sd) return setError('반복이 끝나는 날이 시작 날짜보다 늦어야 합니다.');
    if (v.repeat && !turns.length) return setError('고른 요일이 이 기간 안에 없습니다. 요일이나 끝나는 날을 확인해 주세요.');
    // 시작 날짜를 고른 요일의 첫날로 맞춤
    const move = v.repeat ? daysBetween(sd, expand({ ...v, skip: [] })[0].day!) : 0;
    const at = (x: string) => addDays(x, move) + x.slice(10);
    onSave({ ...v, start: at(v.start), end: at(v.end), title: v.title.trim(), place: v.place.trim(), memo: v.memo.trim() });
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/60" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <form onSubmit={save} role="dialog" aria-modal="true" aria-label={isNew ? '새 일정' : '일정 고치기'} className="bg-white w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl">
        <div className="flex items-center justify-between px-6 pt-5 pb-3">
          <h2 className="text-xl font-bold text-slate-900">{isNew ? '새 일정' : '일정 고치기'}</h2>
          <button type="button" onClick={close} aria-label="닫기" className="p-2 -mr-2 rounded-xl text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        <div className="px-6 pb-4 space-y-4">
          <div><label className={label} htmlFor="ev-title">일정 이름</label><input id="ev-title" ref={title} className={box} maxLength={100} value={v.title} onChange={(e) => set({ title: e.target.value })} /></div>
          <label className="flex items-center gap-3 font-bold text-slate-800 cursor-pointer w-fit"><input type="checkbox" checked={v.allDay} onChange={(e) => allDay(e.target.checked)} className="w-5 h-5 accent-blue-600" />종일 일정</label>
          {long && (
            <div className="bg-blue-50 text-blue-950 rounded-xl p-4 text-sm">
              <p className="break-keep">{sayDay(sd)}부터 {sayDay(ed)}까지 <b>하루도 빠짐없이 이어지는</b> 일정입니다. {weekday(sd)}요일마다 하는 일정이라면 아래를 눌러 주세요.</p>
              <button type="button" onClick={() => repeatOn(true)} className="mt-3 px-4 py-2.5 rounded-xl bg-blue-600 text-white font-bold">매주 {weekday(sd)}요일로 바꾸기</button>
            </div>
          )}
          {day && v.repeat && (
            <div className="bg-slate-100 rounded-xl p-4 text-sm text-slate-800">
              <p className="break-keep">반복 일정입니다. 여기서 고치면 <b>모든 날</b>에 적용됩니다.</p>
              <div className="flex flex-wrap gap-2 mt-3">
                <button type="button" onClick={onSplit} className="px-4 py-2 rounded-lg bg-white border border-slate-300 font-bold">{sayDay(day)}만 고치기</button>
                <button type="button" onClick={onSkip} className="px-4 py-2 rounded-lg bg-white border border-slate-300 font-bold text-rose-700">{sayDay(day)}만 빼기</button>
              </div>
            </div>
          )}
          {([['시작', sd, st, (d: string, t: string) => start(d, t)], ['끝', ed, et, (d: string, t: string) => d && set({ end: v.allDay ? d : `${d}T${t || '00:00'}` })]] as [string, string, string, (d: string, t: string) => void][]).map(([name, d, t, on]) => (
            <div key={name} className="flex gap-3">
              <div className={`flex-1 min-w-0 ${v.repeat && name === '끝' ? 'hidden' : ''}`}><label className={label} htmlFor={`ev-${name}-d`}>{v.repeat ? '첫' : name} 날짜</label><input id={`ev-${name}-d`} type="date" required className={box} value={d} onChange={(e) => on(e.target.value, t)} /></div>
              {!v.allDay && <div className={v.repeat && name === '끝' ? 'w-[42%] ml-auto' : 'w-[42%]'}><label className={label} htmlFor={`ev-${name}-t`}>{name} 시각</label><input id={`ev-${name}-t`} type="time" required className={box} value={t} onChange={(e) => on(d, e.target.value)} /></div>}
            </div>
          ))}
          <label className="flex items-center gap-3 font-bold text-slate-800 cursor-pointer w-fit"><input type="checkbox" checked={!!(v.repeat || v.until)} onChange={(e) => repeatOn(e.target.checked)} className="w-5 h-5 accent-blue-600" />매주 반복</label>
          {(v.repeat || v.until) && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
              <fieldset><legend className={label}>반복 요일</legend>
                <div className="flex gap-1.5">{[...'일월화수목금토'].map((d) => <button key={d} type="button" aria-label={`${d}요일`} aria-pressed={v.repeat.includes(d)} onClick={() => turnDay(d)} className={`flex-1 max-w-[52px] h-11 rounded-full border font-bold text-sm ${v.repeat.includes(d) ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-300 text-slate-700'}`}>{d}</button>)}</div>
              </fieldset>
              <div><label className={label} htmlFor="ev-until">언제까지</label><input id="ev-until" type="date" required className={box} min={sd} value={v.until} onChange={(e) => set({ until: e.target.value })} /></div>
              <p className="text-sm text-slate-700 break-keep">{v.repeat && turns.length ? `${sayDay(turns[0].start)}부터 ${sayDay(turns[turns.length - 1].start)}까지 모두 ${turns.length}번` : '요일을 하나 이상 골라 주세요.'}{v.skip.length ? `, 뺀 날 ${v.skip.length}일` : ''}</p>
              {v.skip.length > 0 && <button type="button" onClick={() => set({ skip: [] })} className="text-sm font-bold underline underline-offset-4 text-slate-700">뺀 날 모두 되살리기</button>}
            </div>
          )}
          <fieldset><legend className={label}>분류</legend>
            <div className="flex flex-wrap gap-2">{KINDS.map((k) => (
              <button key={k.id} type="button" aria-pressed={v.kind === k.id} onClick={() => set({ kind: k.id })} className={`px-4 py-2 rounded-full border text-sm font-bold ${v.kind === k.id ? 'text-white border-transparent' : 'text-slate-700 border-slate-300 bg-white'}`} style={v.kind === k.id ? { background: k.color } : undefined}>{k.id}</button>))}</div>
          </fieldset>
          <div><label className={label} htmlFor="ev-place">장소</label><input id="ev-place" className={box} maxLength={100} value={v.place} onChange={(e) => set({ place: e.target.value })} /></div>
          <div><label className={label} htmlFor="ev-memo">메모</label><textarea id="ev-memo" rows={3} className={`${box} resize-y`} maxLength={1000} value={v.memo} onChange={(e) => set({ memo: e.target.value })} /></div>
          {same.length > 0 && (
            <div className="flex gap-3 bg-amber-50 text-amber-950 rounded-xl p-4 text-sm" role="status">
              <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-700" />
              <div><p className="font-bold">{room.length ? `같은 시간에 '${v.place.trim()}'을(를) 쓰는 일정이 있습니다.` : `같은 시간에 다른 일정이 ${same.length}건 있습니다.`} 그대로 저장해도 됩니다.</p>
                {(room.length ? room : same).slice(0, 3).map((o) => <p key={o.id + o.start}>{o.title}, {sayWhen(o)}</p>)}</div>
            </div>
          )}
          {error && <p role="alert" className="text-rose-700 font-bold text-sm">{error}</p>}
          {!isNew && v.by && <p className="text-xs text-slate-500">등록한 사람: {v.by}</p>}
        </div>
        <div className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex items-center gap-3">
          {!isNew && (sure
            ? <button type="button" onClick={onDelete} className="px-4 py-3 rounded-xl bg-rose-700 text-white font-bold text-sm">{v.repeat ? '모든 날 삭제' : '정말 삭제'}</button>
            : <button type="button" onClick={() => setSure(true)} className="px-2 py-3 text-rose-700 font-bold text-sm underline underline-offset-4">삭제</button>)}
          <button type="button" onClick={close} className="ml-auto px-5 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold">취소</button>
          <button type="submit" className="px-7 py-3 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700">저장</button>
        </div>
      </form>
    </div>
  );
};
export default EventForm;
