import { Assignment, AttendanceRecord, AttendanceStatus, AttendanceType, ScoreRecord } from './types';

/**
 * 입학 행정관리 점수 계산 (100점 만점)
 *   기능 출석(기본 30점) + 과제(기본 70점) + 가산점(기본 최대 10점), 합계는 100점까지
 *
 * - 출석·과제는 "비율"로 계산: 지각·지각제출은 설정값만큼(기본 절반)만 인정, 공결은 제외
 * - 결석: 같은 과목에서 한 명이라도 출석한 날인데 기록이 없으면 결석으로 봄 (오늘은 제외, 휴강일은 자동 제외)
 * - 총점은 따로 저장하지 않고 시트의 출석·과제 기록으로 매번 새로 계산
 */
export interface ScoreSettings {
  weights: { attendance: number; assignment: number; bonusMax: number };
  attendance: {
    special: { present: number; late: number; absent: number };
    functional: { present: number; late: number; absent: number };
  };
  assignment: { submitted: number; late: number; missing: number };
}

export const DEFAULT_SCORE_SETTINGS: ScoreSettings = {
  weights: { attendance: 30, assignment: 70, bonusMax: 10 },
  attendance: {
    special: { present: 1, late: 0.5, absent: 0 },
    functional: { present: 10, late: 5, absent: 0 },
  },
  assignment: { submitted: 20, late: 10, missing: 0 },
};

export interface Enrollment { studentId: string; course: string; startDate: string; endDate: string }

export interface ScoreResult {
  attendance: number;
  assignment: number;
  bonus: number;
  total: number;
  /** 출석이나 과제 기록이 아직 없으면 '집계 전' */
  grade: string;
  counts: { present: number; late: number; absent: number; special: number; assignments: number };
}

