import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { DayCount, Person, sayDay } from '../calendarData';

interface Props { day: string; count: DayCount; canSee: (menu: string) => boolean; onClose: () => void }

/** 달력에서 접수, 상담 숫자를 눌렀을 때 그날의 명단. 이름은 해당 메뉴를 쓸 수 있는 사람에게만 보임 */
const DayPeople: React.FC<Props> = ({ day, count, canSee, onClose }) => {
  const go = useNavigate();
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); });
  const list = (title: string, people: Person[], menu: string, path: string, where: string, dot: string) => people.length > 0 && (
    <section>
      <h3 className="flex items-center gap-2 font-bold text-slate-900 pb-2 border-b border-slate-200"><i className={`w-2.5 h-2.5 rounded-sm ${dot}`} />{title} {people.length}명</h3>
      {canSee(menu) ? <>
        <ul>{people.map((p, i) => <li key={i} className="flex items-center gap-3 py-2.5 border-b border-slate-100"><span className="font-bold text-slate-800">{p.name}</span><span className="text-sm text-slate-500 min-w-0 truncate">{p.info}</span><span className="ml-auto shrink-0 text-xs font-bold text-slate-700 bg-slate-100 rounded-md px-2 py-1">{p.state}</span></li>)}</ul>
        <button type="button" onClick={() => go(`${path}?date=${day}`)} className="mt-2 py-2 text-sm font-bold text-blue-700 underline underline-offset-4">{where}에서 이 {people.length}명 보기</button>
      </> : <p className="py-3 text-sm text-slate-500">명단은 {where} 권한이 있는 사람만 볼 수 있습니다.</p>}
    </section>
  );
  return (
    <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/60" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`${sayDay(day)} 접수와 상담`} className="bg-white w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-5">
        <div className="flex items-center justify-between"><h2 className="text-xl font-bold text-slate-900">{sayDay(day)}</h2><button type="button" autoFocus onClick={onClose} aria-label="닫기" className="p-2 -mr-2 rounded-xl text-slate-500 hover:bg-slate-100"><X size={20} /></button></div>
        {list('접수', count.apply, 'students', '/students', '수강생관리', 'bg-emerald-600')}
        {list('상담', count.lead, 'leads', '/leads', 'CRM관리', 'bg-amber-500')}
      </div>
    </div>
  );
};
export default DayPeople;
