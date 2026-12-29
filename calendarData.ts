/** 캘린더 일정: 구글시트 'Calendar_Events' 탭의 줄 ↔ 화면에서 쓰는 모양 */
export const CALENDAR_SHEET = 'Calendar_Events';

export interface CalEvent {
  id: string;
  title: string;
  allDay: boolean;
  start: string; // 종일: YYYY-MM-DD, 시간: YYYY-MM-DDTHH:mm
  end: string;   // 종일은 마지막 날을 포함. (달력 도구에 줄 때만 하루를 더함)
  kind: string;
  place: string;
  memo: string;
  by: string;
  repeat: string; // 매주 반복하는 요일. '토' 또는 '화,목'. 비어 있으면 한 번만
  until: string;  // 반복이 끝나는 날 (그날까지)
  skip: string[]; // 반복에서 뺀 날
  day?: string;   // 화면에 펼친 반복 일정에서만: 원래 이 차례의 날짜
}

/** 분류와 색. 흰 글씨가 잘 보이는 진한 색만 씀 */
export const KINDS: { id: string; color: string }[] = [
  { id: '수업', color: '#1d4ed8' },
  { id: '행사', color: '#7e22ce' },
  { id: '회의', color: '#0f766e' },
  { id: '상담', color: '#b45309' },
  { id: '휴무', color: '#be123c' },
  { id: '기타', color: '#475569' },
];
export const kindOf = (k: string) => (KINDS.some((x) => x.id === k) ? k : '기타');
export const colorOf = (k: string) => KINDS.find((x) => x.id === kindOf(k))!.color;

const two = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const stamp = (d: Date) => `${ymd(d)}T${two(d.getHours())}:${two(d.getMinutes())}`;
export const addDays = (day: string, n: number) => { const [y, m, d] = day.slice(0, 10).split('-').map(Number); return ymd(new Date(y, m - 1, d + n)); };
export const addMinutes = (at: string, n: number) => { const d = new Date(at); d.setMinutes(d.getMinutes() + n); return stamp(d); };

