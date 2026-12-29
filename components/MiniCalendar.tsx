import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CalEvent, colorOf, onDay, sayDay, ymd } from '../calendarData';

interface Props { events: CalEvent[]; date: string; from: string; to: string; onPick: (day: string) => void }

/** 옆의 작은 달력. 점은 그날 일정의 분류 색, 옅은 띠는 큰 달력이 보여 주는 기간 */
const MiniCalendar: React.FC<Props> = ({ events, date, from, to, onPick }) => {
  const [month, setMonth] = useState(date.slice(0, 7));
  useEffect(() => { setMonth(date.slice(0, 7)); }, [date]);
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1), today = ymd(new Date());
  const days = Array.from({ length: 42 }, (_, i) => ymd(new Date(y, m - 1, 1 - first.getDay() + i)));
  const go = (n: number) => setMonth(ymd(new Date(y, m - 1 + n, 1)).slice(0, 7));

  return (
    <section aria-label="작은 달력" className="bg-white border border-slate-200 rounded-2xl p-4">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-bold text-slate-800" aria-live="polite">{y}년 {m}월</h2>
        <div className="flex -mr-1">
          <button type="button" onClick={() => go(-1)} aria-label="지난달" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"><ChevronLeft size={18} /></button>
          <button type="button" onClick={() => go(1)} aria-label="다음 달" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"><ChevronRight size={18} /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-xs font-bold text-slate-500 pb-1" aria-hidden="true">
        {[...'일월화수목금토'].map((d, i) => <span key={d} className={i === 0 ? 'text-rose-600' : i === 6 ? 'text-blue-600' : ''}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, i) => {
          const list = events.filter((e) => onDay(e, d)), out = d.slice(0, 7) !== month, shown = d >= from && d < to;
          const dots = [...new Set(list.map((e) => colorOf(e.kind)))].slice(0, 3);
          return (
            <button key={d} type="button" onClick={() => onPick(d)} aria-current={d === today ? 'date' : undefined} aria-label={`${sayDay(d)}${list.length ? `, 일정 ${list.length}건` : ''}`}
              className={`h-10 flex flex-col items-center justify-start pt-1 text-sm hover:bg-blue-100 ${shown ? 'bg-blue-50' : ''} ${out ? 'text-slate-400' : i % 7 === 0 ? 'text-rose-600' : i % 7 === 6 ? 'text-blue-700' : 'text-slate-800'}`}>
              <span className={`w-6 h-6 leading-6 rounded-full ${d === today ? 'bg-blue-600 text-white font-bold' : ''}`}>{Number(d.slice(8))}</span>
              <span className="flex gap-0.5 mt-0.5 h-1.5">{dots.map((c) => <i key={c} className="w-1.5 h-1.5 rounded-full" style={{ background: c, opacity: out ? 0.5 : 1 }} />)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
export default MiniCalendar;
