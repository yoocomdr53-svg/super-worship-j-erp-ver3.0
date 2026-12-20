import { sheetService } from './sheetService';
import { AttendanceType, ClassTimeConfig } from './types';

/**
 * 출석 시간 설정 (구글시트 Attendance_Config) 읽기·저장
 *
 * 구글시트는 "09:00" 같은 값을 시간 형식으로 바꿔 저장하는 경우가 많고,
 * 그러면 Apps Script 가 "1899-12-30T00:32:08.000Z" 같은 날짜 문자열로 돌려줍니다.
 * (1899년 기준 한국 표준시 차이 때문에 분·초까지 어긋나 보입니다.)
 * 이 값을 글자 그대로 읽으면 시작 시간이 새벽으로 잡혀 모두 지각 처리되므로,
 * 여기서 실제 시각으로 정확히 바꿔 읽습니다.
 */

const pick = (row: any, keys: string[]) => {
  for (const k of keys) {
    const found = Object.keys(row).find(rk => rk.replace(/\s+/g, '').toLowerCase() === k.replace(/\s+/g, '').toLowerCase());
    if (found && row[found] !== undefined && row[found] !== null && row[found] !== '') return row[found];
  }
  return '';
};

/** 시트에서 온 시간 값을 "HH:MM" 으로 */
export const parseSheetTime = (v: any): string => {
  if (v === null || v === undefined || v === '') return '';
  const s = String(v).trim();
  // 날짜가 붙은 값(시간 서식 셀) → 이 기기의 현지 시각으로 변환
  if (/^\d{4}-\d{2}-\d{2}T/.test(s) || (typeof v === 'object' && v instanceof Date)) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      // 초가 있으면 반올림 (예: 11:09:59 → 11:10)
      const total = Math.round((d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 60);
      return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    }
  }
  // 오전/오후 표기
  const ampm = s.match(/(오전|오후|AM|PM)\s*(\d{1,2}):(\d{2})/i);
  if (ampm) {
    let h = Number(ampm[2]);
    const pm = /오후|PM/i.test(ampm[1]);
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${ampm[3]}`;
  }
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`;
  // 0.375 같은 하루 비율 숫자
  const num = Number(s);
  if (!isNaN(num) && num > 0 && num < 1) {
    const total = Math.round(num * 24 * 60);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }
  return '';
};

const TYPE_TEXT = (t: AttendanceType) => (t === AttendanceType.SPECIAL ? '스패셜' : '기능');

/** 시트 행들 → 설정 목록 (헤더 이름이 조금 달라도 읽음) */
export const parseConfigRows = (rows: any[] | null | undefined): ClassTimeConfig[] => {
  if (!rows || !Array.isArray(rows)) return [];
  const list = rows.map((r: any, i: number) => {
    const typeText = String(pick(r, ['구분', 'type', '수업구분'])).trim();
    const type = (typeText === '기능' || typeText === AttendanceType.FUNCTIONAL) ? AttendanceType.FUNCTIONAL : AttendanceType.SPECIAL;
    const late = Number(pick(r, ['지각허용분', '지각기준분', '지각기준', '지각허용', 'lateThresholdMinutes']));
    return {
      id: String(pick(r, ['설정ID', 'id']) || (type === AttendanceType.SPECIAL ? '1' : '2') || i + 1),
      courseId: 'default',
      type,
      startTime: parseSheetTime(pick(r, ['시작시간', '시작 시간', 'startTime'])),
      lateThresholdMinutes: isNaN(late) ? 0 : late,
    } as ClassTimeConfig;
  }).filter(c => /^\d{2}:\d{2}$/.test(c.startTime));
  // 같은 구분이 여러 줄이면 마지막 줄 사용
  const byType = new Map<AttendanceType, ClassTimeConfig>();
  list.forEach(c => byType.set(c.type, c));
  return Array.from(byType.values()).sort((a, b) => (a.type === AttendanceType.SPECIAL ? -1 : 1) - (b.type === AttendanceType.SPECIAL ? -1 : 1));
};

/** 시트에서 설정 불러오기 (없거나 실패하면 null) */
export const loadAttendanceConfig = async (force = true): Promise<ClassTimeConfig[] | null> => {
  try {
    if (!sheetService.isConnected()) return null;
    const rows: any[] | null = await sheetService.fetchTable('Attendance_Config', force);
    const parsed = parseConfigRows(rows);
    return parsed.length > 0 ? parsed : null;
  } catch (e) {
    console.warn('Attendance_Config 불러오기 실패', e);
    return null;
  }
};

/**
 * 시트에 설정 저장
 * - 구분(스패셜/기능) 줄을 찾아 고치고, 없으면 새 줄을 추가합니다.
 * - 시간은 앞에 ' 를 붙여 글자로 저장 → 구글시트가 시간 형식으로 바꾸지 않음
 * - 예전 시트의 '지각기준분' 열과 새 '지각허용분' 열을 모두 채웁니다.
 */
export const saveAttendanceConfig = async (config: ClassTimeConfig[]): Promise<boolean> => {
  if (!sheetService.isConnected()) return false;
  let allOk = true;
  for (const c of config) {
    const ok = await sheetService.sendAction('Attendance_Config', 'update', {
      '구분': TYPE_TEXT(c.type),
      '시작시간': "'" + c.startTime,
      '지각기준분': Number(c.lateThresholdMinutes) || 0,
      '지각허용분': Number(c.lateThresholdMinutes) || 0,
    });
    if (!ok) allOk = false;
  }
  return allOk;
};

/** 지금 이 순간 지각인지 */
export const isLateNow = (c: ClassTimeConfig, now = new Date()) => {
  const [h, m] = c.startTime.split(':').map(Number);
  const limit = new Date(now);
  limit.setHours(h, m + (Number(c.lateThresholdMinutes) || 0), 0, 0);
  return now > limit;
};
