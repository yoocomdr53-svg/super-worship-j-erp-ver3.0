import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { CalEvent, KINDS, addMinutes, overlaps, sayWhen } from '../calendarData';

interface Props { value: CalEvent; isNew: boolean; others: CalEvent[]; onSave: (e: CalEvent) => void; onDelete: () => void; onClose: () => void }
const box = 'w-full px-3.5 py-3 bg-white border border-slate-300 rounded-xl text-[15px] text-slate-900 outline-none focus:ring-2 focus:ring-blue-500';
const label = 'block text-sm font-bold text-slate-700 mb-1.5';

const EventForm: React.FC<Props> = ({ value, isNew, others, onSave, onDelete, onClose }) => {
  const [v, setV] = useState(value), [error, setError] = useState(''), [sure, setSure] = useState(false);
  const title = useRef<HTMLInputElement>(null);
  const changed = JSON.stringify(v) !== JSON.stringify(value);
  const close = () => { if (!changed || confirm('적던 내용을 저장하지 않고 닫을까요?')) onClose(); };
  useEffect(() => { title.current?.focus(); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });

  const sd = v.start.slice(0, 10), st = v.start.slice(11) || '10:00', ed = v.end.slice(0, 10), et = v.end.slice(11) || '11:00';
  const set = (p: Partial<CalEvent>) => { setV((o) => ({ ...o, ...p })); setError(''); };
  /** 시작을 바꾸면 길이를 지킨 채 끝도 함께 옮김 */
  const start = (day: string, time: string) => {
    if (!day) return;
    if (v.allDay) return set({ start: day, end: ed < day ? day : ed });
    const next = `${day}T${time || '00:00'}`, len = Math.max(10, Math.round((Date.parse(v.end) - Date.parse(v.start)) / 60000) || 60);
    set({ start: next, end: addMinutes(next, len) });
  };
  const allDay = (on: boolean) => set(on ? { allDay: true, start: sd, end: ed } : { allDay: false, start: `${sd}T10:00`, end: `${ed}T11:00` });
  const bad = v.allDay ? v.end < v.start : v.end <= v.start;
  const same = bad ? [] : others.filter((o) => o.id !== v.id && overlaps(v, o));
  const room = same.filter((o) => v.place.trim() && o.place.replace(/\s/g, '') === v.place.replace(/\s/g, ''));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!v.title.trim()) { title.current?.focus(); return setError('일정 이름을 적어 주세요.'); }
    if (bad) return setError('끝나는 때가 시작보다 늦어야 합니다.');
    onSave({ ...v, title: v.title.trim(), place: v.place.trim(), memo: v.memo.trim() });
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
          {([['시작', sd, st, (d: string, t: string) => start(d, t)], ['끝', ed, et, (d: string, t: string) => d && set({ end: v.allDay ? d : `${d}T${t || '00:00'}` })]] as [string, string, string, (d: string, t: string) => void][]).map(([name, d, t, on]) => (
            <div key={name} className="flex gap-3">
              <div className="flex-1 min-w-0"><label className={label} htmlFor={`ev-${name}-d`}>{name} 날짜</label><input id={`ev-${name}-d`} type="date" required className={box} value={d} onChange={(e) => on(e.target.value, t)} /></div>
              {!v.allDay && <div className="w-[42%]"><label className={label} htmlFor={`ev-${name}-t`}>{name} 시각</label><input id={`ev-${name}-t`} type="time" required className={box} value={t} onChange={(e) => on(d, e.target.value)} /></div>}
            </div>
          ))}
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
                {(room.length ? room : same).slice(0, 3).map((o) => <p key={o.id}>{o.title}, {sayWhen(o)}</p>)}</div>
            </div>
          )}
          {error && <p role="alert" className="text-rose-700 font-bold text-sm">{error}</p>}
          {!isNew && v.by && <p className="text-xs text-slate-500">등록한 사람: {v.by}</p>}
        </div>
        <div className="sticky bottom-0 bg-white border-t border-slate-200 px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] flex items-center gap-3">
          {!isNew && (sure
            ? <button type="button" onClick={onDelete} className="px-4 py-3 rounded-xl bg-rose-700 text-white font-bold text-sm">정말 삭제</button>
            : <button type="button" onClick={() => setSure(true)} className="px-2 py-3 text-rose-700 font-bold text-sm underline underline-offset-4">삭제</button>)}
          <button type="button" onClick={close} className="ml-auto px-5 py-3 rounded-xl bg-slate-100 text-slate-700 font-bold">취소</button>
          <button type="submit" className="px-7 py-3 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700">저장</button>
        </div>
      </form>
    </div>
  );
};
export default EventForm;
