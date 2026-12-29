import React, { useEffect, useMemo, useRef, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import interactionPlugin from '@fullcalendar/interaction';
import koLocale from '@fullcalendar/core/locales/ko';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Loader2, Plus, RefreshCw, X } from 'lucide-react';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { CALENDAR_SHEET, CalEvent, DayCount, KINDS, addDays, addMinutes, colorOf, countByDay, daysBetween, expand, fromRow, sayDay, shiftRepeat, sayWhen, stamp, toRow, ymd } from '../calendarData';
import MiniCalendar from '../components/MiniCalendar';
import EventForm from '../components/EventForm';
import DayPeople from '../components/DayPeople';

const VIEWS = [['dayGridMonth', '월'], ['timeGridWeek', '주'], ['timeGridDay', '일'], ['listMonth', '목록']] as const;
const DAYS = '일월화수목금토';
const STYLE = `
.erp-cal{--fc-border-color:#e2e8f0;--fc-today-bg-color:#eff6ff;--fc-now-indicator-color:#dc2626;--fc-event-border-color:transparent;font-size:14px}
.erp-cal .fc-col-header-cell-cushion{padding:8px 4px;color:#475569;font-weight:700}
.erp-cal .fc-daygrid-day-number{padding:6px 8px;color:#334155;font-weight:600}
.erp-cal .fc-day-sun .fc-col-header-cell-cushion,.erp-cal .fc-day-sun .fc-daygrid-day-number{color:#be123c}
.erp-cal .fc-day-sat .fc-col-header-cell-cushion,.erp-cal .fc-day-sat .fc-daygrid-day-number{color:#1d4ed8}
.erp-cal .fc-dayGridMonth-view .fc-daygrid-day-number{width:100%;display:flex;flex-direction:row-reverse;align-items:flex-start;justify-content:space-between;gap:4px;padding:5px 5px 5px 4px;text-decoration:none}
.erp-cal .fc-dayGridMonth-view .fc-day-today .day-n{background:#2563eb;color:#fff;border-radius:999px;min-width:26px;text-align:center;padding:1px 6px}
.day-c{display:inline-flex;flex-wrap:wrap;gap:3px;border:0;background:none;padding:0;cursor:pointer;font-weight:700;font-size:12px;line-height:20px;border-radius:5px}
.day-c b{padding:0 6px;border-radius:5px;white-space:nowrap;font-weight:700}.day-c .ap{background:#d1fae5;color:#065f46}.day-c .le{background:#fef3c7;color:#854d0e}.day-c:hover b{filter:brightness(.94)}
.erp-cal .fc-timegrid .day-c,.erp-cal .fc-col-header-cell .day-c{justify-content:center;margin-top:3px}
.erp-cal .fc-dayGridMonth-view .fc-daygrid-day-frame{min-height:112px}.erp-cal .fc-timegrid .fc-daygrid-day-top{display:none}
.erp-cal .fc-event{cursor:pointer}.erp-cal .fc-daygrid-event{font-size:13px;border-radius:5px;padding:1px 3px}
.erp-cal .fc-daygrid-block-event .fc-event-title{font-weight:600;padding:0 4px}.erp-cal .fc-daygrid-event-dot{border-width:4.5px}
.erp-cal .fc-daygrid-dot-event{align-items:flex-start}.erp-cal .fc-daygrid-event-dot{margin-top:6px}.erp-cal .fc-daygrid-dot-event .fc-event-title{font-weight:600;color:#0f172a;white-space:normal;word-break:keep-all;overflow-wrap:anywhere;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}.erp-cal .fc-daygrid-dot-event .fc-event-time{color:#475569}
.erp-cal .fc-timegrid-slot{height:26px}.erp-cal .fc-timegrid-slot-label-cushion,.erp-cal .fc-timegrid-axis-cushion{font-size:12.5px;color:#64748b}
.erp-cal .fc-timegrid-event{border-radius:6px;padding:2px 3px;box-shadow:0 0 0 1px #fff}.erp-cal .fc-timegrid-event .fc-event-title{font-weight:700}
.erp-cal .fc-timegrid-event .fc-event-main{container-type:inline-size;padding:0}.ev-wide{display:none}.ev-narrow{font-size:10.5px;letter-spacing:-.05em}@container (min-width:76px){.ev-wide{display:block}.ev-narrow{display:none}}
.erp-cal .fc-timegrid-now-indicator-line{border-width:2px 0 0}
.erp-cal .fc-daygrid-more-link{font-weight:700;color:#1d4ed8;font-size:13px}
.erp-cal .fc-list-day-cushion{text-align:left;font-weight:700;background:#f1f5f9;padding:10px 16px}.erp-cal .fc-list-event td{padding:12px 16px}.erp-cal .fc-list-event-title{font-weight:600;color:#0f172a}
.erp-cal .fc-popover{z-index:60;border-radius:12px;overflow:hidden}.erp-cal .fc-highlight{background:#bfdbfe}
@media(max-width:640px){.erp-cal .fc-dayGridMonth-view .fc-daygrid-day-number{flex-direction:column;align-items:flex-end;gap:2px;padding:4px 3px}.erp-cal .day-c{font-size:10.5px;line-height:16px;justify-content:flex-end;gap:2px}.erp-cal .day-c b{padding:0 3px}.erp-cal .fc-dayGridMonth-view .fc-daygrid-day-frame{min-height:74px}.erp-cal{font-size:12.5px}.erp-cal .fc-daygrid-event{font-size:11px}.erp-cal .fc-daygrid-dot-event .fc-event-time{display:none}.erp-cal .fc-timegrid-event{font-size:11px}}
`;

