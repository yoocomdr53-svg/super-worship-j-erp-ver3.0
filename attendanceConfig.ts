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

const LOCAL_KEY = 'attendanceConfig';
const LOCAL_TS_KEY = 'attendanceConfigSavedAt';

/** 시트에서 설정 불러오기 (없거나 실패하면 null) — 마지막 수정 시각도 함께 */
export const loadAttendanceConfigWithTime = async (force = true): Promise<{ config: ClassTimeConfig[]; updatedAt: number } | null> => {
  try {
    if (!sheetService.isConnected()) return null;
    const rows: any[] | null = await sheetService.fetchTable('Attendance_Config', force);
    const parsed = parseConfigRows(rows);
    if (parsed.length === 0) return null;
    let updatedAt = 0;
    (rows || []).forEach((r: any) => {
      const t = Date.parse(String(pick(r, ['수정시각', 'updatedAt'])));
      if (!isNaN(t) && t > updatedAt) updatedAt = t;
    });
    return { config: parsed, updatedAt };
  } catch (e) {
    console.warn('Attendance_Config 불러오기 실패', e);
    return null;
  }
};

export const loadAttendanceConfig = async (force = true): Promise<ClassTimeConfig[] | null> =>
  (await loadAttendanceConfigWithTime(force))?.config || null;

/** 이 기기에 저장된 설정 */
export const getLocalAttendanceConfig = (): { config: ClassTimeConfig[]; savedAt: number } | null => {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return null;
    const config = JSON.parse(raw);
    if (!Array.isArray(config) || config.length === 0) return null;
    return { config, savedAt: Number(localStorage.getItem(LOCAL_TS_KEY)) || 0 };
  } catch (e) { return null; }
};

const setLocal = (config: ClassTimeConfig[], savedAt: number) => {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(config));
    localStorage.setItem(LOCAL_TS_KEY, String(savedAt));
  } catch (e) {}
};

/** 기본 목록(스패셜/기능)에 새 값 덮어쓰기 */
export const mergeConfig = (base: ClassTimeConfig[], incoming: ClassTimeConfig[]): ClassTimeConfig[] => {
  const merged = base.map(p => {
    const f = incoming.find(c => c.type === p.type);
    return f ? { ...p, startTime: f.startTime, lateThresholdMinutes: f.lateThresholdMinutes } : p;
  });
  incoming.forEach(c => { if (!merged.find(m => m.type === c.type)) merged.push(c); });
  return merged;
};

/**
 * 시트에 설정 저장 후, 다시 읽어서 정말 들어갔는지 확인
 * - 구분(스패셜/기능) 줄을 찾아 고치고, 없으면 새 줄을 추가합니다.
 * - 시간은 앞에 ' 를 붙여 글자로 저장 → 구글시트가 시간 형식으로 바꾸지 않음
 * - 예전 시트의 '지각기준분' 열과 새 '지각허용분' 열을 모두 채웁니다.
 */
export const saveAttendanceConfig = async (config: ClassTimeConfig[]): Promise<{ ok: boolean; message: string }> => {
  const savedAt = Date.now();
  setLocal(config, savedAt);
  if (!sheetService.isConnected()) return { ok: false, message: '구글시트에 연결되어 있지 않아 이 기기에만 저장되었습니다.' };
  for (const c of config) {
    const ok = await sheetService.sendAction('Attendance_Config', 'update', {
      '구분': TYPE_TEXT(c.type),
      '시작시간': "'" + c.startTime,
      '지각기준분': Number(c.lateThresholdMinutes) || 0,
      '지각허용분': Number(c.lateThresholdMinutes) || 0,
      '수정시각': new Date(savedAt).toISOString(),
    });
    if (!ok) return { ok: false, message: '구글시트 저장에 실패했습니다. 이 기기에는 저장되었고, 다음에 화면을 열 때 다시 시도합니다.' };
  }
  // 저장 확인
  const check = await loadAttendanceConfig(true);
  const same = !!check && config.every(c => {
    const f = check.find(x => x.type === c.type);
    return f && f.startTime === c.startTime && Number(f.lateThresholdMinutes) === Number(c.lateThresholdMinutes);
  });
  return same
    ? { ok: true, message: '구글시트에 저장되었습니다. 키패드 출석 등 모든 기기에 적용됩니다.' }
    : { ok: false, message: '구글시트에 저장했지만 확인 결과 값이 다릅니다. 잠시 후 다시 저장해 주세요.' };
};

/**
 * 화면을 열 때 쓸 설정 결정
 * - 시트와 이 기기 중 더 최근에 저장된 쪽을 사용
 * - 이 기기 값이 더 최근인데 시트에 없으면(예: 저장 실패) 시트에 다시 저장 시도
 */
export const syncAttendanceConfig = async (base: ClassTimeConfig[]): Promise<ClassTimeConfig[]> => {
  const sheet = await loadAttendanceConfigWithTime(true);
  const local = getLocalAttendanceConfig(); // 시트를 읽는 사이에 새로 저장한 값이 있을 수 있어 나중에 읽음
  if (sheet && (!local || sheet.updatedAt >= local.savedAt)) {
    const merged = mergeConfig(base, sheet.config);
    setLocal(merged, sheet.updatedAt);
    return merged;
  }
  if (local) {
    const merged = mergeConfig(base, local.config);
    if (local.savedAt > 0 && sheetService.isConnected()) {
      saveAttendanceConfig(merged).catch(() => {});
    }
    return merged;
  }
  return base;
};

/** 지금 이 순간 지각인지 */
export const isLateNow = (c: ClassTimeConfig, now = new Date()) => {
  const [h, m] = c.startTime.split(':').map(Number);
  const limit = new Date(now);
  limit.setHours(h, m + (Number(c.lateThresholdMinutes) || 0), 0, 0);
  return now > limit;
};

/**
 * 이미 지각으로 저장된 기록이 지금의 시간 기준으로도 지각인지
 * (시간을 고치기 전에 찍힌 지각을 바로잡는 데 사용 — 실제 입실한 시각으로 따지고, 입실 시각이 없으면 지금 시각)
 */
export const isStillLate = (c: ClassTimeConfig, checkInTime?: any, now = new Date()) => {
  const entry = parseSheetTime(checkInTime);
  if (!entry) return isLateNow(c, now);
  const min = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  return min(entry) >= min(c.startTime) + (Number(c.lateThresholdMinutes) || 0);
};