/** 시트가 날짜로 바꿔 UTC 로 돌려준 값도 한국 시각으로 읽음 */
const readAt = (v: unknown, allDay: boolean): string => {
  let s = String(v ?? '').trim().replace(/^'/, '');
  if (/T.*Z$/.test(s)) { const t = Date.parse(s); if (Number.isNaN(t)) return ''; s = new Date(t + 9 * 3600e3).toISOString(); }
  const m = /^(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})(?:[T ]+(\d{1,2}):(\d{2}))?/.exec(s);
  if (!m) return '';
  const day = `${m[1]}-${two(+m[2])}-${two(+m[3])}`;
  return allDay ? day : `${day}T${two(+(m[4] || 0))}:${m[5] || '00'}`;
};
/** 시트의 날짜 값을 한국 날짜 YYYY-MM-DD 로. 읽을 수 없으면 '' */
export const dayOf = (v: unknown): string => {
  const s = String(v ?? '').trim().replace(/^'/, '');
  if (/T.*Z$/.test(s) && !Number.isNaN(Date.parse(s))) return new Date(s).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  return readAt(s, true);
};
const text = (v: unknown) => String(v ?? '').replace(/^'/, '').trim();

const DAYS = '일월화수목금토';
export const weekday = (d: string) => { const [y, m, n] = d.slice(0, 10).split('-').map(Number); return DAYS[new Date(y, m - 1, n).getDay()]; };
const readRepeat = (r: Record<string, unknown>, start: string) => {
  const repeat = [...DAYS].filter((d) => text(r['반복요일']).includes(d)).join(','), until = readAt(r['반복종료'], true);
  if (!repeat || !until || until < start.slice(0, 10)) return { repeat: '', until: '', skip: [] };
  // 뺀 날이 하나뿐이면 시트가 날짜로 바꿔 놓았을 수 있음
  const raw = text(r['반복제외']), skip = (/T.*Z$/.test(raw) ? [readAt(raw, true)] : raw.split(',').map((x) => readAt(x, true))).filter(Boolean);
  return { repeat, until, skip };
};
/** 반복 일정을 날짜마다 하나씩 펼침 */
export const expand = (e: CalEvent): CalEvent[] => {
  if (!e.repeat) return [e];
  const out: CalEvent[] = [], first = e.start.slice(0, 10), gap = daysBetween(first, e.end.slice(0, 10));
  for (let d = first, n = 0; d <= e.until && n < 1100; d = addDays(d, 1), n++) {
    if (e.repeat.includes(weekday(d)) && !e.skip.includes(d)) out.push({ ...e, start: d + e.start.slice(10), end: addDays(d, gap) + e.end.slice(10), day: d });
  }
  return out;
};
export const daysBetween = (a: string, b: string) => { const t = (x: string) => { const [y, m, n] = x.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, n); }; return Math.round((t(b) - t(a)) / 864e5); };
/** 반복 전체를 며칠 옮김. 요일과 뺀 날도 함께 밀림 */
export const shiftRepeat = (e: CalEvent, n: number) => ({
  repeat: [...DAYS].filter((d) => e.repeat.includes(DAYS[(DAYS.indexOf(d) - n % 7 + 7) % 7])).join(','), until: addDays(e.until, n), skip: e.skip.map((d) => addDays(d, n)),
});

export const fromRow = (r: Record<string, unknown>): CalEvent | null => {
  const allDay = /^(y|true|1|종일)$/i.test(text(r['종일']));
  const start = readAt(r['시작'], allDay), id = text(r['일정ID']);
  if (!id || !start) return null;
  let end = readAt(r['종료'], allDay);
  if (!end || end < start || (!allDay && end === start)) end = allDay ? start : addMinutes(start, 60);
  return { id, title: text(r['일정명']) || '제목 없음', allDay, start, end, kind: kindOf(text(r['분류'])), place: text(r['장소']), memo: text(r['메모']), by: text(r['작성자']), ...readRepeat(r, start) };
};
/** 앞에 ' 를 붙여 시트가 날짜나 수식으로 바꾸지 않고 글자 그대로 두게 함 */
export const toRow = (e: CalEvent) => {
  const q = (v: string) => (v ? `'${v}` : '');
  return { '일정ID': e.id, '일정명': q(e.title), '시작': q(e.start.replace('T', ' ')), '종료': q(e.end.replace('T', ' ')), '종일': e.allDay ? 'Y' : 'N', '분류': e.kind, '장소': q(e.place), '메모': q(e.memo), '작성자': q(e.by), '반복요일': e.repeat, '반복종료': q(e.repeat && e.until), '반복제외': q(e.repeat ? e.skip.join(', ') : ''), '수정일시': q(stamp(new Date()).replace('T', ' ')) };
};

/** 날짜별 접수(수강생관리)와 상담(CRM관리) */
export interface Person { name: string; info: string; state: string }
export interface DayCount { apply: Person[]; lead: Person[] }
export const countByDay = (students: Record<string, unknown>[], leads: Record<string, unknown>[]): Record<string, DayCount> => {
  const out: Record<string, DayCount> = {};
  const put = (kind: keyof DayCount, day: string, p: Person) => { if (day && p.name) (out[day] ||= { apply: [], lead: [] })[kind].push(p); };
  students.forEach((r) => put('apply', dayOf(r['등록일']), { name: text(r['성명'] || r['이름']), info: text(r['수강과목']) || text(r['수강명칭']), state: text(r['상태']) || '미등록' }));
  leads.forEach((r) => put('lead', dayOf(r['등록일']), { name: text(r['이름'] || r['성명']), info: text(r['유입경로']), state: text(r['상태']) || '신규' }));
  return out;
};

/** 비교용 구간 [처음, 끝) */
const span = (e: Pick<CalEvent, 'allDay' | 'start' | 'end'>) => (e.allDay ? [`${e.start}T00:00`, `${addDays(e.end, 1)}T00:00`] : [e.start, e.end]);
export const overlaps = (a: Pick<CalEvent, 'allDay' | 'start' | 'end'>, b: CalEvent) => { const [s, e] = span(a), [s2, e2] = span(b); return s < e2 && s2 < e; };
export const onDay = (e: CalEvent, day: string) => { const [s, f] = span(e); return s < `${addDays(day, 1)}T00:00` && f > `${day}T00:00`; };

export const sayDay = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 (${weekday(d)})`;
export const sayWhen = (e: Pick<CalEvent, 'allDay' | 'start' | 'end'>) => {
  const same = e.start.slice(0, 10) === e.end.slice(0, 10);
  if (e.allDay) return same ? `${sayDay(e.start)} 종일` : `${sayDay(e.start)} ~ ${sayDay(e.end)}`;
  return `${sayDay(e.start)} ${e.start.slice(11)} ~ ${same ? '' : `${sayDay(e.end)} `}${e.end.slice(11)}`;
};