type Pending = CalEvent | null; // null 은 삭제
const Calendar: React.FC<{ user?: { name?: string; email?: string } | null; canSee: (menu: string) => boolean }> = ({ user, canSee }) => {
  const [counts, setCounts] = useState<Record<string, DayCount>>({});
  const [showCount, setShowCount] = useState({ apply: true, lead: true });
  const [people, setPeople] = useState('');
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(0);
  const [hidden, setHidden] = useState<string[]>([]);
  const [form, setForm] = useState<{ value: CalEvent; isNew: boolean; day?: string; from?: CalEvent } | null>(null); // from: 반복에서 하루만 떼어 고치는 중
  const [ask, setAsk] = useState<{ e: CalEvent; one: CalEvent; all: CalEvent; undo: () => void } | null>(null); // 반복 일정을 끌었을 때
  const [notice, setNotice] = useState<{ text: string; bad?: boolean; undo?: () => void } | null>(null);
  const [view, setView] = useState<string>(() => (window.innerWidth < 768 ? 'listMonth' : 'dayGridMonth'));
  const [params] = useSearchParams();
  const [firstDay] = useState(() => (/^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date')! : ymd(new Date()))); // 명단에서 돌아오면 보던 달로
  const [range, setRange] = useState({ title: '', from: '', to: '', date: firstDay });
  const cal = useRef<FullCalendar>(null), now = useRef<CalEvent[]>([]);
  const askDay = useRef('');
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
  /** 접수와 상담 인원. 일정과 따로 읽어, 이쪽이 늦거나 안 되어도 달력은 쓸 수 있게 함 */
  const fetchCounts = async (force: boolean | string[] = false) => {
    if (!sheetService.isConnected()) return;
    try {
      const d = await sheetService.fetchMultiple(['Students', 'Leads'], force);
      if (Array.isArray(d?.Students) && Array.isArray(d?.Leads)) setCounts(countByDay(d.Students, d.Leads));
    } catch (e) { console.error('Calendar count error:', e); }
  };
  useEffect(() => { fetchCounts(true); }, []);
  useAutoRefresh(fetchCounts, ['Students', 'Leads']);
  const countOf = (day: string) => { const c = counts[day]; return { apply: showCount.apply && c ? c.apply.length : 0, lead: showCount.lead && c ? c.lead.length : 0 }; };
  const badge = (day: string) => {
    const { apply, lead } = countOf(day);
    if (!apply && !lead) return null;
    const said = [apply && `접수 ${apply}명`, lead && `상담 ${lead}명`].filter(Boolean).join(', ');
    return <button type="button" className="day-c" aria-label={`${sayDay(day)} ${said}`} title={`${said}. 누르면 명단이 나옵니다.`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPeople(day); }}>{apply > 0 && <b className="ap">접수 {apply}</b>}{lead > 0 && <b className="le">상담 {lead}</b>}</button>;
  };
  const total = (kind: 'apply' | 'lead') => Object.entries(counts).reduce((n, [d, c]) => n + (d >= range.from && d < range.to ? c[kind].length : 0), 0);
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), notice.bad ? 9000 : 6000); return () => clearTimeout(t); }, [notice]);

  /** 화면을 먼저 바꾸고 뒤에서 저장. 하나라도 저장하지 못하면 모두 원래대로 돌려놓음 */
  const commit = (changes: { id: string; next: Pending }[], said: string, undoable = true) => {
    const olds = changes.map(({ id }) => ({ id, next: (now.current.find((e) => e.id === id) || null) as Pending }));
    const put = (list: { id: string; next: Pending }[]) => setEvents((all) => [...all.filter((x) => !list.some((c) => c.id === x.id)), ...list.map((c) => c.next).filter((e): e is CalEvent => !!e)]);
    put(changes);
    setNotice({ text: said, undo: undoable ? () => commit([...olds].reverse(), '되돌렸습니다.', false) : undefined });
    if (!sheetService.isConnected()) return;
    const send = (id: string, next: Pending, had: boolean) => (next
      ? sheetService.sendAction(CALENDAR_SHEET, had ? 'update' : 'add', toRow(next))
      : sheetService.sendAction(CALENDAR_SHEET, 'delete', { '일정ID': id }));
    changes.forEach((c) => { pending.current[c.id] = c.next; });
    const mine = () => changes.every((c) => pending.current[c.id] === c.next);
    const free = () => changes.forEach((c) => { if (pending.current[c.id] === c.next) delete pending.current[c.id]; });
    setBusy((n) => n + 1);
    queue.current = queue.current.then(async () => {
      let n = 0;
      while (n < changes.length && await send(changes[n].id, changes[n].next, !!olds[n].next)) n++;
      if (n === changes.length) { setTimeout(free, 8000); return; }
      // 앞에서 이미 저장한 것은 되돌려 저장
      for (let i = n - 1; i >= 0; i--) await send(olds[i].id, olds[i].next, !!changes[i].next);
      if (mine()) put(olds);
      free();
      setNotice({ text: '저장하지 못해 원래대로 돌려놓았습니다. 잠시 뒤 다시 해 주세요.', bad: true });
    }).catch((e) => console.error('Calendar save error:', e)).finally(() => setBusy((n) => n - 1));
  };

  const newId = () => `EVT-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`.toUpperCase();
  const write = (start: string, end: string, allDay: boolean) => setForm({ isNew: true, value: { id: newId(), title: '', allDay, start, end, kind: '수업', place: '', memo: '', repeat: '', until: '', skip: [], by: user?.name || user?.email || '' } });
  const writeNew = () => {
    const today = ymd(new Date()), day = range.from && (today < range.from || today >= range.to) ? range.date : today;
    const h = day === today ? Math.min(22, new Date().getHours() + 1) : 10, s = `${day}T${String(h).padStart(2, '0')}:00`;
    write(s, addMinutes(s, 60), false);
  };
  /** 끌어 옮기거나 길이를 바꿨을 때 */
  const moved = (info: any) => {
    const ev = info.event, e = now.current.find((x) => x.id === ev.extendedProps.src);
    if (!e || !ev.start) return info.revert();
    const allDay = ev.allDay as boolean;
    const start = allDay ? ymd(ev.start) : stamp(ev.start);
    const end = allDay ? addDays(ymd(ev.end || new Date(ev.start.getTime() + 864e5)), -1) : ev.end ? stamp(ev.end) : addMinutes(start, 60);
    const next = { ...e, allDay, start, end: allDay && end < start ? start : end };
    const day = ev.extendedProps.day as string | undefined;
    if (e.repeat && day) {
      const n = daysBetween(day, start), first = addDays(e.start, n), gap = daysBetween(start, next.end);
      askDay.current = day;
      setAsk({
        e, undo: info.revert,
        one: { ...next, id: newId(), repeat: '', until: '', skip: [] },
        all: { ...next, start: first + start.slice(10), end: addDays(first, gap) + next.end.slice(10), ...shiftRepeat(e, n) },
      });
      return;
    }
    commit([{ id: e.id, next }], `'${e.title}' 일정을 옮겼습니다. ${sayWhen(next)}`);
  };

  const all = useMemo(() => events.flatMap(expand), [events]);
  const shown = useMemo(() => all.filter((e) => !hidden.includes(e.kind)), [all, hidden]);
  const items = useMemo(() => shown.map((e) => ({ id: e.day ? `${e.id}@${e.day}` : e.id, title: e.title, start: e.start, end: e.allDay ? addDays(e.end, 1) : e.end, allDay: e.allDay, backgroundColor: colorOf(e.kind), borderColor: colorOf(e.kind), extendedProps: { place: e.place, kind: e.kind, src: e.id, day: e.day } })), [shown]);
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
          <button type="button" onClick={() => { fetchEvents(true); fetchCounts(true); }} aria-label="새로고침" className="p-2.5 bg-white border border-slate-300 rounded-xl text-slate-600 hover:bg-slate-50"><RefreshCw size={18} /></button>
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
            <h2 className="font-bold text-slate-800 mt-4 pt-4 border-t border-slate-200">접수와 상담</h2>
            <p className="text-xs text-slate-500 mb-1">{range.title}</p>
            {([['apply', '접수', '#059669', 'bg-emerald-600'], ['lead', '상담', '#d97706', 'bg-amber-500']] as const).map(([k, name, color, dot]) => (
              <label key={k} className="flex items-center gap-2 py-1.5 text-sm font-bold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={showCount[k]} onChange={() => setShowCount((s) => ({ ...s, [k]: !s[k] }))} className="w-4 h-4" style={{ accentColor: color }} />
                <i className={`w-2.5 h-2.5 rounded-sm ${dot}`} />{name} 인원<span className="ml-auto text-slate-900">{total(k)}명</span>
              </label>
            ))}
            <p className="text-xs leading-relaxed text-slate-500 mt-3 break-keep">빈 곳을 끌면 새 일정을, 일정을 끌면 날짜와 시간을 옮깁니다. 휴대폰에서는 길게 누른 뒤 끄세요.</p>
          </section>
        </aside>

        <div className="erp-cal order-2 bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 min-w-0">
          <FullCalendar
            ref={cal}
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            locale={koLocale}
            initialView={view}
            initialDate={firstDay}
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
            dayHeaderContent={(a) => (a.view.type === 'dayGridMonth' ? DAYS[a.date.getDay()] : a.view.type === 'listMonth' ? <span className="inline-flex items-center gap-3">{sayDay(ymd(a.date))}{badge(ymd(a.date))}</span> : <span className="flex flex-col items-center"><span>{a.date.getDate()}일 ({DAYS[a.date.getDay()]})</span>{badge(ymd(a.date))}</span>)}
            dayCellContent={(a) => (a.view.type === 'dayGridMonth' ? <><span className="day-n">{a.date.getDate()}</span>{badge(ymd(a.date))}</> : '')}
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
            dateClick={(i) => { if ((i.jsEvent.target as Element)?.closest?.('.day-c')) return; if (view === 'dayGridMonth') write(`${ymd(i.date)}T10:00`, `${ymd(i.date)}T11:00`, false); else if (i.allDay) write(ymd(i.date), ymd(i.date), true); else write(stamp(i.date), addMinutes(stamp(i.date), 60), false); }}
            eventClick={(i) => { i.jsEvent.preventDefault(); const e = now.current.find((x) => x.id === i.event.extendedProps.src); if (e) setForm({ value: e, isNew: false, day: i.event.extendedProps.day }); }}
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
        <EventForm key={form.value.id} value={form.value} isNew={form.isNew} day={form.day} others={form.from ? all.filter((x) => x.id !== form.from!.id || x.day !== form.day) : all} onClose={() => setForm(null)}
          onSkip={() => { const e = form.value; setForm(null); commit([{ id: e.id, next: { ...e, skip: [...e.skip, form.day!] } }], `${sayDay(form.day!)}만 뺐습니다.`); }}
          onSplit={() => { const e = form.value, t = expand(e).find((x) => x.day === form.day)!; setForm({ isNew: true, day: form.day, from: e, value: { ...t, day: undefined, id: newId(), repeat: '', until: '', skip: [] } }); }}
          onSave={(e) => { setForm(null); if (form.from) return commit([{ id: form.from.id, next: { ...form.from, skip: [...form.from.skip, form.day!] } }, { id: e.id, next: e }], `${sayDay(form.day!)} 일정만 따로 저장했습니다.`); commit([{ id: e.id, next: e }], form.isNew ? `'${e.title}' 일정을 등록했습니다.` : `'${e.title}' 일정을 저장했습니다.`, !form.isNew); }}
          onDelete={() => { setForm(null); commit([{ id: form.value.id, next: null }], `'${form.value.title}' 일정을 삭제했습니다.`); }} />
      )}
      {people && <DayPeople day={people} count={{ apply: showCount.apply ? counts[people]?.apply || [] : [], lead: showCount.lead ? counts[people]?.lead || [] : [] }} canSee={canSee} onClose={() => setPeople('')} />}
      {ask && (() => {
        const done = (go?: () => void) => { ask.undo(); setAsk(null); go?.(); };
        const big = 'w-full px-5 py-3.5 rounded-xl font-bold text-left';
        return (
          <div className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/60">
            <div role="dialog" aria-modal="true" aria-label="반복 일정 옮기기" className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 space-y-3">
              <h2 className="text-xl font-bold text-slate-900">반복 일정을 옮길까요?</h2>
              <p className="text-slate-700 break-keep"><b>{ask.e.title}</b><br />{sayDay(askDay.current)} 일정을 끌어 놓은 곳: {sayWhen(ask.one)}</p>
              <button type="button" autoFocus onClick={() => done(() => commit([{ id: ask.e.id, next: { ...ask.e, skip: [...ask.e.skip, askDay.current] } }, { id: ask.one.id, next: ask.one }], '그날 일정만 옮겼습니다.'))} className={`${big} bg-blue-600 text-white hover:bg-blue-700`}>이 날만 옮기기</button>
              <button type="button" onClick={() => done(() => commit([{ id: ask.e.id, next: ask.all }], `반복 일정을 모두 옮겼습니다. 매주 ${ask.all.repeat.split(',').join(', ')}요일`))} className={`${big} bg-slate-800 text-white hover:bg-slate-900`}>모든 날을 똑같이 옮기기 (매주 {ask.all.repeat.split(',').join(', ')}요일{ask.all.allDay ? '' : ` ${ask.all.start.slice(11)}`})</button>
              <button type="button" onClick={() => done()} className={`${big} bg-slate-100 text-slate-700`}>옮기지 않기</button>
            </div>
          </div>
        );
      })()}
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
