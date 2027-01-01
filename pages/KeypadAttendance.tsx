import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Delete, UserCheck, ClipboardCheck, Loader2, LogOut, Pencil, Check, X, Clock, RefreshCw } from 'lucide-react';
import { sheetService } from '../sheetService';
import { speakKo } from '../components/KeypadKiosk';
import { parseSheetTime, syncAttendanceConfig, saveAttendanceConfig, isLateNow, isStillLate } from '../attendanceConfig';
import { AttendanceType, ClassTimeConfig, Student } from '../types';

/**
 * 키패드 출석 / 등록 확인 전용 화면 (태블릿 키오스크용)
 * - 왼쪽: 현재 시각, 오늘의 출석 기준(출석부 설정), 안내 설명, 최근 처리 내역
 * - 오른쪽: 전화번호 키패드
 * - 출석 결과는 구글시트 Special_Attendance / Functional_Attendance 에 저장됩니다.
 * - 출석 시간 기준은 출석관리 > 설정(Attendance_Config 시트)에서 정합니다.
 */

type Mode = 'attendance' | 'register';
type Feedback = { tone: 'ok' | 'warn' | 'error'; title: string; detail?: string } | null;
type TodayRecord = { id: string; studentId: string; status: string; type: AttendanceType; checkIn?: string; reason?: string };
type RecentItem = { time: string; name: string; result: string; tone: 'ok' | 'warn' | 'error' };

const DEFAULT_CONFIG: ClassTimeConfig[] = [
  { id: '1', courseId: 'default', type: AttendanceType.SPECIAL, startTime: '09:00', lateThresholdMinutes: 10 },
  { id: '2', courseId: 'default', type: AttendanceType.FUNCTIONAL, startTime: '14:00', lateThresholdMinutes: 10 },
];

const DEFAULT_GUIDE = [
  '전화번호 뒤 4자리를 누르면 자동으로 확인됩니다.',
  '같은 번호가 있으면 가운데 4자리+뒤 4자리(8자리)를 누르세요.',
  '출석 또는 지각이 음성으로 안내됩니다.',
  '같은 번호를 쓰는 수강생이 여러 명이면 이름을 선택하세요.',
  '처음 오신 분은 [등록 확인]에서 수납·사진 제출 여부를 확인하세요.',
].join('\n');

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const getValue = (item: any, keys: string[]) => {
  for (const key of keys) {
    const cleanKey = key.toLowerCase().replace(/\s+/g, '');
    const foundKey = Object.keys(item).find(k => k.toLowerCase().replace(/\s+/g, '') === cleanKey);
    if (foundKey && item[foundKey] !== undefined && item[foundKey] !== '') return item[foundKey];
  }
  return '';
};

const onlyDigits = (v: string) => String(v || '').replace(/[^0-9]/g, '');
const pad = (n: number) => String(n).padStart(2, '0');
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const normalizeDate = (s: string) => {
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : localDate(d);
};

