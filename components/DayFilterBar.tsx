import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { sayDay } from '../calendarData';

/** 주소의 ?date=YYYY-MM-DD. 캘린더에서 그날 명단으로 넘어올 때 씀 */
export const useDayFilter = () => {
  const [params, setParams] = useSearchParams();
  const raw = params.get('date') || '';
  return { day: /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '', clear: () => setParams({}, { replace: true }) };
};

const DayFilterBar: React.FC<{ day: string; what: string; count: number; onClear: () => void }> = ({ day, what, count, onClear }) => {
  const go = useNavigate();
  if (!day) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-blue-50 border border-blue-200 rounded-2xl pl-5 pr-3 py-3 mb-4 no-print">
      <CalendarDays size={18} className="text-blue-700 shrink-0 hidden sm:block" />
      <p className="text-slate-800 text-sm sm:text-base"><b>{Number(day.slice(0, 4))}년 {sayDay(day)}</b> {what} <b>{count}명</b>만 보고 있습니다.</p>
      <div className="flex gap-2 ml-auto">
        <button type="button" onClick={() => go(`/calendar?date=${day}`)} className="px-4 py-2 rounded-xl text-sm font-bold text-slate-700 hover:bg-white">캘린더로 돌아가기</button>
        <button type="button" onClick={onClear} className="px-4 py-2 rounded-xl text-sm font-bold bg-white border border-blue-300 text-blue-800 hover:bg-blue-100">전체 보기</button>
      </div>
    </div>
  );
};
export default DayFilterBar;
