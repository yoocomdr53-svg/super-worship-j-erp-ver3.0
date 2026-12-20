import React, { useState, useEffect, useRef, useCallback } from 'react';
import { X, Delete, UserCheck, ClipboardCheck, Loader2 } from 'lucide-react';
import { sheetService } from '../sheetService';
import { Student } from '../types';

/**
 * 키패드 출석 / 등록 확인 화면 (전체 화면 키오스크)
 * - 전화번호(전체 또는 뒤 4자리)로 수강생을 찾습니다.
 * - 출석 모드: 출석부 설정의 시작시간·지각허용(분)으로 출석/지각을 판정하고 구글시트 출석부에 저장합니다. (저장은 부모 화면의 onAttendance 가 담당)
 * - 등록 확인 모드: 수납(Payments)과 사진 제출 여부를 확인해 음성으로 알려 줍니다.
 */

export type KeypadMode = 'attendance' | 'register';

export type KeypadAttendanceResult = 'present' | 'late' | 'already-present' | 'already-late';

interface Props {
  open: boolean;
  onClose: () => void;
  initialMode?: KeypadMode;
  /** 출석 대상(재원) 수강생 목록 */
  attendanceStudents: Student[];
  /** 출석 처리 + 시트 저장. 결과를 돌려줍니다. */
  onAttendance: (student: Student) => KeypadAttendanceResult;
  /** 화면 상단에 보여 줄 출석 기준 안내 (예: 스패셜 출석 · 09:00 시작 · 09:10부터 지각) */
  attendanceLabel?: string;
}

type Feedback = { tone: 'ok' | 'warn' | 'error'; title: string; detail?: string } | null;

const getValue = (item: any, keys: string[]) => {
  for (const key of keys) {
    const cleanKey = key.toLowerCase().replace(/\s+/g, '');
    const foundKey = Object.keys(item).find(k => k.toLowerCase().replace(/\s+/g, '') === cleanKey);
    if (foundKey && item[foundKey] !== undefined && item[foundKey] !== '') return item[foundKey];
  }
  return '';
};

const onlyDigits = (v: string) => String(v || '').replace(/[^0-9]/g, '');

