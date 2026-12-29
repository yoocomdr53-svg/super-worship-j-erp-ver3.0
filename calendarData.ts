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
const text = (v: unknown) => String(v ?? '').replace(/^'/, '').trim();

export const fromRow = (r: Record<string, unknown>): CalEvent | null => {
  const allDay = /^(y|true|1|종일)$/i.test(text(r['종일']));
  const start = readAt(r['시작'], allDay), id = text(r['일정ID']);
  if (!id || !start) return null;
  let end = readAt(r['종료'], allDay);
  if (!end || end < start || (!allDay && end === start)) end = allDay ? start : addMinutes(start, 60);
  return { id, title: text(r['일정명']) || '제목 없음', allDay, start, end, kind: kindOf(text(r['분류'])), place: text(r['장소']), memo: text(r['메모']), by: text(r['작성자']) };
};
/** 앞에 ' 를 붙여 시트가 날짜나 수식으로 바꾸지 않고 글자 그대로 두게 함 */
export const toRow = (e: CalEvent) => {
  const q = (v: string) => (v ? `'${v}` : '');
  return { '일정ID': e.id, '일정명': q(e.title), '시작': q(e.start.replace('T', ' ')), '종료': q(e.end.replace('T', ' ')), '종일': e.allDay ? 'Y' : 'N', '분류': e.kind, '장소': q(e.place), '메모': q(e.memo), '작성자': q(e.by), '수정일시': q(stamp(new Date()).replace('T', ' ')) };
};

/** 비교용 구간 [처음, 끝) */
const span = (e: Pick<CalEvent, 'allDay' | 'start' | 'end'>) => (e.allDay ? [`${e.start}T00:00`, `${addDays(e.end, 1)}T00:00`] : [e.start, e.end]);
export const overlaps = (a: Pick<CalEvent, 'allDay' | 'start' | 'end'>, b: CalEvent) => { const [s, e] = span(a), [s2, e2] = span(b); return s < e2 && s2 < e; };
export const onDay = (e: CalEvent, day: string) => { const [s, f] = span(e); return s < `${addDays(day, 1)}T00:00` && f > `${day}T00:00`; };

const DAYS = '일월화수목금토';
export const sayDay = (d: string) => { const [y, m, n] = d.slice(0, 10).split('-').map(Number); return `${m}월 ${n}일 (${DAYS[new Date(y, m - 1, n).getDay()]})`; };
export const sayWhen = (e: Pick<CalEvent, 'allDay' | 'start' | 'end'>) => {
  const same = e.start.slice(0, 10) === e.end.slice(0, 10);
  if (e.allDay) return same ? `${sayDay(e.start)} 종일` : `${sayDay(e.start)} ~ ${sayDay(e.end)}`;
  return `${sayDay(e.start)} ${e.start.slice(11)} ~ ${same ? '' : `${sayDay(e.end)} `}${e.end.slice(11)}`;
};