const formatPhone = (d: string) => {
  if (!d.startsWith('0')) return d.length > 4 ? `${d.slice(0, d.length - 4)}-${d.slice(-4)}` : d;
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7, 11)}`;
};

const lateFrom = (c: ClassTimeConfig) => {
  const [h, m] = c.startTime.split(':').map(Number);
  const d = new Date(); d.setHours(h, m + Number(c.lateThresholdMinutes || 0), 0, 0);
  return hhmm(d);
};

const typeLabel = (t: AttendanceType) => (t === AttendanceType.SPECIAL ? '스패셜' : '기능');

/**
 * 전화번호로 수강생 찾기
 * - 11자리: 전체 번호 / 8자리: 가운데+뒤 4자리 / 4자리: 뒤 4자리 (없으면 가운데 4자리로도 찾음)
 */
const findByPhone = (digits: string, list: Student[]) => {
  if (digits.length < 4) return [];
  const exact = list.filter(s => onlyDigits(s.phone) === digits);
  if (exact.length > 0) return exact;
  const tail = list.filter(s => { const p = onlyDigits(s.phone); return p.length >= digits.length && p.endsWith(digits); });
  if (tail.length > 0) return tail;
  if (digits.length === 4) {
    return list.filter(s => { const p = onlyDigits(s.phone); return p.length >= 10 && p.slice(-8, -4) === digits; });
  }
  return [];
};

/** 지금 시각에 가장 가까운 수업 구분을 고릅니다 */
const pickTypeByTime = (config: ClassTimeConfig[]) => {
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let best = config[0];
  let bestDiff = Infinity;
  config.forEach(c => {
    const [h, m] = c.startTime.split(':').map(Number);
    const diff = Math.abs(h * 60 + m - nowMin);
    if (diff < bestDiff) { bestDiff = diff; best = c; }
  });
  return best?.type || AttendanceType.SPECIAL;
};

const KeypadAttendance: React.FC = () => {
  const navigate = useNavigate();
  const [now, setNow] = useState(new Date());
  const [mode, setMode] = useState<Mode>('attendance');
  const [config, setConfig] = useState<ClassTimeConfig[]>(() => {
    try { const s = localStorage.getItem('attendanceConfig'); if (s) return JSON.parse(s); } catch (e) {}
    return DEFAULT_CONFIG;
  });
  const [type, setType] = useState<AttendanceType>(() => pickTypeByTime(DEFAULT_CONFIG));
  const typeTouched = useRef(false);

  const [students, setStudents] = useState<Student[]>([]);
  const [todayRecords, setTodayRecords] = useState<TodayRecord[]>([]);
  const [registrations, setRegistrations] = useState<{ studentId: string; status: string }[]>([]);
  const [payments, setPayments] = useState<{ studentId: string; status: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [digits, setDigits] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [candidates, setCandidates] = useState<Student[]>([]);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const resetTimer = useRef<number | null>(null);

  const [guide, setGuide] = useState<string>(() => localStorage.getItem('keypadGuide') || DEFAULT_GUIDE);
  const [editingGuide, setEditingGuide] = useState(false);
  const [guideDraft, setGuideDraft] = useState('');

  // 시계
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(t); }, []);

  // 날짜가 바뀌면 오늘 기록 다시 불러오기
  const today = localDate(now);
  const todayRef = useRef(today);

  const refreshConfig = useCallback(async () => {
    try {
      const synced = await syncAttendanceConfig(DEFAULT_CONFIG);
      setConfig(synced);
    } catch (e) { /* 실패하면 기존 값 유지 */ }
  }, []);

  // 출석 기준 직접 수정
  const [editingConfig, setEditingConfig] = useState(false);
  const [configDraft, setConfigDraft] = useState<ClassTimeConfig[]>([]);
  const [configMsg, setConfigMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const saveConfigDraft = async () => {
    const toSave = configDraft.map(c => ({ ...c, lateThresholdMinutes: Number(c.lateThresholdMinutes) || 0 }));
    setSavingConfig(true);
    setConfig(toSave); // 시트 저장을 기다리는 동안에도 새 시간으로 판정
    const result = await saveAttendanceConfig(toSave);
    setSavingConfig(false);
    setEditingConfig(false);
    setConfigMsg({ ok: result.ok, text: result.message });
    window.setTimeout(() => setConfigMsg(null), 6000);
  };

  const loadData = useCallback(async (force = true) => {
    if (!sheetService.isConnected()) { setLoading(false); setLoadError('구글시트에 연결되어 있지 않습니다. 설정 화면에서 연결을 확인하세요.'); return; }
    setLoadError('');
    try {
      const result = await sheetService.fetchMultiple(['Students', 'Special_Attendance', 'Functional_Attendance', 'Registrations', 'Payments'], force);
      if (result?.Students) {
        setStudents(result.Students.map((item: any) => ({
          id: String(getValue(item, ['수강생번호', 'id', 'ID']) || ''),
          name: String(getValue(item, ['성명', '이름', '학생명', 'name']) || ''),
          phone: String(getValue(item, ['전화번호', '연락처', 'phone']) || ''),
          course: String(getValue(item, ['수강과목', 'course']) || ''),
          status: String(getValue(item, ['상태', 'status']) || '재원') as any,
          joinDate: String(getValue(item, ['등록일', 'joinDate']) || ''),
          photo: String(getValue(item, ['사진', 'photo']) || '').trim(),
        })) as Student[]);
      }
      const d = localDate();
      const mapAtt = (rows: any[] | undefined, t: AttendanceType): TodayRecord[] =>
        (rows || []).map((r: any) => ({
          id: String(getValue(r, ['ID', '출석ID', 'id']) || ''),
          studentId: String(getValue(r, ['수강생번호', 'studentId']) || '').trim(),
          status: String(getValue(r, ['상태', 'status']) || '').trim(),
          date: normalizeDate(String(getValue(r, ['날짜', 'date']) || '')),
          checkIn: parseSheetTime(getValue(r, ['입실시간', 'checkInTime'])),
          reason: String(getValue(r, ['사유', 'reason']) || '').trim(),
          type: t,
        })).filter((r: any) => r.date === d);
      setTodayRecords([
        ...mapAtt(result?.Special_Attendance, AttendanceType.SPECIAL),
        ...mapAtt(result?.Functional_Attendance, AttendanceType.FUNCTIONAL),
      ]);
      setRegistrations((result?.Registrations || []).map((item: any) => ({
        studentId: String(getValue(item, ['수강생번호', 'studentId']) || ''),
        status: String(getValue(item, ['상태', 'status']) || '등록'),
      })));
      setPayments((result?.Payments || []).map((item: any) => ({
        studentId: String(getValue(item, ['수강생번호', 'studentId']) || ''),
        status: String(getValue(item, ['상태', 'status']) || ''),
      })));
    } catch (e) {
      console.error(e);
      setLoadError('수강생 정보를 불러오지 못했습니다. 잠시 후 다시 시도하세요.');
    } finally {
      setLoading(false);
    }

    // 출석 시간 기준 (출석관리 > 설정 또는 이 화면에서 저장한 값 중 최신)
    await refreshConfig();

    // 안내 문구
    try {
      const rows: any[] | null = await sheetService.fetchTable('Keypad_Settings', force);
      const row = rows?.find((r: any) => String(getValue(r, ['키', 'key'])) === '안내문구');
      const text = row ? String(getValue(row, ['값', 'value'])) : '';
      if (text) { setGuide(text); localStorage.setItem('keypadGuide', text); }
    } catch (e) { /* 없으면 기본 안내 */ }
  }, [refreshConfig]);

  useEffect(() => { loadData(true); const t = window.setInterval(() => loadData(true), 120000); return () => window.clearInterval(t); }, [loadData]);
  useEffect(() => { if (todayRef.current !== today) { todayRef.current = today; loadData(true); } }, [today, loadData]);

  // 시각에 맞춰 수업 구분 자동 선택 (직접 고르면 그 선택 유지)
  useEffect(() => { if (!typeTouched.current) setType(pickTypeByTime(config)); }, [config, now.getMinutes()]);

  // 출석관리에서 시간을 바꾸면 이 화면에도 곧바로 반영 (30초마다, 화면으로 돌아올 때, 같은 기기 다른 창에서 저장할 때)
  useEffect(() => {
    const t = window.setInterval(() => { if (!editingConfig) refreshConfig(); }, 30000);
    const onVisible = () => { if (document.visibilityState === 'visible' && !editingConfig) refreshConfig(); };
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'attendanceConfig' && e.newValue) { try { setConfig(JSON.parse(e.newValue)); } catch (err) {} }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('storage', onStorage);
    return () => { window.clearInterval(t); document.removeEventListener('visibilitychange', onVisible); window.removeEventListener('focus', onVisible); window.removeEventListener('storage', onStorage); };
  }, [refreshConfig, editingConfig]);

  useEffect(() => { if ('speechSynthesis' in window) window.speechSynthesis.getVoices(); }, []);
  useEffect(() => () => { if (resetTimer.current) window.clearTimeout(resetTimer.current); }, []);

  const activeStudents = useMemo(() => students.filter(s => s.status === '재원'), [students]);
  const currentConfig = config.find(c => c.type === type) || config[0];

  const scheduleReset = (ms = 3500) => {
    if (resetTimer.current) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => { setFeedback(null); setDigits(''); setCandidates([]); }, ms);
  };

  const show = (fb: NonNullable<Feedback>, voice: string, ms?: number, recentName?: string) => {
    setFeedback(fb);
    speakKo(voice);
    scheduleReset(ms);
    if (recentName) setRecent(prev => [{ time: hhmm(), name: recentName, result: fb.detail || fb.title, tone: fb.tone }, ...prev].slice(0, 6));
  };

  const markAttendance = (student: Student) => {
    const n = student.name;
    const d = localDate();
    const existing = todayRecords.find(r => r.studentId === student.id && r.type === type);
    // 시간을 고치기 전에 지각으로 찍혔지만 지금 기준으로는 지각이 아니면 출석으로 바로잡음 (사유가 적힌 기록은 그대로 둠)
    const fixLate = existing?.status === '지각' && !existing.reason && !isStillLate(currentConfig, existing.checkIn);
    if (existing && !fixLate && (existing.status === '출석' || existing.status === '지각')) {
      const late = existing.status === '지각';
      show({ tone: late ? 'warn' : 'ok', title: `${n}님`, detail: `이미 ${late ? '지각' : '출석'} 처리되었습니다` }, `${n}님 이미 ${late ? '지각' : '출석'} 처리되었습니다`, undefined, n);
      return;
    }

    const c = currentConfig;
    const isLate = !fixLate && isLateNow(c);
    const checkIn = (fixLate && existing?.checkIn) || hhmm();
    const statusText = isLate ? '지각' : '출석';

    const recordId = existing?.id || `${student.id}-${type === AttendanceType.SPECIAL ? 'S' : 'F'}-${d.replace(/-/g, '').slice(2)}`;
    const data: any = {
      'ID': recordId,
      '날짜': d,
      '수강생번호': student.id,
      '성명': student.name,
      '구분': typeLabel(type),
      '상태': statusText,
      '입실시간': checkIn,
      '사유': '',
    };
    if (type === AttendanceType.FUNCTIONAL) data['수강과목'] = student.course || '';

    // 화면에는 바로 반영하고, 시트 저장은 뒤에서 진행
    setTodayRecords(prev => [...prev.filter(r => !(r.studentId === student.id && r.type === type)), { id: recordId, studentId: student.id, status: statusText, type, checkIn }]);
    show({ tone: isLate ? 'warn' : 'ok', title: `${n}님 ${statusText}`, detail: fixLate ? '바뀐 시간 기준으로 지각을 출석으로 고쳤습니다' : `${statusText} 처리되었습니다` }, `${n}님 ${statusText}입니다`, undefined, n);

    const targetSheet = type === AttendanceType.SPECIAL ? 'Special_Attendance' : 'Functional_Attendance';
    sheetService.sendAction(targetSheet, existing ? 'update' : 'add', data).then(ok => {
      if (!ok) {
        setRecent(prev => [{ time: hhmm(), name: n, result: '시트 저장 실패 - 출석관리에서 확인하세요', tone: 'error' as const }, ...prev].slice(0, 6));
        setTodayRecords(prev => prev.filter(r => !(r.studentId === student.id && r.type === type && r.id === recordId && !existing)));
        if (fixLate && existing) setTodayRecords(prev => prev.map(r => (r.id === recordId && r.type === existing.type ? existing : r)));
      }
    }).catch(() => {});
  };

  const checkRegistration = (student: Student) => {
    const n = student.name;
    const already = student.status === '재원' && registrations.some(r => r.studentId === student.id && r.status === '등록');
    if (already) { show({ tone: 'ok', title: `${n}님`, detail: '등록 완료된 수강생입니다' }, `${n}님 등록 완료된 수강생입니다`, undefined, n); return; }
    const isPaid = payments.some(p => p.studentId === student.id && (p.status === '완료' || p.status === '결제완료'));
    const hasPhoto = !!student.photo && student.photo.trim() !== '';
    if (isPaid && hasPhoto) {
      show({ tone: 'ok', title: `${n}님 확인 완료`, detail: '수납 및 사진 확인 완료' }, `${n}님 수납 및 사진 확인 완료되었습니다`, undefined, n);
      return;
    }
    const missing = [!isPaid && '수납', !hasPhoto && '사진 제출'].filter(Boolean).join(', ');
    const voice = !isPaid && !hasPhoto ? `${n}님 등록 불가. 수납 및 사진 제출이 안되었습니다`
      : !isPaid ? `${n}님 등록 불가. 수납이 안되었습니다` : `${n}님 등록 불가. 사진 촬영해 주세요`;
    show({ tone: 'error', title: `${n}님 등록 불가`, detail: `${missing} 미완료` }, voice, 4500, n);
  };

  const process = (s: Student) => { setCandidates([]); mode === 'attendance' ? markAttendance(s) : checkRegistration(s); };

  const submit = () => {
    if (digits.length < 4) { show({ tone: 'error', title: '번호를 더 입력하세요', detail: '뒤 4자리 또는 가운데+뒤 8자리' }, '전화번호 뒤 네 자리 이상을 입력하세요', 2500); return; }
    if (loading) { show({ tone: 'warn', title: '잠시만 기다려 주세요', detail: '수강생 정보를 불러오는 중입니다' }, '잠시만 기다려 주세요', 2000); return; }
    const list = mode === 'attendance' ? activeStudents : students;
    if (list.length === 0) { show({ tone: 'error', title: '수강생 정보 없음', detail: '구글시트 연결을 확인하세요' }, '수강생 정보를 불러오지 못했습니다'); return; }
    const matches = findByPhone(digits, list);
    if (matches.length === 0) {
      show({ tone: 'error', title: '등록된 번호가 없습니다', detail: formatPhone(digits) }, mode === 'attendance' ? '등록되지 않은 번호입니다' : '등록불가. 학생 정보가 없습니다');
      return;
    }
    if (matches.length === 1) { process(matches[0]); return; }
    if (resetTimer.current) window.clearTimeout(resetTimer.current);
    setFeedback(null);
    setCandidates(matches);
    speakKo('같은 번호가 여러 명 있습니다. 이름을 선택하세요');
  };

  const press = (k: string) => {
    const fresh = !!feedback || candidates.length > 0; // 결과·이름 선택이 보이는 중에 누르면 새로 입력 시작
    if (feedback) { setFeedback(null); if (resetTimer.current) window.clearTimeout(resetTimer.current); }
    if (k === 'back') setDigits(d => (fresh ? '' : d.slice(0, -1)));
    else if (k === 'clear') { setDigits(''); setCandidates([]); }
    else {
      if (candidates.length > 0) setCandidates([]);
      setDigits(d => (fresh ? k : d.length >= 11 ? d : d + k));
    }
  };

  // 숫자를 다 누르면 버튼 없이 자동 확인
  // - 010으로 시작: 11자리가 되면 바로
  // - 8자리(가운데+뒤): 바로
  // - 4자리(뒤 4자리): 1.2초 동안 더 누르지 않으면
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    if (feedback || candidates.length > 0 || editingGuide) return;
    const d = digits;
    let wait = -1;
    if (d.startsWith('010')) { if (d.length === 11) wait = 200; }
    else if (d.length === 8) wait = 200;
    else if (d.length === 4) wait = 1200;
    if (wait < 0) return;
    const t = window.setTimeout(() => submitRef.current(), wait);
    return () => window.clearTimeout(t);
  }, [digits]);

  // 실물 키보드·숫자패드 지원
  useEffect(() => {
    if (editingGuide || editingConfig) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter') submit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const saveGuide = async () => {
    const text = guideDraft.trim() || DEFAULT_GUIDE;
    setGuide(text);
    localStorage.setItem('keypadGuide', text);
    setEditingGuide(false);
    try {
      if (sheetService.isConnected()) await sheetService.sendAction('Keypad_Settings', 'overwrite', { headers: ['키', '값'], rows: [{ '키': '안내문구', '값': text }] });
    } catch (e) { console.error(e); }
  };

  const toneCls = (t?: string) => (t === 'ok' ? 'bg-emerald-500' : t === 'warn' ? 'bg-amber-500' : 'bg-rose-500');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];
  const todayCount = todayRecords.filter(r => r.type === type && (r.status === '출석' || r.status === '지각')).length;

  return (
    <div className="min-h-[100dvh] w-full bg-slate-900 text-white flex flex-col lg:flex-row">
      {/* 왼쪽: 시계 · 기준 · 안내 */}
      <aside className="order-2 lg:order-1 lg:w-[42%] p-4 sm:p-8 flex flex-col gap-4 sm:gap-5 bg-slate-950/60">
        <div className="hidden lg:flex items-center justify-between">
          <div className="font-black text-base sm:text-lg tracking-tight">키패드 출석</div>
          <div className="flex gap-2">
            <button onClick={() => loadData(true)} className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20" title="새로고침"><RefreshCw size={18} className={loading ? 'animate-spin' : ''} /></button>
            <button onClick={() => navigate('/')} className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold flex items-center gap-1 whitespace-nowrap"><LogOut size={16} /> 나가기</button>
          </div>
        </div>

        <div className="hidden lg:block">
          <div className="text-white/60 font-bold text-lg">{now.getFullYear()}년 {now.getMonth() + 1}월 {now.getDate()}일 ({WEEKDAYS[now.getDay()]})</div>
          <div className="font-black tabular-nums leading-none text-7xl sm:text-8xl mt-1">
            {pad(now.getHours())}:{pad(now.getMinutes())}<span className="text-4xl sm:text-5xl text-white/50">:{pad(now.getSeconds())}</span>
          </div>
        </div>

        <div className="rounded-2xl bg-white/5 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white/60"><Clock size={16} /> 오늘의 출석 기준</div>
            {!editingConfig ? (
              <button onClick={() => { setConfigDraft(config.map(c => ({ ...c }))); setEditingConfig(true); }} className="text-white/40 hover:text-white p-1 flex items-center gap-1 text-xs font-bold" title="출석 시간 수정"><Pencil size={14} /> 수정</button>
            ) : (
              <div className="flex gap-1">
                <button onClick={saveConfigDraft} disabled={savingConfig} className="px-2 py-1 rounded-lg bg-emerald-600 text-xs font-bold flex items-center gap-1 disabled:opacity-60"><Check size={14} /> {savingConfig ? '저장 중…' : '저장'}</button>
                <button onClick={() => setEditingConfig(false)} className="p-1.5 rounded-lg bg-white/10"><X size={14} /></button>
              </div>
            )}
          </div>
          {editingConfig && (
            <div className="space-y-2 mb-2">
              {configDraft.map((c, i) => (
                <div key={c.id} className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-2">
                  <span className="font-black w-16 shrink-0">{typeLabel(c.type)}</span>
                  <input type="time" value={c.startTime}
                    onChange={e => setConfigDraft(d => d.map((x, j) => (j === i ? { ...x, startTime: e.target.value } : x)))}
                    className="bg-slate-800 border border-white/10 rounded-lg px-2 py-1.5 font-bold tabular-nums [color-scheme:dark]" />
                  <span className="text-sm text-white/60 shrink-0">시작,</span>
                  <input type="number" min={0} max={120} value={c.lateThresholdMinutes}
                    onChange={e => setConfigDraft(d => d.map((x, j) => (j === i ? { ...x, lateThresholdMinutes: Number(e.target.value) } : x)))}
                    className="w-16 bg-slate-800 border border-white/10 rounded-lg px-2 py-1.5 font-bold tabular-nums" />
                  <span className="text-sm text-white/60 shrink-0">분 후 지각</span>
                </div>
              ))}
            </div>
          )}
          <div className={`space-y-2 ${editingConfig ? 'hidden' : ''}`}>
            {config.map(c => (
              <div key={c.id} className={`flex items-center justify-between rounded-xl px-4 py-3 ${c.type === type ? 'bg-blue-600' : 'bg-white/5'}`}>
                <span className="font-black">{typeLabel(c.type)} 출석</span>
                <span className="font-bold tabular-nums">{c.startTime} 시작 · <span className="text-amber-300">{lateFrom(c)} 이후 지각</span></span>
              </div>
            ))}
          </div>
          {configMsg
            ? <div className={`text-xs font-bold mt-2 ${configMsg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{configMsg.text}</div>
            : <div className="text-xs text-white/40 mt-2">출석관리 → 설정 또는 [수정]에서 바꿀 수 있습니다</div>}
        </div>

        <div className="rounded-2xl bg-white/5 p-4 flex-1 min-h-[140px]">
          <div className="flex items-center justify-between mb-2">
            <div className="text-sm font-bold text-white/60">이용 안내</div>
            {!editingGuide ? (
              <button onClick={() => { setGuideDraft(guide); setEditingGuide(true); }} className="text-white/40 hover:text-white p-1" title="안내 문구 수정"><Pencil size={16} /></button>
            ) : (
              <div className="flex gap-1">
                <button onClick={saveGuide} className="p-1.5 rounded-lg bg-emerald-600"><Check size={16} /></button>
                <button onClick={() => setEditingGuide(false)} className="p-1.5 rounded-lg bg-white/10"><X size={16} /></button>
              </div>
            )}
          </div>
          {editingGuide ? (
            <textarea value={guideDraft} onChange={e => setGuideDraft(e.target.value)} rows={6}
              className="w-full rounded-xl bg-slate-800 border border-white/10 p-3 text-base outline-none focus:ring-2 focus:ring-blue-500" />
          ) : (
            <ol className="space-y-2">
              {guide.split('\n').filter(Boolean).map((line, i) => (
                <li key={i} className="flex gap-3 text-base sm:text-lg leading-snug">
                  <span className="shrink-0 w-7 h-7 rounded-full bg-blue-600 text-sm font-black flex items-center justify-center">{i + 1}</span>
                  <span className="text-white/90">{line}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {recent.length > 0 && (
          <div className="rounded-2xl bg-white/5 p-4">
            <div className="text-sm font-bold text-white/60 mb-2">최근 처리</div>
            <ul className="space-y-1.5">
              {recent.map((r, i) => (
                <li key={i} className="flex items-center gap-3 text-sm">
                  <span className={`w-2 h-2 rounded-full ${toneCls(r.tone)}`} />
                  <span className="tabular-nums text-white/50">{r.time}</span>
                  <span className="font-bold">{r.name}</span>
                  <span className="text-white/60 truncate">{r.result}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>

      {/* 오른쪽: 키패드 */}
      <main className="order-1 lg:order-2 flex-1 p-4 sm:p-6 flex flex-col items-center justify-center">
        {/* 스마트폰·세로 태블릿용 상단 시계 */}
        <div className="lg:hidden w-full max-w-md md:max-w-lg lg:max-w-md flex items-center justify-between mb-4">
          <div>
            <div className="text-white/60 text-xs sm:text-sm font-bold">{now.getMonth() + 1}월 {now.getDate()}일 ({WEEKDAYS[now.getDay()]})</div>
            <div className="font-black tabular-nums text-4xl sm:text-5xl leading-none">{pad(now.getHours())}:{pad(now.getMinutes())}<span className="text-xl sm:text-2xl text-white/50">:{pad(now.getSeconds())}</span></div>
            {currentConfig && <div className="text-xs sm:text-sm text-white/60 mt-1">{typeLabel(currentConfig.type)} {currentConfig.startTime} 시작 · <span className="text-amber-300">{lateFrom(currentConfig)} 이후 지각</span></div>}
          </div>
          <div className="flex gap-2">
            <button onClick={() => loadData(true)} className="p-2.5 rounded-xl bg-white/10" title="새로고침"><RefreshCw size={18} className={loading ? 'animate-spin' : ''} /></button>
            <button onClick={() => navigate('/')} className="px-3 py-2 rounded-xl bg-white/10 text-sm font-bold flex items-center gap-1 whitespace-nowrap"><LogOut size={16} /> 나가기</button>
          </div>
        </div>

        <div className="bg-white/10 p-1 rounded-2xl flex mb-3 sm:mb-4 w-full max-w-md md:max-w-lg lg:max-w-md sm:w-auto">
          <button onClick={() => { setMode('attendance'); setDigits(''); setFeedback(null); setCandidates([]); }}
            className={`flex-1 sm:flex-none justify-center px-4 sm:px-7 py-3 rounded-xl font-bold flex items-center gap-2 ${mode === 'attendance' ? 'bg-white text-slate-900' : 'text-white/70'}`}>
            <UserCheck size={20} /> 출석 체크
          </button>
          <button onClick={() => { setMode('register'); setDigits(''); setFeedback(null); setCandidates([]); }}
            className={`flex-1 sm:flex-none justify-center px-4 sm:px-7 py-3 rounded-xl font-bold flex items-center gap-2 ${mode === 'register' ? 'bg-white text-slate-900' : 'text-white/70'}`}>
            <ClipboardCheck size={20} /> 등록 확인
          </button>
        </div>

        {mode === 'attendance' && (
          <div className="flex items-center gap-2 mb-4">
            {config.map(c => (
              <button key={c.id} onClick={() => { typeTouched.current = true; setType(c.type); }}
                className={`px-4 py-2 rounded-full text-sm font-bold border ${c.type === type ? 'bg-blue-600 border-blue-500' : 'border-white/20 text-white/60'}`}>
                {typeLabel(c.type)}
              </button>
            ))}
            <span className="text-sm text-white/50 ml-2">오늘 {todayCount}명 출석</span>
          </div>
        )}

        <h2 className="text-xl sm:text-2xl xl:text-3xl font-black mb-3 text-center">
          {mode === 'attendance' ? '전화번호를 입력하고 출석하세요' : '전화번호로 등록 상태를 확인하세요'}
        </h2>

        {loadError && <div className="w-full max-w-md md:max-w-lg lg:max-w-md mb-3 rounded-xl bg-rose-500/20 text-rose-200 text-sm font-bold p-3 text-center">{loadError}</div>}

        <div className="w-full max-w-md md:max-w-lg lg:max-w-md h-16 xl:h-20 mb-3 rounded-2xl bg-white/10 flex items-center justify-center text-4xl font-black tracking-widest tabular-nums">
          {digits ? formatPhone(digits) : <span className="text-white/30 text-xl font-bold tracking-normal">{loading ? <Loader2 className="animate-spin" /> : '뒤 4자리 · 같은 번호는 8자리'}</span>}
        </div>

        {feedback && (
          <div className={`w-full max-w-md md:max-w-lg lg:max-w-md mb-4 rounded-2xl p-5 text-center ${toneCls(feedback.tone)}`}>
            <div className="text-3xl font-black">{feedback.title}</div>
            {feedback.detail && <div className="mt-1 text-lg font-bold opacity-90">{feedback.detail}</div>}
          </div>
        )}

        {candidates.length > 0 && (
          <div className="w-full max-w-md md:max-w-lg lg:max-w-md mb-4 rounded-2xl bg-white text-slate-900 p-3">
            <div className="text-sm font-bold text-slate-500 px-2 pb-2">이름을 선택하세요</div>
            <div className="grid grid-cols-2 gap-2">
              {candidates.map(s => (
                <button key={s.id} onClick={() => process(s)} className="py-4 rounded-xl bg-slate-100 hover:bg-blue-100 font-black text-lg">
                  {s.name}{s.course && <span className="block text-xs font-bold text-slate-500">{s.course}</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 sm:gap-3 w-full max-w-md md:max-w-lg lg:max-w-md">
          {keys.map(k => (
            <button key={k} onClick={() => press(k)}
              className="h-[13vw] max-h-16 min-h-[52px] sm:h-16 sm:max-h-none xl:h-20 rounded-2xl bg-white/10 touch-manipulation hover:bg-white/20 active:bg-white/30 text-3xl font-black flex items-center justify-center select-none">
              {k === 'back' ? <Delete size={30} /> : k === 'clear' ? <span className="text-lg">지움</span> : k}
            </button>
          ))}
        </div>
        <button onClick={submit}
          className={`mt-3 w-full max-w-md md:max-w-lg lg:max-w-md h-14 sm:h-16 xl:h-20 rounded-2xl touch-manipulation text-2xl font-black active:scale-[0.98] ${mode === 'attendance' ? 'bg-blue-600 hover:bg-blue-500' : 'bg-emerald-600 hover:bg-emerald-500'}`}>
          {mode === 'attendance' ? '출석하기' : '등록 확인'}
        </button>
        <p className="mt-2 text-xs sm:text-sm text-white/40 text-center">번호를 다 누르면 자동으로 확인됩니다</p>
      </main>
    </div>
  );
};

export default KeypadAttendance;