const formatPhone = (d: string) => {
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7, 11)}`;
};

export const speakKo = (text: string) => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR';
    u.rate = 1;
    const ko = window.speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith('ko'));
    if (ko) u.voice = ko;
    window.speechSynthesis.speak(u);
  } catch (e) {
    console.error('speech error', e);
  }
};

/** 전화번호(전체 또는 뒤 4자리 이상)로 수강생 찾기 */
const findByPhone = (digits: string, list: Student[]) => {
  if (digits.length < 4) return [];
  const exact = list.filter(s => onlyDigits(s.phone) === digits);
  if (exact.length > 0) return exact;
  return list.filter(s => {
    const p = onlyDigits(s.phone);
    return p.length >= 4 && p.endsWith(digits);
  });
};

export const KeypadKiosk: React.FC<Props> = ({ open, onClose, initialMode = 'attendance', attendanceStudents, onAttendance, attendanceLabel }) => {
  const [mode, setMode] = useState<KeypadMode>(initialMode);
  const [digits, setDigits] = useState('');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [candidates, setCandidates] = useState<Student[]>([]);
  const [regLoading, setRegLoading] = useState(false);
  const [regStudents, setRegStudents] = useState<Student[]>([]);
  const [registrations, setRegistrations] = useState<{ studentId: string; status: string }[]>([]);
  const [payments, setPayments] = useState<{ studentId: string; studentName: string; status: string }[]>([]);
  const resetTimer = useRef<number | null>(null);

  useEffect(() => { if (open) { setMode(initialMode); setDigits(''); setFeedback(null); setCandidates([]); } }, [open, initialMode]);

  // 일부 브라우저는 음성 목록을 늦게 불러오므로 미리 한 번 요청
  useEffect(() => {
    if (open && typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.getVoices();
  }, [open]);

  const loadRegistrationData = useCallback(async () => {
    if (!sheetService.isConnected()) return;
    setRegLoading(true);
    try {
      const result = await sheetService.fetchMultiple(['Students', 'Registrations', 'Payments'], true);
      if (result?.Students) {
        setRegStudents(result.Students.map((item: any) => ({
          id: String(getValue(item, ['수강생번호', 'id', 'ID']) || ''),
          name: String(getValue(item, ['성명', '이름', '학생명', 'name']) || ''),
          phone: String(getValue(item, ['연락처', '전화번호', 'phone']) || ''),
          course: String(getValue(item, ['수강과목', 'course']) || ''),
          status: String(getValue(item, ['상태', 'status']) || '재원') as any,
          joinDate: String(getValue(item, ['등록일', 'joinDate']) || ''),
          photo: String(getValue(item, ['사진', 'photo']) || '').trim(),
        })) as Student[]);
      }
      if (result?.Registrations) {
        setRegistrations(result.Registrations.map((item: any) => ({
          studentId: String(getValue(item, ['수강생번호', 'studentId']) || ''),
          status: String(getValue(item, ['상태', 'status']) || '등록'),
        })));
      }
      if (result?.Payments) {
        setPayments(result.Payments.map((item: any) => ({
          studentId: String(getValue(item, ['수강생번호', 'studentId']) || ''),
          studentName: String(getValue(item, ['성명', '학생명', 'studentName']) || ''),
          status: String(getValue(item, ['상태', 'status']) || ''),
        })));
      }
    } catch (e) {
      console.error('등록 확인 데이터 불러오기 실패', e);
    } finally {
      setRegLoading(false);
    }
  }, []);

  useEffect(() => { if (open && mode === 'register') loadRegistrationData(); }, [open, mode, loadRegistrationData]);

  const scheduleReset = (ms = 3500) => {
    if (resetTimer.current) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => { setFeedback(null); setDigits(''); setCandidates([]); }, ms);
  };

  useEffect(() => () => { if (resetTimer.current) window.clearTimeout(resetTimer.current); }, []);

  const show = (fb: Feedback, voice: string, ms?: number) => {
    setFeedback(fb);
    speakKo(voice);
    scheduleReset(ms);
  };

  const handleAttendance = (student: Student) => {
    const r = onAttendance(student);
    const n = student.name;
    if (r === 'present') show({ tone: 'ok', title: `${n}님 출석`, detail: '출석 처리되었습니다' }, `${n}님 출석입니다`);
    else if (r === 'late') show({ tone: 'warn', title: `${n}님 지각`, detail: '지각 처리되었습니다' }, `${n}님 지각입니다`);
    else if (r === 'already-late') show({ tone: 'warn', title: `${n}님`, detail: '이미 지각 처리되었습니다' }, `${n}님 이미 지각 처리되었습니다`);
    else show({ tone: 'ok', title: `${n}님`, detail: '이미 출석 처리되었습니다' }, `${n}님 이미 출석 처리되었습니다`);
  };

  const handleRegister = (student: Student) => {
    const n = student.name;
    const alreadyRegistered = student.status === '재원' && registrations.some(r => r.studentId === student.id && r.status === '등록');
    if (alreadyRegistered) {
      show({ tone: 'ok', title: `${n}님`, detail: '등록 완료된 수강생입니다' }, `${n}님 등록 완료된 수강생입니다`);
      return;
    }
    const isPaid = payments.some(p => p.studentId === student.id && (p.status === '완료' || p.status === '결제완료'));
    const hasPhoto = !!student.photo && student.photo.trim() !== '';
    if (isPaid && hasPhoto) {
      show({ tone: 'ok', title: `${n}님 확인 완료`, detail: '수납 및 사진 확인 완료' }, `${n}님 수납 및 사진 확인 완료되었습니다`);
    } else {
      const missing: string[] = [];
      if (!isPaid) missing.push('수납');
      if (!hasPhoto) missing.push('사진 제출');
      const voice = !isPaid && !hasPhoto ? `${n}님 등록 불가. 수납 및 사진 제출이 안되었습니다`
        : !isPaid ? `${n}님 등록 불가. 수납이 안되었습니다`
        : `${n}님 등록 불가. 사진 촬영해 주세요`;
      show({ tone: 'error', title: `${n}님 등록 불가`, detail: `${missing.join(', ')} 미완료` }, voice, 4500);
    }
  };

  const process = (student: Student) => {
    setCandidates([]);
    if (mode === 'attendance') handleAttendance(student);
    else handleRegister(student);
  };

  const submit = () => {
    if (digits.length < 4) {
      show({ tone: 'error', title: '번호를 더 입력하세요', detail: '전화번호 전체 또는 뒤 4자리를 입력하세요' }, '전화번호 뒤 네 자리 이상을 입력하세요', 2500);
      return;
    }
    if (mode === 'register' && regLoading) {
      show({ tone: 'warn', title: '잠시만 기다려 주세요', detail: '수강생 정보를 불러오는 중입니다' }, '잠시만 기다려 주세요', 2000);
      return;
    }
    const list = mode === 'attendance' ? attendanceStudents : regStudents;
    if (list.length === 0) {
      show({ tone: 'error', title: '수강생 정보 없음', detail: '구글시트 연결 상태를 확인하세요' }, '수강생 정보를 불러오지 못했습니다');
      return;
    }
    const matches = findByPhone(digits, list);
    if (matches.length === 0) {
      show({ tone: 'error', title: '등록된 번호가 없습니다', detail: formatPhone(digits) }, mode === 'attendance' ? '등록되지 않은 번호입니다' : '등록불가. 학생 정보가 없습니다');
      return;
    }
    if (matches.length === 1) { process(matches[0]); return; }
    if (resetTimer.current) window.clearTimeout(resetTimer.current);
    setCandidates(matches);
    setFeedback(null);
    speakKo('같은 번호가 여러 명 있습니다. 이름을 선택하세요');
  };

  const press = (k: string) => {
    if (feedback) { setFeedback(null); if (resetTimer.current) window.clearTimeout(resetTimer.current); }
    if (k === 'back') setDigits(d => d.slice(0, -1));
    else if (k === 'clear') { setDigits(''); setCandidates([]); }
    else setDigits(d => (d.length >= 11 ? d : d + k));
  };

  // 실물 키보드(숫자패드)도 지원
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('back');
      else if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  const toneCls = feedback?.tone === 'ok' ? 'bg-emerald-500' : feedback?.tone === 'warn' ? 'bg-amber-500' : 'bg-rose-500';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'];

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900 text-white flex flex-col">
      <div className="flex items-center justify-between p-4 sm:p-6">
        <div className="bg-white/10 p-1 rounded-2xl flex">
          <button onClick={() => { setMode('attendance'); setDigits(''); setFeedback(null); setCandidates([]); }}
            className={`px-4 sm:px-6 py-3 rounded-xl font-bold flex items-center gap-2 ${mode === 'attendance' ? 'bg-white text-slate-900' : 'text-white/70'}`}>
            <UserCheck size={20} /> 출석 체크
          </button>
          <button onClick={() => { setMode('register'); setDigits(''); setFeedback(null); setCandidates([]); }}
            className={`px-4 sm:px-6 py-3 rounded-xl font-bold flex items-center gap-2 ${mode === 'register' ? 'bg-white text-slate-900' : 'text-white/70'}`}>
            <ClipboardCheck size={20} /> 등록 확인
          </button>
        </div>
        <button onClick={onClose} className="p-3 rounded-xl bg-white/10 hover:bg-white/20" aria-label="닫기"><X size={24} /></button>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-4 pb-6 overflow-y-auto">
        <p className="text-white/60 text-sm sm:text-base mb-2 text-center">
          {mode === 'attendance' ? (attendanceLabel || '출석 체크') : '등록 확인 (수납 · 사진 제출)'}
          {mode === 'register' && regLoading && <Loader2 size={16} className="inline ml-2 animate-spin" />}
        </p>
        <h2 className="text-2xl sm:text-3xl font-black mb-6 text-center">전화번호를 입력하세요</h2>

        <div className="w-full max-w-sm h-20 mb-6 rounded-2xl bg-white/10 flex items-center justify-center text-4xl font-black tracking-widest tabular-nums">
          {digits ? formatPhone(digits) : <span className="text-white/30 text-xl font-bold tracking-normal">전체 번호 또는 뒤 4자리</span>}
        </div>

        {feedback && (
          <div className={`w-full max-w-sm mb-6 rounded-2xl p-5 text-center ${toneCls}`}>
            <div className="text-2xl font-black">{feedback.title}</div>
            {feedback.detail && <div className="mt-1 font-bold opacity-90">{feedback.detail}</div>}
          </div>
        )}

        {candidates.length > 0 && (
          <div className="w-full max-w-sm mb-6 rounded-2xl bg-white text-slate-900 p-3">
            <div className="text-sm font-bold text-slate-500 px-2 pb-2">이름을 선택하세요</div>
            <div className="grid grid-cols-2 gap-2">
              {candidates.map(s => (
                <button key={s.id} onClick={() => process(s)} className="py-4 rounded-xl bg-slate-100 hover:bg-blue-100 font-black text-lg">
                  {s.name}
                  {s.course && <span className="block text-xs font-bold text-slate-500">{s.course}</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 gap-3 w-full max-w-sm">
          {keys.map(k => (
            <button key={k} onClick={() => press(k)}
              className="h-16 sm:h-20 rounded-2xl bg-white/10 hover:bg-white/20 active:bg-white/30 text-3xl font-black flex items-center justify-center select-none">
              {k === 'back' ? <Delete size={30} /> : k === 'clear' ? <span className="text-lg">지움</span> : k}
            </button>
          ))}
        </div>
        <button onClick={submit}
          className={`mt-4 w-full max-w-sm h-16 sm:h-20 rounded-2xl text-2xl font-black active:scale-[0.98] ${mode === 'attendance' ? 'bg-blue-600 hover:bg-blue-500' : 'bg-emerald-600 hover:bg-emerald-500'}`}>
          {mode === 'attendance' ? '출석하기' : '등록 확인'}
        </button>
      </div>
    </div>
  );
};

export default KeypadKiosk;