const text = (v: unknown) => String(v ?? '').trim();
const round1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const num = (v: unknown, fallback = 0) => {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** 이 기기의 현지 날짜 YYYY-MM-DD */
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** 시트 날짜 → YYYY-MM-DD (시각이 붙은 값은 현지 날짜로 변환) */
export const toDate = (v: unknown): string => {
  const raw = text(v);
  if (!raw) return '';
  if (!raw.includes('T')) {
    const m = raw.match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  const d = new Date(raw);
  return isNaN(d.getTime()) ? '' : localDate(d);
};

export const STATUS_LABEL: Record<AttendanceStatus, string> = {
  [AttendanceStatus.PRESENT]: '출석',
  [AttendanceStatus.LATE]: '지각',
  [AttendanceStatus.ABSENT]: '결석',
  [AttendanceStatus.EXCUSED]: '공결',
};

const toStatus = (v: unknown): AttendanceStatus => {
  const s = text(v).toUpperCase();
  if (s === '출석' || s === 'PRESENT' || s === 'P') return AttendanceStatus.PRESENT;
  if (s === '지각' || s === 'LATE' || s === 'L') return AttendanceStatus.LATE;
  if (s === '공결' || s === 'EXCUSED' || s === 'E') return AttendanceStatus.EXCUSED;
  return AttendanceStatus.ABSENT;
};

/** 출석 시트 → 기록. 같은 사람·같은 날이 여러 줄이면 입실시간이 늦은(최근) 줄 사용 */
export const parseAttendance = (rows: any[] | undefined, type: AttendanceType): AttendanceRecord[] => {
  const map = new Map<string, AttendanceRecord>();
  (rows || []).forEach((r) => {
    const studentId = text(r['수강생번호'] ?? r.studentId);
    const date = toDate(r['날짜'] ?? r.date);
    if (!studentId || !date) return;
    const record: AttendanceRecord = {
      id: text(r['ID'] ?? r.id),
      studentId,
      studentName: text(r['성명'] ?? r.studentName),
      date,
      type,
      courseName: text(r['수강과목'] ?? r.courseName),
      status: toStatus(r['상태'] ?? r.status),
      checkInTime: text(r['입실시간'] ?? r.checkInTime),
      reason: text(r['사유'] ?? r.reason),
    };
    const key = `${studentId}|${date}`;
    const prev = map.get(key);
    if (!prev || (record.checkInTime || '') >= (prev.checkInTime || '')) map.set(key, record);
  });
  return [...map.values()];
};

export const parseAssignments = (rows: any[] | undefined): Assignment[] =>
  (rows || []).map((r) => ({
    id: text(r['과제ID']),
    studentId: text(r['수강생번호']),
    studentName: text(r['성명']),
    title: text(r['과제명']),
    status: (text(r['상태']) || '미제출') as Assignment['status'],
    score: num(r['점수']),
    fileUrl: text(r['파일링크']),
    submittedAt: text(r['제출일시']),
  })).filter((a) => a.id && a.studentId);

export const parseManualScores = (rows: any[] | undefined): ScoreRecord[] =>
  (rows || []).map((r) => ({
    id: text(r['수강생번호']),
    studentId: text(r['수강생번호']),
    studentName: text(r['성명']),
    attendanceScore: num(r['출석조정점수']),
    assignmentScore: num(r['과제조정점수']),
    specialScore: num(r['가산점조정점수']),
    totalScore: 0,
    grade: '',
    updatedAt: text(r['수정일시']),
  })).filter((s) => s.studentId);

export const parseSettings = (rows: any[] | undefined): ScoreSettings => {
  const r = (rows || []).find((x) => text(x['설정ID']) === 'default');
  const d = DEFAULT_SCORE_SETTINGS;
  if (!r) return structuredClone(d);
  return {
    weights: {
      attendance: num(r['출석배점'], d.weights.attendance),
      assignment: num(r['과제배점'], d.weights.assignment),
      bonusMax: num(r['가산점최대'], d.weights.bonusMax),
    },
    attendance: {
      special: {
        present: num(r['스페셜출석'], d.attendance.special.present),
        late: num(r['스페셜지각'], d.attendance.special.late),
        absent: num(r['스페셜결석'], d.attendance.special.absent),
      },
      functional: {
        present: num(r['기능출석'], d.attendance.functional.present),
        late: num(r['기능지각'], d.attendance.functional.late),
        absent: num(r['기능결석'], d.attendance.functional.absent),
      },
    },
    assignment: {
      submitted: num(r['과제제출완료'], d.assignment.submitted),
      late: num(r['과제지각제출'], d.assignment.late),
      missing: num(r['과제미제출'], d.assignment.missing),
    },
  };
};

export const settingsToRow = (s: ScoreSettings) => ({
  '설정ID': 'default',
  '출석배점': s.weights.attendance,
  '과제배점': s.weights.assignment,
  '가산점최대': s.weights.bonusMax,
  '기능출석': s.attendance.functional.present,
  '기능지각': s.attendance.functional.late,
  '기능결석': s.attendance.functional.absent,
  '스페셜출석': s.attendance.special.present,
  '스페셜지각': s.attendance.special.late,
  '스페셜결석': s.attendance.special.absent,
  '과제제출완료': s.assignment.submitted,
  '과제지각제출': s.assignment.late,
  '과제미제출': s.assignment.missing,
  '수정일시': new Date().toISOString(),
});

export const parseEnrollments = (rows: any[] | undefined): Enrollment[] =>
  (rows || [])
    .filter((r) => text(r['상태'] ?? r.status) !== '환불')
    .map((r) => ({
      studentId: text(r['수강생번호'] ?? r.studentId),
      course: text(r['수강강좌'] ?? r.courseName),
      startDate: toDate(r['시작일'] ?? r.startDate),
      endDate: toDate(r['종료일'] ?? r.endDate),
    }))
    .filter((e) => e.studentId);

export const calculateGrade = (score: number) =>
  score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F';

/** 과목별 수업일: 기능 출석에 출석·지각이 한 명이라도 있는 날 */
const findClassDays = (records: AttendanceRecord[], enrollments: Enrollment[]) => {
  const days = new Map<string, Set<string>>();
  records.forEach((r) => {
    if (r.type !== AttendanceType.FUNCTIONAL) return;
    if (r.status !== AttendanceStatus.PRESENT && r.status !== AttendanceStatus.LATE) return;
    const enrolled = enrollments.filter((e) => e.studentId === r.studentId).map((e) => e.course);
    const courses = r.courseName && enrolled.includes(r.courseName) ? [r.courseName] : enrolled;
    courses.forEach((c) => {
      if (!days.has(c)) days.set(c, new Set());
      days.get(c)!.add(r.date);
    });
  });
  return days;
};

/** 수강생번호 → 점수 */
export const computeScores = (
  studentIds: string[],
  data: { records: AttendanceRecord[]; assignments: Assignment[]; manual: ScoreRecord[]; enrollments: Enrollment[]; settings: ScoreSettings },
  today = localDate(),
): Map<string, ScoreResult> => {
  const { settings: s, enrollments } = data;
  const classDays = findClassDays(data.records, enrollments);
  const result = new Map<string, ScoreResult>();

  studentIds.forEach((id) => {
    const mine = data.records.filter((r) => r.studentId === id);
    const functional = mine.filter((r) => r.type === AttendanceType.FUNCTIONAL);
    const special = mine.filter((r) => r.type === AttendanceType.SPECIAL);
    const manual = data.manual.find((m) => m.studentId === id);

    const recorded = new Set(functional.map((r) => r.date));
    const missed = new Set<string>();
    enrollments.filter((e) => e.studentId === id).forEach((e) => {
      classDays.get(e.course)?.forEach((day) => {
        if (day >= today || recorded.has(day)) return;
        if ((e.startDate && day < e.startDate) || (e.endDate && day > e.endDate)) return;
        missed.add(day);
      });
    });

    const count = (st: AttendanceStatus) => functional.filter((r) => r.status === st).length;
    const present = count(AttendanceStatus.PRESENT);
    const late = count(AttendanceStatus.LATE);
    const absent = count(AttendanceStatus.ABSENT) + missed.size;
    const classes = present + late + absent;
    const f = s.attendance.functional;
    const attRatio = classes && f.present > 0
      ? clamp((present * f.present + late * f.late + absent * f.absent) / (classes * f.present), 0, 1) : 0;

    const tasks = data.assignments.filter((a) => a.studentId === id);
    const full = s.assignment.submitted;
    const asgRatio = tasks.length && full > 0
      ? tasks.reduce((sum, a) => sum + clamp(num(a.score) / full, 0, 1), 0) / tasks.length : 0;

    const sp = s.attendance.special;
    const spPoint: Record<AttendanceStatus, number> = {
      [AttendanceStatus.PRESENT]: sp.present, [AttendanceStatus.LATE]: sp.late, [AttendanceStatus.ABSENT]: sp.absent, [AttendanceStatus.EXCUSED]: 0,
    };
    const spSum = special.reduce((sum, r) => sum + spPoint[r.status], 0);

    const attendance = round1(clamp(attRatio * s.weights.attendance + (manual?.attendanceScore || 0), 0, s.weights.attendance));
    const assignment = round1(clamp(asgRatio * s.weights.assignment + (manual?.assignmentScore || 0), 0, s.weights.assignment));
    const bonus = round1(clamp(spSum + (manual?.specialScore || 0), 0, s.weights.bonusMax));
    const total = round1(clamp(attendance + assignment + bonus, 0, 100));
    const ready = (classes > 0 || !!manual?.attendanceScore) && (tasks.length > 0 || !!manual?.assignmentScore);

    result.set(id, {
      attendance, assignment, bonus, total,
      grade: ready ? calculateGrade(total) : '집계 전',
      counts: { present, late, absent, special: special.filter((r) => r.status === AttendanceStatus.PRESENT || r.status === AttendanceStatus.LATE).length, assignments: tasks.length },
    });
  });
  return result;
};
