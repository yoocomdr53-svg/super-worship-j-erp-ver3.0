import React, { useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import koLocale from '@fullcalendar/core/locales/ko';
import { ChevronLeft, ChevronRight, Loader2, Plus, RefreshCw, X } from 'lucide-react';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { CALENDAR_SHEET, CalEvent, KINDS, addDays, addMinutes, colorOf, fromRow, sayDay, sayWhen, stamp, toRow, ymd } from '../calendarData';
import MiniCalendar from '../components/MiniCalendar';
import EventForm from '../components/EventForm';

const VIEWS = [['dayGridMonth', '월'], ['timeGridWeek', '주'], ['timeGridDay', '일'], ['listMonth', '목록']] as const;
const DAYS = '일월화수목금토';
const STYLE = `
.erp-cal{--fc-border-color:#e2e8f0;--fc-today-bg-color:#eff6ff;--fc-now-indicator-color:#dc2626;--fc-event-border-color:transparent;font-size:14px}
.erp-cal .fc-col-header-cell-cushion{padding:8px 4px;color:#475569;font-weight:700}
.erp-cal .fc-daygrid-day-number{padding:6px 8px;color:#334155;font-weight:600}
.erp-cal .fc-day-sun .fc-col-header-cell-cushion,.erp-cal .fc-day-sun .fc-daygrid-day-number{color:#be123c}
.erp-cal .fc-day-sat .fc-col-header-cell-cushion,.erp-cal .fc-day-sat .fc-daygrid-day-number{color:#1d4ed8}
.erp-cal .fc-day-today .fc-daygrid-day-number{background:#2563eb;color:#fff;border-radius:999px;min-width:28px;text-align:center;padding:3px 7px;margin:3px}
.erp-cal .fc-dayGridMonth-view .fc-daygrid-day-frame{min-height:112px}.erp-cal .fc-timegrid .fc-daygrid-day-top{display:none}
.erp-cal .fc-event{cursor:pointer}.erp-cal .fc-daygrid-event{font-size:13px;border-radius:5px;padding:1px 3px}
.erp-cal .fc-daygrid-block-event .fc-event-title{font-weight:600;padding:0 4px}.erp-cal .fc-daygrid-event-dot{border-width:4.5px}
.erp-cal .fc-daygrid-dot-event .fc-event-title{font-weight:600;color:#0f172a}.erp-cal .fc-daygrid-dot-event .fc-event-time{color:#475569}
.erp-cal .fc-timegrid-slot{height:26px}.erp-cal .fc-timegrid-slot-label-cushion,.erp-cal .fc-timegrid-axis-cushion{font-size:12.5px;color:#64748b}
.erp-cal .fc-timegrid-event{border-radius:6px;padding:2px 3px;box-shadow:0 0 0 1px #fff}.erp-cal .fc-timegrid-event .fc-event-title{font-weight:700}
.erp-cal .fc-timegrid-event .fc-event-main{container-type:inline-size;padding:0}.ev-wide{display:none}.ev-narrow{font-size:10.5px;letter-spacing:-.05em}@container (min-width:76px){.ev-wide{display:block}.ev-narrow{display:none}}
.erp-cal .fc-timegrid-now-indicator-line{border-width:2px 0 0}
.erp-cal .fc-daygrid-more-link{font-weight:700;color:#1d4ed8;font-size:13px}
.erp-cal .fc-list-day-cushion{text-align:left;font-weight:700;background:#f1f5f9;padding:10px 16px}.erp-cal .fc-list-event td{padding:12px 16px}.erp-cal .fc-list-event-title{font-weight:600;color:#0f172a}
.erp-cal .fc-popover{z-index:60;border-radius:12px;overflow:hidden}.erp-cal .fc-highlight{background:#bfdbfe}
@media(max-width:640px){.erp-cal .fc-dayGridMonth-view .fc-daygrid-day-frame{min-height:74px}.erp-cal{font-size:12.5px}.erp-cal .fc-daygrid-event{font-size:11px}.erp-cal .fc-daygrid-dot-event .fc-event-time{display:none}.erp-cal .fc-timegrid-event{font-size:11px}}
`;

type Pending = CalEvent | null; // null 은 삭제
const Calendar: React.FC<{ user?: { name?: string; email?: string } | null }> = ({ user }) => {
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [form, setForm] = useState<{ value: CalEvent; isNew: boolean } | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean; undo?: () => void } | null>(null);
  const [view, setView] = useState<string>(() => (window.innerWidth < 768 ? 'listMonth' : 'dayGridMonth'));
  const [range, setRange] = useState({ title: '', from: '', to: '', date: ymd(new Date()) });
  const cal = useRef<FullCalendar>(null), now = useRef<CalEvent[]>([]);
  const pending = useRef<Record<string, Pending>>({}); // 저장 중인 일정을 자동 새로고침이 되돌려 놓지 않게 함
  const queue = useRef<Promise<void>>(Promise.resolve());
  now.current = events;
  const api = () => cal.current!.getApi();

  const fetchEvents = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const rows = sheetService.isConnected() ? await sheetService.fetchTable<any>(CALENDAR_SHEET, force) : [];
      if (Array.isArray(rows)) {
        const got = rows.map(fromRow).filter((e): e is CalEvent => !!e && !(e.id in pending.current));
        setEvents([...got, ...Object.values(pending.current).filter((e): e is CalEvent => !!e)]);
      } else if (!silent) setNotice({ text: '일정을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.', bad: true });
    } finally { if (!silent) setLoading(false); }
  };
  useEffect(() => { fetchEvents(true); }, []);
  useAutoRefresh(fetchEvents, [CALENDAR_SHEET]);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), notice.bad ? 9000 : 6000); return () => clearTimeout(t); }, [notice]);

  /** 화면을 먼저 바꾸고 뒤에서 저장. 저장하지 못하면 원래대로 돌려놓음 */
  const commit = (id: string, next: Pending, said: string, undoable = true) => {
    const old = now.current.find((e) => e.id === id) || null;
    const put = (e: Pending) => setEvents((list) => { const rest = list.filter((x) => x.id !== id); return e ? [...rest, e] : rest; });
    put(next);
    setNotice({ text: said, undo: undoable ? () => commit(id, old, '되돌렸습니다.', false) : undefined });
    if (!sheetService.isConnected()) return;
    pending.current[id] = next;
    setBusy((n) => n + 1);
    queue.current = queue.current.then(async () => {
      const done = next
        ? await sheetService.sendAction(CALENDAR_SHEET, old ? 'update' : 'add', toRow(next))
        : await sheetService.sendAction(CALENDAR_SHEET, 'delete', { '일정ID': id });
      setBusy((n) => n - 1);
      if (done) { setTimeout(() => { if (pending.current[id] === next) delete pending.current[id]; }, 8000); return; }
      if (pending.current[id] === next) { delete pending.current[id]; put(old); }
      setNotice({ text: '저장하지 못해 원래대로 돌려놓았습니다. 잠시 뒤 다시 해 주세요.', bad: true });
    }).catch((e) => console.error('Calendar save error:', e));
  };

  const write = (start: string, end: string, allDay: boolean) => setForm({ isNew: true, value: { id: `EVT-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase(), title: '', allDay, start, end, kind: '수업', place: '', memo: '', by: user?.name || user?.email || '' } });
  const writeNew = () => {
    const today = ymd(new Date()), day = range.from && (today < range.from || today >= range.to) ? range.date : today;
    const h = day === today ? Math.min(22, new Date().getHours() + 1) : 10, s = `${day}T${String(h).padStart(2, '0')}:00`;
    write(s, addMinutes(s, 60), false);
  };
  /** 끌어 옮기거나 길이를 바꿨을 때 */
  const moved = (info: any) => {
    const e = now.current.find((x) => x.id === info.event.id), ev = info.event;
    if (!e || !ev.start) return info.revert();
    const allDay = ev.allDay as boolean;
    const start = allDay ? ymd(ev.start) : stamp(ev.start);
    const end = allDay ? addDays(ymd(ev.end || new Date(ev.start.getTime() + 864e5)), -1) : ev.end ? stamp(ev.end) : addMinutes(start, 60);
    const next = { ...e, allDay, start, end: allDay && end < start ? start : end };
    commit(e.id, next, `'${e.title}' 일정을 옮겼습니다. ${sayWhen(next)}`);
  };

  const shown = useMemo(() => events.filter((e) => !hidden.includes(e.kind)), [events, hidden]);
  const items = useMemo(() => shown.map((e) => ({ id: e.id, title: e.title, start: e.start, end: e.allDay ? addDays(e.end, 1) : e.end, allDay: e.allDay, backgroundColor: colorOf(e.kind), borderColor: colorOf(e.kind), extendedProps: { place: e.place, kind: e.kind } })), [shown]);
  // 주간과 일간은 아침 8시부터 보이게 (높이가 정해진 다음에 맞춤)
  useEffect(() => { if (view.startsWith('timeGrid')) { const t = setTimeout(() => cal.current?.getApi().scrollToTime('08:00:00'), 60); return () => clearTimeout(t); } }, [view]);
  const toView = (v: string) => { setView(v); api().changeView(v); };
  const pick = (day: string) => { api().gotoDate(day); setRange((r) => ({ ...r, date: day })); };

  return (
    <div className="pb-24 lg:pb-6">
      <style>{STYLE}</style>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 mb-5">
        <h1 className="text-2xl font-bold text-slate-900">캘린더</h1>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => { api().today(); setRange((r) => ({ ...r, date: ymd(new Date()) })); }} className="px-4 py-2 bg-white border border-slate-300 rounded-xl font-bold text-sm text-slate-700 hover:bg-slate-50">오늘</button>
          <button type="button" onClick={() => api().prev()} aria-label="이전" className="p-2 rounded-lg text-slate-600 hover:bg-white"><ChevronLeft size={22} /></button>
          <button type="button" onClick={() => api().next()} aria-label="다음" className="p-2 rounded-lg text-slate-600 hover:bg-white"><ChevronRight size={22} /></button>
          <span className="font-bold text-lg text-slate-800 ml-1" aria-live="polite">{range.title}</span>
          {(busy > 0 || loading) && <Loader2 size={18} className="animate-spin text-blue-600 ml-2" aria-label={busy ? '저장하는 중' : '불러오는 중'} />}
        </div>
        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <div role="group" aria-label="보기" className="flex bg-white border border-slate-300 rounded-xl p-1">
            {VIEWS.map(([id, name]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => toView(id)} className={`px-3.5 py-1.5 rounded-lg text-sm font-bold ${view === id ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{name}</button>)}
          </div>
          <button type="button" onClick={() => fetchEvents(true)} aria-label="새로고침" className="p-2.5 bg-white border border-slate-300 rounded-xl text-slate-600 hover:bg-slate-50"><RefreshCw size={18} /></button>
          <button type="button" onClick={writeNew} className="flex items-center gap-1.5 px-4 py-2.5 bg-blue-600 text-white rounded-xl font-bold text-sm hover:bg-blue-700"><Plus size={18} />일정 등록</button>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[264px_minmax(0,1fr)]">
        <aside className="contents xl:grid xl:gap-4 xl:content-start">
          <div className={`order-1 ${view === 'dayGridMonth' ? 'hidden xl:block' : ''}`}><MiniCalendar events={shown} date={range.date} from={range.from} to={range.to} onPick={pick} /></div>
          <section aria-label="분류" className="order-3 bg-white border border-slate-200 rounded-2xl p-4">
            <h2 className="font-bold text-slate-800 mb-2">분류</h2>
            <div className="grid grid-cols-3 md:grid-cols-6 xl:grid-cols-2">
              {KINDS.map((k) => (
                <label key={k.id} className="flex items-center gap-2 py-1.5 text-sm font-bold text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={!hidden.includes(k.id)} onChange={() => setHidden((h) => (h.includes(k.id) ? h.filter((x) => x !== k.id) : [...h, k.id]))} className="w-4 h-4" style={{ accentColor: k.color }} />
                  <i className="w-2.5 h-2.5 rounded-full" style={{ background: k.color }} />{k.id}
                </label>
              ))}
            </div>
            <p className="text-xs leading-relaxed text-slate-500 mt-3 break-keep">빈 곳을 끌면 새 일정을, 일정을 끌면 날짜와 시간을 옮깁니다. 휴대폰에서는 길게 누른 뒤 끄세요.</p>
          </section>
        </aside>

        <div className="erp-cal order-2 bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 min-w-0">
          <FullCalendar
            ref={cal}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            locale={koLocale}
            initialView={view}
            headerToolbar={false}
            height={view === 'dayGridMonth' ? 'auto' : view === 'listMonth' ? 'auto' : 720}
            events={items}
            datesSet={(i) => setRange((r) => { const from = ymd(i.view.currentStart), to = ymd(i.view.currentEnd); return { title: i.view.title, from, to, date: r.date >= from && r.date < to ? r.date : from }; })}
            /* 일정 점과 종일 띠 */
            eventDisplay="auto"
            dayMaxEvents={4}
            fixedWeekCount={false}
            moreLinkContent={(a) => `${a.num}개 더`}
            /* 주간 타임라인, 겹친 일정, 현재 시각 선 */
            nowIndicator
            slotEventOverlap={false}
            scrollTime="08:00:00"
            slotDuration="00:30:00"
            snapDuration="00:10:00"
            slotLabelInterval="01:00:00"
            slotLabelFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
            allDayText="종일"
            dayHeaderContent={(a) => (a.view.type === 'dayGridMonth' ? DAYS[a.date.getDay()] : a.view.type === 'listMonth' ? sayDay(ymd(a.date)) : `${a.date.getDate()}일 (${DAYS[a.date.getDay()]})`)}
            dayCellContent={(a) => (a.view.type === 'dayGridMonth' ? String(a.date.getDate()) : '')}
            /* 끌어서 옮기기, 길이 바꾸기, 빈 곳 끌어 등록 */
            editable
            eventResizableFromStart
            defaultTimedEventDuration="01:00:00"
            forceEventDuration
            longPressDelay={350}
            eventDrop={moved}
            eventResize={moved}
            selectable
            selectMirror
            selectMinDistance={6}
            select={(i) => { api().unselect(); i.allDay ? write(ymd(i.start), addDays(ymd(i.end), -1), true) : write(stamp(i.start), stamp(i.end), false); }}
            dateClick={(i) => { if (view === 'dayGridMonth') write(`${ymd(i.date)}T10:00`, `${ymd(i.date)}T11:00`, false); else if (i.allDay) write(ymd(i.date), ymd(i.date), true); else write(stamp(i.date), addMinutes(stamp(i.date), 60), false); }}
            eventClick={(i) => { i.jsEvent.preventDefault(); const e = now.current.find((x) => x.id === i.event.id); if (e) setForm({ value: e, isNew: false }); }}
            /* 목록 */
            listDaySideFormat={false}
            noEventsContent={loading ? '일정을 불러오고 있습니다.' : '이 달에는 일정이 없습니다. [일정 등록]을 눌러 첫 일정을 넣어 보세요.'}
            eventContent={(a) => (a.view.type === 'listMonth'
              ? <span className="flex flex-wrap gap-x-3"><b className="font-bold">{a.event.title}</b><span className="text-slate-500">{[a.event.extendedProps.kind, a.event.extendedProps.place].filter(Boolean).join(', ')}</span></span>
              : a.view.type.startsWith('timeGrid') && !a.event.allDay
                ? <div className="h-full overflow-hidden leading-tight"><div className="fc-event-title">{a.event.title}</div><div className="text-xs whitespace-nowrap ev-narrow">{a.timeText.split(' - ')[0]}</div><div className="text-xs ev-wide">{a.timeText}{a.event.extendedProps.place ? `, ${a.event.extendedProps.place}` : ''}</div></div>
                : true)}
          />
        </div>
      </div>

      {form && (
        <EventForm key={form.value.id} value={form.value} isNew={form.isNew} others={events} onClose={() => setForm(null)}
          onSave={(e) => { setForm(null); commit(e.id, e, form.isNew ? `'${e.title}' 일정을 등록했습니다.` : `'${e.title}' 일정을 저장했습니다.`, !form.isNew); }}
          onDelete={() => { setForm(null); commit(form.value.id, null, `'${form.value.title}' 일정을 삭제했습니다.`); }} />
      )}
      {notice && (
        <div role="status" className={`fixed left-1/2 -translate-x-1/2 bottom-24 lg:bottom-8 z-[110] w-max max-w-[calc(100vw-32px)] flex items-center gap-4 pl-5 pr-2 py-2 rounded-xl shadow-xl text-white text-sm font-bold ${notice.bad ? 'bg-rose-700' : 'bg-slate-800'}`}>
          <span className="py-2 break-keep">{notice.text}</span>
          {notice.undo && <button type="button" onClick={notice.undo} className="px-3 py-2 rounded-lg text-amber-300 hover:bg-white/10 shrink-0">되돌리기</button>}
          <button type="button" onClick={() => setNotice(null)} aria-label="알림 닫기" className="p-2 rounded-lg hover:bg-white/10 shrink-0"><X size={16} /></button>
        </div>
      )}
    </div>
  );
};
export default Calendar;
