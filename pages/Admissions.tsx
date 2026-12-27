
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { 
  ClipboardList, 
  CheckCircle2, 
  Circle, 
  GraduationCap, 
  FileText, 
  Book, 
  Loader2, 
  RefreshCw, 
  Search, 
  Save, 
  AlertCircle,
  LayoutGrid,
  List,
  CheckCircle,
  FileCheck,
  BookOpenCheck,
  Trophy,
  CalendarCheck,
  Package,
  FileSignature,
  ExternalLink,
  Plus,
  Star,
  Award,
  Settings,
  Download
} from 'lucide-react';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { ScoreRecord, Assignment, Material, AttendanceRecord, AttendanceStatus, AttendanceType } from '../types';
import {
  DEFAULT_SCORE_SETTINGS, Enrollment, ScoreSettings, STATUS_LABEL, computeScores, localDate,
  parseAssignments, parseAttendance, parseEnrollments, parseManualScores, parseSettings, settingsToRow
} from '../scoring';

const SCORE_TABLES = ['Special_Attendance', 'Functional_Attendance', 'Assignments', 'Scores', 'Score_Settings'];

interface AdmissionItem {
  id: string;
  regId: string;
  studentId: string;
  studentName: string;
  feeName: string;
  bookCheck: boolean;
  documentCheck: boolean;
  orientationDone: boolean;
  assignedStudentId: string;
}

type TabType = 'onboarding' | 'attendance' | 'assignments' | 'scores' | 'materials';

const Admissions: React.FC = () => {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<TabType>('onboarding');
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [processingId, setProcessingId] = useState<string | null>(null);
  
  // Data States
  const [admissions, setAdmissions] = useState<AdmissionItem[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [scores, setScores] = useState<ScoreRecord[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  
  const [searchTerm, setSearchTerm] = useState(location.state?.studentName || '');
  
  // Score Settings State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [attendanceModal, setAttendanceModal] = useState<{ isOpen: boolean; student: any; manualScore?: any } | null>(null);
  const [assignmentModal, setAssignmentModal] = useState<{isOpen: boolean, student: any, assignment?: any} | null>(null);
  const [scoreSettings, setScoreSettings] = useState<ScoreSettings>(DEFAULT_SCORE_SETTINGS);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [saveError, setSaveError] = useState('');
  // 저장이 끝나기 전에 읽어 온 옛 데이터가 화면을 덮어쓰지 않도록 저장 상황을 기록
  const writes = useRef({ pending: 0, count: 0 });

  /** 시트에 저장. 실패하면 화면에 알리고 시트 내용으로 되돌림 */
  const saveToSheet = async (table: string, action: 'update' | 'delete', data: any): Promise<boolean> => {
    if (!sheetService.isConnected()) {
      setSaveError('구글시트에 연결되어 있지 않아 저장되지 않았습니다.');
      return false;
    }
    writes.current.pending++;
    writes.current.count++;
    let ok = false;
    try {
      ok = await sheetService.sendAction(table, action, data);
    } finally {
      writes.current.pending--;
    }
    if (ok) setSaveError('');
    else {
      setSaveError('구글시트 저장에 실패했습니다. 잠시 후 다시 입력해 주세요.');
      fetchData(SCORE_TABLES, true);
    }
    return ok;
  };

  const handleSaveSettings = (newSettings: ScoreSettings) => {
    setScoreSettings(newSettings);
    setShowSettingsModal(false);
    saveToSheet('Score_Settings', 'update', settingsToRow(newSettings));
  };

  const fetchData = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();
    
    if (isConnected) {
      const writesAtStart = writes.current.count;
      const wasPending = writes.current.pending > 0;
      try {
        const result = await sheetService.fetchMultiple([
          'Registrations', 
          'Admissions', 
          'Materials',
          ...SCORE_TABLES
        ], force);

        if (result) {
          // 1. Admissions & Onboarding
          if (result.Registrations) {
            const regData = result.Registrations;
            const savedAdmData = result.Admissions || [];
            const localChecks = JSON.parse(localStorage.getItem('ADMISSION_CHECKS') || '{}');
            const sheetAdmMap: Record<string, any> = {};
            
            savedAdmData.forEach((item: any) => {
              const sId = String(item["수강생번호"] || item.studentId || "").trim();
              if (sId) sheetAdmMap[sId] = item;
            });

            const mappedAdm = regData.map((reg: any) => {
              const regId = reg["등록ID"] || reg.id;
              const studentId = String(reg["수강생번호"] || reg.studentId || "").trim();
              const sheetStatus = sheetAdmMap[studentId];
              const localStatus = localChecks[regId];

              let bookCheck = false;
              let documentCheck = false;
              let orientationDone = false;

              if (sheetStatus) {
                bookCheck = sheetStatus["교재지급"] === "완료";
                documentCheck = sheetStatus["서류제출"] === "완료";
                orientationDone = sheetStatus["OT및안내"] === "완료";
              } else if (localStatus) {
                bookCheck = localStatus.bookCheck;
                documentCheck = localStatus.documentCheck;
                orientationDone = localStatus.orientationDone;
              }

              return {
                id: `ADM-${regId}`,
                regId,
                studentId,
                studentName: reg["성명"] || reg["학생명"] || reg.studentName || "",
                feeName: reg["수강명칭"] || reg.feeName || "",
                bookCheck,
                documentCheck,
                orientationDone,
                assignedStudentId: `2024-${String(regId).slice(-4)}`
              };
            });
            setAdmissions(mappedAdm);
          }

          // 출석(키패드·QR 기록)·과제·점수 조정·설정 자동 불러오기
          if (result.Registrations) setEnrollments(parseEnrollments(result.Registrations));
          if (!wasPending && writes.current.pending === 0 && writes.current.count === writesAtStart) {
            if (result.Special_Attendance && result.Functional_Attendance) {
              setAttendanceRecords([
                ...parseAttendance(result.Special_Attendance, AttendanceType.SPECIAL),
                ...parseAttendance(result.Functional_Attendance, AttendanceType.FUNCTIONAL)
              ]);
            }
            if (result.Assignments) setAssignments(parseAssignments(result.Assignments));
            if (result.Scores) setScores(parseManualScores(result.Scores));
            if (result.Score_Settings) setScoreSettings(parseSettings(result.Score_Settings));
          }

          // 2. Materials
          if (result.Materials) {
            setMaterials(result.Materials.map((m: any) => ({
              id: m.id,
              studentId: m.studentId || m["수강생번호"],
              studentName: m.studentName || m["성명"],
              itemName: m.itemName || m["품목명"],
              status: m.status || m["상태"],
              receivedDate: m.receivedDate || m["수령일"],
              note: m.note || m["비고"]
            })));
          }
        }
      } catch (err) {
        console.error("Fetch Admissions error:", err);
      }
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, ['Registrations', 'Admissions', 'Materials', ...SCORE_TABLES]);

  useEffect(() => {
    if (location.state?.studentName) {
      setSearchTerm(location.state.studentName);
    }
  }, [location.state]);

  // --- Onboarding Logic ---
  const toggleCheck = (regId: string, field: 'bookCheck' | 'documentCheck' | 'orientationDone') => {
    setAdmissions(prev => prev.map(item => {
      if (item.regId === regId) {
        const newItem = { ...item, [field]: !item[field] };
        const savedChecks = JSON.parse(localStorage.getItem('ADMISSION_CHECKS') || '{}');
        savedChecks[regId] = {
          bookCheck: newItem.bookCheck,
          documentCheck: newItem.documentCheck,
          orientationDone: newItem.orientationDone
        };
        localStorage.setItem('ADMISSION_CHECKS', JSON.stringify(savedChecks));
        return newItem;
      }
      return item;
    }));
  };

  const handleFinalizeOnboarding = async (adm: AdmissionItem) => {
    if (!sheetService.isConnected()) {
      alert("구글 시트를 연동해 주세요.");
      return;
    }
    setProcessingId(adm.id);
    const sheetData = {
      "수강생번호": adm.studentId,
      "성명": adm.studentName,
      "교재지급": adm.bookCheck ? "완료" : "미완료",
      "서류제출": adm.documentCheck ? "완료" : "미완료",
      "OT및안내": adm.orientationDone ? "완료" : "미완료"
    };

    try {
      await sheetService.sendAction('Admissions', 'update', sheetData);
      setProcessingId(null);
      await fetchData(true, true);
    } catch (error) {
      setProcessingId(null);
    }
  };

  // --- Attendance Logic ---
  const handleAttendanceChange = async (studentId: string, status: AttendanceStatus, type: AttendanceType, date: string) => {
    const student = admissions.find(a => a.studentId === studentId);
    if (!student || !date) return;

    // 출석관리·키패드와 같은 번호 규칙을 써서 같은 날 기록이 두 줄로 나뉘지 않게 함
    const isSpecial = type === AttendanceType.SPECIAL;
    const existing = attendanceRecords.find(r => r.studentId === studentId && r.date === date && r.type === type);
    const course = existing?.courseName || enrollments.find(e => e.studentId === studentId)?.course || '';
    const record: AttendanceRecord = {
      ...existing,
      id: existing?.id || `${studentId}-${isSpecial ? 'S' : 'F'}-${date.replace(/-/g, '').slice(2)}`,
      studentId,
      studentName: student.studentName,
      date,
      status,
      type,
      courseName: course
    };
    setAttendanceRecords(prev => [...prev.filter(r => !(r.studentId === studentId && r.date === date && r.type === type)), record]);

    const row: any = {
      'ID': record.id,
      '날짜': date,
      '수강생번호': studentId,
      '성명': student.studentName,
      '구분': isSpecial ? '스패셜' : '기능',
      '상태': STATUS_LABEL[status]
    };
    if (!isSpecial) row['수강과목'] = course;
    await saveToSheet(isSpecial ? 'Special_Attendance' : 'Functional_Attendance', 'update', row);
  };

  // --- Assignment Logic ---
  const handleAssignmentUpdate = async (data: Partial<Assignment>) => {
    const previous = data.id ? assignments.find(a => a.id === data.id) : undefined;
    const assignment = { ...previous, ...data, id: data.id || `ASG-${Date.now()}` } as Assignment;
    setAssignments(prev => previous ? prev.map(a => a.id === assignment.id ? assignment : a) : [...prev, assignment]);

    await saveToSheet('Assignments', 'update', {
      '과제ID': assignment.id,
      '수강생번호': assignment.studentId,
      '성명': assignment.studentName,
      '과제명': assignment.title,
      '상태': assignment.status,
      '점수': Number(assignment.score) || 0,
      '파일링크': assignment.fileUrl || '',
      '제출일시': assignment.submittedAt || ''
    });
  };

  const handleAssignmentDelete = async (assignment: Assignment) => {
    setAssignments(prev => prev.filter(a => a.id !== assignment.id));
    await saveToSheet('Assignments', 'delete', { '과제ID': assignment.id });
  };

  // --- Score Logic ---
  // 선생님이 직접 더하거나 뺀 점수만 저장. 자동 계산 점수와 따로 보관되어 덮어써지지 않음
  const handleScoreUpdate = async (studentId: string, data: Partial<ScoreRecord>) => {
    const student = admissions.find(a => a.studentId === studentId);
    if (!student) return;
    const existing = scores.find(s => s.studentId === studentId);
    const record: ScoreRecord = {
      id: studentId,
      studentId,
      attendanceScore: 0,
      assignmentScore: 0,
      specialScore: 0,
      totalScore: 0,
      grade: '',
      ...existing,
      ...data,
      studentName: student.studentName,
      updatedAt: new Date().toISOString()
    };
    if (!existing && !record.attendanceScore && !record.assignmentScore && !record.specialScore) return;
    if (existing && existing.attendanceScore === record.attendanceScore &&
        existing.assignmentScore === record.assignmentScore && existing.specialScore === record.specialScore) return;
    setScores(prev => [...prev.filter(s => s.studentId !== studentId), record]);

    await saveToSheet('Scores', 'update', {
      '수강생번호': studentId,
      '성명': student.studentName,
      '출석조정점수': record.attendanceScore,
      '과제조정점수': record.assignmentScore,
      '가산점조정점수': record.specialScore,
      '수정일시': record.updatedAt
    });
  };

  // --- Material Logic ---
  const handleMaterialUpdate = async (studentId: string, itemName: string, status: Material['status']) => {
    const student = admissions.find(a => a.studentId === studentId);
    if (!student) return;

    const record = {
      studentId,
      studentName: student.studentName,
      itemName,
      status,
      receivedDate: status === '수령' ? new Date().toISOString().split('T')[0] : ''
    };

    try {
      setProcessingId(`MAT-${studentId}-${itemName}`);
      await sheetService.sendAction('Materials', 'add', record);
      await fetchData(true, true);
    } finally {
      setProcessingId(null);
    }
  };

  const handleExportExcel = () => {
    let csvContent = "\uFEFF"; // BOM for UTF-8
    let filename = "export.csv";

    if (activeTab === 'onboarding') {
      filename = "입학_온보딩_데이터.csv";
      csvContent += "수강생명,ID,교재지급,서류제출,OT및안내\n";
      filteredAdmissions.forEach(adm => {
        csvContent += `${adm.studentName},${adm.studentId},${adm.bookCheck ? 'O' : 'X'},${adm.documentCheck ? 'O' : 'X'},${adm.orientationDone ? 'O' : 'X'}\n`;
      });
    } else if (activeTab === 'attendance') {
      filename = "출석_가산점_데이터.csv";
      csvContent += "수강생명,ID,출석,지각,결석,출석점수,가산점\n";
      scoreStudents.forEach(student => {
        const r = results.get(student.studentId)!;
        csvContent += `${student.studentName},${student.studentId},${r.counts.present},${r.counts.late},${r.counts.absent},${r.attendance},${r.bonus}\n`;
      });
    } else if (activeTab === 'assignments') {
      filename = "과제_관리_데이터.csv";
      csvContent += "수강생명,ID,과제수,과제점수\n";
      scoreStudents.forEach(student => {
        const r = results.get(student.studentId)!;
        csvContent += `${student.studentName},${student.studentId},${r.counts.assignments},${r.assignment}\n`;
      });
    } else if (activeTab === 'scores') {
      filename = "성적_관리_데이터.csv";
      csvContent += "순위,수강생명,ID,출석점수,과제점수,가산점,총점,등급\n";
      rankStudents(scoreStudents, results).forEach(({ student, rank }) => {
        const r = results.get(student.studentId)!;
        csvContent += `${rank},${student.studentName},${student.studentId},${r.attendance},${r.assignment},${r.bonus},${r.total},${r.grade}\n`;
      });
    } else if (activeTab === 'materials') {
      filename = "교재_비품_데이터.csv";
      csvContent += "수강생명,ID,항목명,상태,수령일자\n";
      filteredAdmissions.forEach(student => {
        const studentMaterials = materials.filter(m => m.studentId === student.studentId);
        studentMaterials.forEach(material => {
          csvContent += `${student.studentName},${student.studentId},${material.itemName},${material.status},${material.receivedDate || '-'}\n`;
        });
      });
    }

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const filteredAdmissions = admissions.filter(a => (a.studentName || '').includes(searchTerm));

  // 점수는 수강생 단위: 여러 강좌에 등록한 사람도 한 번만 표시
  const scoreStudents = filteredAdmissions.filter((a, i, list) => list.findIndex(b => b.studentId === a.studentId) === i);
  const results = useMemo(
    () => computeScores([...new Set(admissions.map(a => a.studentId))], { records: attendanceRecords, assignments, manual: scores, enrollments, settings: scoreSettings }),
    [admissions, attendanceRecords, assignments, scores, enrollments, scoreSettings]
  );

  const tabs = [
    { id: 'onboarding', label: '입학 온보딩', icon: ClipboardList },
    { id: 'attendance', label: '출석/가산점', icon: CalendarCheck },
    { id: 'assignments', label: '과제 관리', icon: FileSignature },
    { id: 'scores', label: '성적 관리', icon: Trophy },
    { id: 'materials', label: '교재/비품', icon: Package },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 tracking-tight">입학 행정 관리</h1>
            <p className="text-slate-500 font-medium">
              {location.state?.studentName ? (
                <span className="text-blue-600 font-bold">[{location.state.studentName}] 학생의 행정 처리 중</span>
              ) : (
                "입학부터 성적까지 통합 행정 시스템"
              )}
            </p>
          </div>
          <button 
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-4 py-2 bg-emerald-50 text-emerald-600 rounded-xl text-xs font-bold hover:bg-emerald-100 transition-all active:scale-95 shadow-sm"
          >
            <Download size={14} />
            엑셀 다운로드
          </button>
          <button 
            onClick={() => setShowSettingsModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-600 rounded-xl text-xs font-bold hover:bg-blue-100 transition-all active:scale-95 shadow-sm"
          >
            <Settings size={14} />
            출석/과제 점수 설정
          </button>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-white border border-slate-200 rounded-xl p-1 shadow-sm">
            <button 
              onClick={() => setViewMode('grid')}
              className={`p-2 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
            >
              <LayoutGrid size={18} />
            </button>
            <button 
              onClick={() => setViewMode('list')}
              className={`p-2 rounded-lg transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
            >
              <List size={18} />
            </button>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input 
              type="text" 
              placeholder="학생명 검색..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-sm outline-none font-bold shadow-sm focus:ring-2 focus:ring-blue-500 w-40 sm:w-60"
            />
          </div>
          <button onClick={() => fetchData(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 transition-all active:scale-95 shadow-sm">
            <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {saveError && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-rose-50 border border-rose-100 text-rose-600 text-sm font-bold">
          <AlertCircle size={18} className="shrink-0" /> {saveError}
        </div>
      )}

      {/* Tabs Navigation */}
      <div className="flex items-center gap-1 bg-white p-1 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto no-scrollbar">
        {tabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as TabType)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all whitespace-nowrap ${
                activeTab === tab.id 
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-100' 
                  : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              <Icon size={18} />
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading && !processingId && (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <Loader2 className="animate-spin text-blue-600" size={40} />
          <p className="text-slate-400 font-bold">데이터를 동기화 중...</p>
        </div>
      )}

      {/* Tab Content */}
      {!loading && (
        <div className="animate-in slide-in-from-bottom-4 duration-500">
          {activeTab === 'onboarding' && (
            <OnboardingView 
              admissions={filteredAdmissions} 
              viewMode={viewMode} 
              processingId={processingId}
              onToggle={toggleCheck}
              onSave={handleFinalizeOnboarding}
            />
          )}
          {activeTab === 'attendance' && (
            <AttendanceView 
              students={scoreStudents}
              results={results}
              records={attendanceRecords}
              scores={scores}
              scoreSettings={scoreSettings}
              processingId={processingId}
              viewMode={viewMode}
              onOpenModal={(student: any, manualScore: any) => setAttendanceModal({ isOpen: true, student, manualScore })}
            />
          )}
          {activeTab === 'assignments' && (
            <AssignmentsView 
              students={scoreStudents}
              results={results}
              assignments={assignments}
              scoreSettings={scoreSettings}
              processingId={processingId}
              viewMode={viewMode}
              onUpdate={handleAssignmentUpdate}
              onOpenModal={(student: any, assignment: any) => setAssignmentModal({ isOpen: true, student, assignment })}
            />
          )}
          {activeTab === 'scores' && (
            <ScoresView 
              students={scoreStudents}
              results={results}
              scores={scores}
              scoreSettings={scoreSettings}
              processingId={processingId}
              viewMode={viewMode}
              onUpdate={handleScoreUpdate}
            />
          )}
          {activeTab === 'materials' && (
            <MaterialsView 
              students={filteredAdmissions}
              materials={materials}
              processingId={processingId}
              onUpdate={handleMaterialUpdate}
            />
          )}
        </div>
      )}

      <ScoreSettingsModal 
        isOpen={showSettingsModal} 
        onClose={() => setShowSettingsModal(false)} 
        settings={scoreSettings} 
        onSave={handleSaveSettings} 
      />

      {attendanceModal && (
        <AttendanceEditModal
          isOpen={attendanceModal.isOpen}
          onClose={() => setAttendanceModal(null)}
          student={attendanceModal.student}
          manualScore={attendanceModal.manualScore}
          onSaveRecord={handleAttendanceChange}
          onSaveScore={(studentId: string, updates: any) => {
            handleScoreUpdate(studentId, updates);
          }}
        />
      )}

      {assignmentModal && (
        <AssignmentEditModal
          isOpen={assignmentModal.isOpen}
          onClose={() => setAssignmentModal(null)}
          student={assignmentModal.student}
          assignment={assignmentModal.assignment}
          scoreRule={scoreSettings.assignment}
          onSave={handleAssignmentUpdate}
          onDelete={handleAssignmentDelete}
        />
      )}
    </div>
  );
};

// --- Sub-Components for Tabs ---

const OnboardingView = ({ admissions, viewMode, processingId, onToggle, onSave }: any) => {
  if (admissions.length === 0) return <EmptyState />;

  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {admissions.map((adm: any) => {
          const progressCount = [adm.bookCheck, adm.documentCheck, adm.orientationDone].filter(Boolean).length;
          const isProcessing = processingId === adm.id;
          const isAllDone = progressCount === 3;
          
          return (
            <div key={adm.id} className={`rounded-[2.5rem] border p-6 space-y-6 shadow-sm hover:shadow-xl transition-all duration-500 bg-white ${isAllDone ? 'border-blue-200 bg-blue-50/30' : 'border-slate-100'}`}>
              <div className="flex justify-between items-start">
                <div className="flex gap-4 items-center">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${isAllDone ? 'bg-blue-600 text-white' : 'bg-indigo-50 text-indigo-600'}`}>
                    <GraduationCap size={28} />
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-slate-800">{adm.studentName}</h3>
                    <p className="text-[10px] font-bold text-blue-500 bg-blue-50 px-2 py-0.5 rounded-md inline-block mb-1">{adm.feeName || '수강명칭 없음'}</p>
                    <p className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-widest">ID: {adm.studentId}</p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-100/50">
                <button onClick={() => onToggle(adm.regId, 'bookCheck')} className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all ${adm.bookCheck ? 'bg-white border-blue-200 shadow-sm' : 'bg-slate-50/50 border-transparent text-slate-400'}`}>
                  <span className={`text-sm font-bold ${adm.bookCheck ? 'text-blue-700' : ''}`}>교재 지급</span>
                  {adm.bookCheck ? <CheckCircle2 size={20} className="text-blue-500" /> : <Circle size={20} className="text-slate-200" />}
                </button>
                <button onClick={() => onToggle(adm.regId, 'documentCheck')} className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all ${adm.documentCheck ? 'bg-white border-blue-200 shadow-sm' : 'bg-slate-50/50 border-transparent text-slate-400'}`}>
                  <span className={`text-sm font-bold ${adm.documentCheck ? 'text-blue-700' : ''}`}>서류 제출</span>
                  {adm.documentCheck ? <CheckCircle2 size={20} className="text-blue-500" /> : <Circle size={20} className="text-slate-200" />}
                </button>
                <button onClick={() => onToggle(adm.regId, 'orientationDone')} className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all ${adm.orientationDone ? 'bg-white border-blue-200 shadow-sm' : 'bg-slate-50/50 border-transparent text-slate-400'}`}>
                  <span className={`text-sm font-bold ${adm.orientationDone ? 'text-blue-700' : ''}`}>OT 및 안내</span>
                  {adm.orientationDone ? <CheckCircle2 size={20} className="text-blue-500" /> : <Circle size={20} className="text-slate-200" />}
                </button>
              </div>

              <button 
                onClick={() => onSave(adm)} 
                disabled={isProcessing} 
                className="w-full py-4 rounded-2xl font-bold bg-slate-800 text-white hover:bg-slate-900 shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50"
              >
                {isProcessing ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                데이터 동기화
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto no-scrollbar">
        <table className="w-full text-left border-collapse min-w-[600px]">
          <thead>
            <tr className="bg-slate-50/50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
              <th className="px-8 py-5">수강생명 / ID</th>
              <th className="px-6 py-5 text-center">교재</th>
              <th className="px-6 py-5 text-center">서류</th>
              <th className="px-6 py-5 text-center">OT</th>
              <th className="px-8 py-5 text-center">관리</th>
            </tr>
          </thead>
        <tbody className="divide-y divide-slate-50">
          {admissions.map((adm: any) => (
            <tr key={adm.id} className="hover:bg-slate-50/50 transition-colors">
              <td className="px-8 py-5">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-slate-100 text-slate-400">
                    <GraduationCap size={18} />
                  </div>
                  <div>
                    <p className="font-bold text-slate-800">{adm.studentName}</p>
                    <p className="text-[10px] font-bold text-blue-500">{adm.feeName}</p>
                    <p className="text-[10px] font-mono text-slate-400 uppercase tracking-tighter">ID: {adm.studentId}</p>
                  </div>
                </div>
              </td>
              <td className="px-6 py-5 text-center">
                <button onClick={() => onToggle(adm.regId, 'bookCheck')} className={`p-2 rounded-lg transition-all ${adm.bookCheck ? 'text-blue-600' : 'text-slate-200'}`}>
                  <BookOpenCheck size={24} />
                </button>
              </td>
              <td className="px-6 py-5 text-center">
                <button onClick={() => onToggle(adm.regId, 'documentCheck')} className={`p-2 rounded-lg transition-all ${adm.documentCheck ? 'text-blue-600' : 'text-slate-200'}`}>
                  <FileCheck size={24} />
                </button>
              </td>
              <td className="px-6 py-5 text-center">
                <button onClick={() => onToggle(adm.regId, 'orientationDone')} className={`p-2 rounded-lg transition-all ${adm.orientationDone ? 'text-blue-600' : 'text-slate-200'}`}>
                  <CheckCircle size={24} />
                </button>
              </td>
              <td className="px-8 py-5 text-center">
                <button 
                  onClick={() => onSave(adm)} 
                  disabled={processingId === adm.id}
                  className="p-2 text-slate-300 hover:text-blue-600 transition-all"
                >
                  {processingId === adm.id ? <Loader2 size={20} className="animate-spin" /> : <Save size={20} />}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
  );
};

const NO_MANUAL = { attendanceScore: 0, assignmentScore: 0, specialScore: 0 };

const rankStudents = (students: any[], results: Map<string, any>) => {
  const sorted = [...students].sort((a, b) => results.get(b.studentId).total - results.get(a.studentId).total);
  let rank = 1;
  return sorted.map((student, i) => {
    if (i > 0 && results.get(student.studentId).total !== results.get(sorted[i - 1].studentId).total) rank = i + 1;
    return { student, rank };
  });
};

const AttendanceView = ({ students, results, records, scores, scoreSettings, processingId, onOpenModal, viewMode }: any) => {
  const today = localDate();
  const todayStatus = (studentId: string, type: AttendanceType) => {
    const r = records.find((x: any) => x.studentId === studentId && x.type === type && x.date === today);
    return r ? STATUS_LABEL[r.status as AttendanceStatus] : '-';
  };
  if (students.length === 0) return <EmptyState />;

  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {students.map((student: any) => {
          const manualScore = scores.find((s: any) => s.studentId === student.studentId) || NO_MANUAL;
          const result = results.get(student.studentId);
          const todaySpecialStatus = todayStatus(student.studentId, AttendanceType.SPECIAL);
          const todayFunctionalStatus = todayStatus(student.studentId, AttendanceType.FUNCTIONAL);
          const isProcessing = processingId === `ATT-${student.studentId}`;

          return (
            <div key={student.studentId} className="bg-white rounded-[2.5rem] border border-slate-100 p-6 shadow-sm overflow-hidden relative group">
              <div className="flex justify-between items-start mb-6">
                <div className="flex gap-4 items-center">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold text-xl">
                    {student.studentName[0]}
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-slate-800">{student.studentName}</h3>
                    <p className="text-[10px] font-mono text-slate-400">ID: {student.studentId}</p>
                  </div>
                </div>
                <button 
                  onClick={() => onOpenModal(student, manualScore)}
                  disabled={isProcessing}
                  className="p-2 bg-slate-50 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition-all"
                >
                  {isProcessing ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                </button>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-center">
                    <p className="text-[9px] font-bold text-slate-400 uppercase mb-2">스페셜 출석 (오늘)</p>
                    <span className={`text-[10px] font-black px-3 py-1.5 rounded-full ${
                      todaySpecialStatus === '출석' ? 'bg-indigo-100 text-indigo-700' :
                      todaySpecialStatus === '지각' ? 'bg-amber-100 text-amber-700' :
                      todaySpecialStatus === '결석' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-400'
                    }`}>
                      {todaySpecialStatus}
                    </span>
                  </div>
                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-center">
                    <p className="text-[9px] font-bold text-slate-400 uppercase mb-2">기능 출석 (오늘)</p>
                    <span className={`text-[10px] font-black px-3 py-1.5 rounded-full ${
                      todayFunctionalStatus === '출석' ? 'bg-emerald-100 text-emerald-700' :
                      todayFunctionalStatus === '지각' ? 'bg-amber-100 text-amber-700' :
                      todayFunctionalStatus === '결석' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-400'
                    }`}>
                      {todayFunctionalStatus}
                    </span>
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[9px] font-bold text-slate-400 uppercase mb-3">자동 집계</p>
                  <div className="flex flex-col gap-2 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">가산점</span>
                      <span className="font-mono font-bold text-indigo-600">{result.bonus} / {scoreSettings.weights.bonusMax}점</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">출석 점수</span>
                      <span className="font-mono font-bold text-emerald-600">{result.attendance} / {scoreSettings.weights.attendance}점</span>
                    </div>
                    <div className="border-t border-slate-200 mt-1 pt-2 flex items-center justify-between">
                      <span className="font-black text-slate-700">기능 출석 기록</span>
                      <span className="font-bold text-slate-700">출석 {result.counts.present} · 지각 {result.counts.late} · 결석 {result.counts.absent}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto no-scrollbar">
        <table className="w-full text-left border-collapse min-w-[800px]">
          <thead>
            <tr className="bg-slate-50/50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
              <th className="px-8 py-5">수강생</th>
              <th className="px-6 py-5 text-center">스페셜 출석 (오늘)</th>
              <th className="px-6 py-5 text-center">기능 출석 (오늘)</th>
              <th className="px-8 py-5 text-center">자동 집계</th>
              <th className="px-8 py-5 text-center">관리</th>
            </tr>
          </thead>
        <tbody className="divide-y divide-slate-50">
          {students.map((student: any) => {
            const manualScore = scores.find((s: any) => s.studentId === student.studentId) || NO_MANUAL;
            const result = results.get(student.studentId);
            const todaySpecialStatus = todayStatus(student.studentId, AttendanceType.SPECIAL);
            const todayFunctionalStatus = todayStatus(student.studentId, AttendanceType.FUNCTIONAL);

            const isProcessing = processingId === `ATT-${student.studentId}`;

            return (
              <tr key={student.studentId} className="hover:bg-slate-50/50 transition-colors">
                <td className="px-8 py-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                      {student.studentName[0]}
                    </div>
                    <div>
                      <p className="font-bold text-slate-800">{student.studentName}</p>
                      <p className="text-[10px] font-mono text-slate-400">ID: {student.studentId}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <span className={`text-[10px] font-black px-3 py-1.5 rounded-full ${
                    todaySpecialStatus === '출석' ? 'bg-indigo-100 text-indigo-700' :
                    todaySpecialStatus === '지각' ? 'bg-amber-100 text-amber-700' :
                    todaySpecialStatus === '결석' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-400'
                  }`}>
                    {todaySpecialStatus}
                  </span>
                </td>
                <td className="px-6 py-5 text-center">
                  <span className={`text-[10px] font-black px-3 py-1.5 rounded-full ${
                    todayFunctionalStatus === '출석' ? 'bg-emerald-100 text-emerald-700' :
                    todayFunctionalStatus === '지각' ? 'bg-amber-100 text-amber-700' :
                    todayFunctionalStatus === '결석' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-400'
                  }`}>
                    {todayFunctionalStatus}
                  </span>
                </td>
                <td className="px-8 py-5">
                  <div className="flex flex-col gap-1.5 text-[11px]">
                    <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg">
                      <span className="font-bold text-slate-500">가산점</span>
                      <span className="font-mono font-bold text-indigo-600">{result.bonus} / {scoreSettings.weights.bonusMax}점</span>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg">
                      <span className="font-bold text-slate-500">출석 점수</span>
                      <span className="font-mono font-bold text-emerald-600">{result.attendance} / {scoreSettings.weights.attendance}점</span>
                    </div>
                    <div className="text-right font-black text-slate-700 mt-1 text-xs">
                      출석 {result.counts.present} · 지각 {result.counts.late} · 결석 {result.counts.absent}
                    </div>
                  </div>
                </td>
                <td className="px-8 py-5 text-center">
                  <button 
                    onClick={() => onOpenModal(student, manualScore)}
                    disabled={isProcessing}
                    className="p-2 bg-slate-100 text-slate-600 rounded-lg hover:bg-blue-600 hover:text-white transition-all disabled:opacity-50"
                  >
                    {isProcessing ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
  );
};

const AssignmentsView = ({ students, results, assignments, scoreSettings, processingId, onUpdate, onOpenModal, viewMode }: any) => {
  if (students.length === 0) return <EmptyState />;
  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {students.map((student: any) => {
          const studentAssignments = assignments.filter((a: any) => a.studentId === student.studentId);
          const result = results.get(student.studentId);

          const isProcessing = processingId === `ASS-${student.studentId}`;

          return (
            <div key={student.studentId} className="bg-white rounded-[2.5rem] border border-slate-100 p-6 shadow-sm overflow-hidden relative group">
              <div className="flex justify-between items-start mb-6">
                <div className="flex gap-4 items-center">
                  <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-xl">
                    {student.studentName[0]}
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-slate-800">{student.studentName}</h3>
                    <p className="text-[10px] font-mono text-slate-400">ID: {student.studentId}</p>
                  </div>
                </div>
                <button 
                  onClick={() => onOpenModal(student, null)}
                  disabled={isProcessing}
                  className="p-2 bg-slate-50 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
                >
                  {isProcessing ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                </button>
              </div>

              <div className="space-y-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[9px] font-bold text-slate-400 uppercase mb-3">과제 목록 (누르면 수정)</p>
                  {studentAssignments.length > 0 ? (
                    <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
                      {[...studentAssignments].reverse().map((a: any) => (
                        <button key={a.id} onClick={() => onOpenModal(student, a)} className="w-full flex items-center gap-2 p-2 rounded-lg text-left hover:bg-white transition-colors">
                          <span className="flex-1 min-w-0 font-bold text-slate-700 text-sm truncate">{a.title}</span>
                          <span className={`shrink-0 text-[10px] font-black px-2 py-1 rounded-md ${
                            a.status === '제출완료' ? 'bg-emerald-100 text-emerald-700' :
                            a.status === '지각제출' ? 'bg-amber-100 text-amber-700' :
                            'bg-rose-100 text-rose-700'
                          }`}>
                            {a.status}
                          </span>
                          <span className="shrink-0 font-mono font-bold text-blue-600 text-xs">{a.score || 0}/{scoreSettings.assignment.submitted}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400 text-center py-2">등록된 과제가 없습니다</p>
                  )}
                </div>

                <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">과제 점수</span>
                  <span className="text-xl font-black text-blue-600">{result.assignment} / {scoreSettings.weights.assignment}점</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
            <tr className="bg-slate-50/50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
              <th className="px-8 py-5">수강생</th>
              <th className="px-6 py-5">최근 과제</th>
              <th className="px-6 py-5 text-center">과제제출</th>
              <th className="px-6 py-5 text-center">과제 점수</th>
              <th className="px-8 py-5 text-center">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {students.map((student: any) => {
              const studentAssignments = assignments.filter((a: any) => a.studentId === student.studentId);
              const lastAsg = studentAssignments[studentAssignments.length - 1];
              const isSubmitted = lastAsg?.status === '제출완료';
              const isProcessing = processingId === `ASG-${student.studentId}`;
              
              const result = results.get(student.studentId);

              return (
                <tr key={student.studentId} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-8 py-5">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                        {student.studentName[0]}
                      </div>
                      <div>
                        <p className="font-bold text-slate-800">{student.studentName}</p>
                        <p className="text-[10px] text-slate-400">과제 {studentAssignments.length}개</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-5">
                    {lastAsg ? (
                      <button onClick={() => onOpenModal(student, lastAsg)} className="text-sm font-medium text-slate-600 hover:text-blue-600 hover:underline text-left">{lastAsg.title}</button>
                    ) : (
                      <p className="text-sm text-slate-400">등록된 과제가 없습니다</p>
                    )}
                    {lastAsg?.fileUrl && (
                      <a href={lastAsg.fileUrl} target="_blank" rel="noopener noreferrer" className="text-[10px] text-blue-600 hover:underline flex items-center gap-1 mt-1">
                        <ExternalLink size={10} /> View File
                      </a>
                    )}
                  </td>
                  <td className="px-6 py-5 text-center">
                    <button 
                      onClick={() => {
                        const newStatus = isSubmitted ? '미제출' : '제출완료';
                        const newScore = isSubmitted ? scoreSettings.assignment.missing : scoreSettings.assignment.submitted;
                        onUpdate({
                          id: lastAsg?.id,
                          studentId: student.studentId,
                          studentName: student.studentName,
                          title: lastAsg?.title || '기본 과제',
                          score: newScore,
                          status: newStatus,
                          submittedAt: new Date().toISOString()
                        });
                      }}
                      disabled={isProcessing || !lastAsg}
                      className={`p-2 rounded-lg transition-all ${isSubmitted ? 'text-blue-600' : 'text-slate-200'}`}
                    >
                      {isProcessing ? <Loader2 size={24} className="animate-spin" /> : <CheckCircle size={24} />}
                    </button>
                  </td>
                  <td className="px-6 py-5 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <span className="font-mono font-bold text-blue-600">{result.assignment} <span className="text-[10px] text-slate-400 font-sans">/ {scoreSettings.weights.assignment}점</span></span>
                      <span className="text-[10px] text-slate-400">최근 과제: {lastAsg?.score || 0}/{scoreSettings.assignment.submitted}</span>
                    </div>
                  </td>
                  <td className="px-8 py-5 text-center">
                    <button 
                      onClick={() => onOpenModal(student, null)}
                      className="p-2 bg-slate-100 text-slate-600 rounded-lg hover:bg-blue-600 hover:text-white transition-all"
                    >
                      <Plus size={18} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  </div>
);
};

const ScoreInput = ({ value, onChange, colorClass, label }: { value: number, onChange: (val: number) => void, colorClass: string, label?: string }) => {
  const [localValue, setLocalValue] = useState(value);

  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleBlur = () => {
    if (localValue !== value) {
      onChange(localValue);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      {label && <span className="text-[10px] font-bold opacity-60">{label}</span>}
      <input
        type="number"
        step="0.5"
        className={`w-14 px-1.5 py-1 text-xs font-bold text-center border rounded-lg focus:outline-none focus:ring-2 transition-all ${colorClass}`}
        value={localValue}
        onChange={(e) => setLocalValue(Number(e.target.value))}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
};

const ScoresView = ({ students, results, scores, scoreSettings, processingId, onUpdate, viewMode }: any) => {
  const { weights } = scoreSettings;
  const rankedStudents = rankStudents(students, results).map(({ student, rank }) => ({
    ...student,
    rank,
    result: results.get(student.studentId),
    manualScore: scores.find((s: any) => s.studentId === student.studentId) || NO_MANUAL
  }));
  if (students.length === 0) return <EmptyState />;

  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {rankedStudents.map((student: any) => {
            const grade = student.result.grade;
          const isProcessing = processingId === `SCR-${student.studentId}`;

          return (
            <div key={student.studentId} className="bg-white rounded-[2.5rem] border border-slate-100 p-6 shadow-sm overflow-hidden relative group">
              <div className="absolute top-0 right-0 p-8 opacity-[0.03] group-hover:scale-110 transition-transform pointer-events-none">
                <Trophy size={120} />
              </div>
              
              <div className="flex justify-between items-start mb-6 relative z-10">
                <div className="flex gap-4 items-center">
                  <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-black uppercase leading-none">Rank</span>
                    <span className="text-xl font-black leading-none mt-1">{student.rank}</span>
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-slate-800">{student.studentName}</h3>
                    <p className="text-[10px] font-mono font-bold text-slate-400">등급: {grade}</p>
                  </div>
                </div>
                <div className="text-center">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total</p>
                  <p className="text-3xl font-black text-blue-600 leading-none">{student.result.total}</p>
                </div>
              </div>

              <div className="space-y-3 relative z-10">
                <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-100 flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-bold text-emerald-500 uppercase">출석</p>
                    <p className="font-black text-emerald-700">{student.result.attendance} / {weights.attendance}점</p>
                  </div>
                  <ScoreInput 
                    label="직접 조정"
                    value={student.manualScore.attendanceScore || 0} 
                    onChange={(val) => onUpdate(student.studentId, { attendanceScore: val })} 
                    colorClass="bg-white border-emerald-200 text-emerald-700 focus:ring-emerald-400" 
                  />
                </div>

                <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-bold text-blue-500 uppercase">과제</p>
                    <p className="font-black text-blue-700">{student.result.assignment} / {weights.assignment}점</p>
                  </div>
                  <ScoreInput 
                    label="직접 조정"
                    value={student.manualScore.assignmentScore || 0} 
                    onChange={(val) => onUpdate(student.studentId, { assignmentScore: val })} 
                    colorClass="bg-white border-blue-200 text-blue-700 focus:ring-blue-400" 
                  />
                </div>

                <div className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100 flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-bold text-indigo-400 uppercase">가산점</p>
                    <p className="font-black text-indigo-700">{student.result.bonus} / {weights.bonusMax}점</p>
                  </div>
                  <ScoreInput 
                    label="직접 조정"
                    value={student.manualScore.specialScore || 0} 
                    onChange={(val) => onUpdate(student.studentId, { specialScore: val })} 
                    colorClass="bg-white border-indigo-200 text-indigo-700 focus:ring-indigo-400" 
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
      <div className="overflow-x-auto no-scrollbar">
        <table className="w-full text-left border-collapse min-w-[900px]">
          <thead>
            <tr className="bg-slate-50/50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
              <th className="px-6 py-5 text-center">순위</th>
              <th className="px-6 py-5">수강생</th>
              <th className="px-6 py-5 text-center">출석</th>
              <th className="px-6 py-5 text-center">과제</th>
              <th className="px-6 py-5 text-center">가산점</th>
              <th className="px-6 py-5 text-center">총점</th>
              <th className="px-6 py-5 text-center">등급</th>
            </tr>
          </thead>
        <tbody className="divide-y divide-slate-50">
          {rankedStudents.map((student: any) => {
            const grade = student.result.grade;
            const isProcessing = processingId === `SCR-${student.studentId}`;

            return (
              <tr key={student.studentId} className="hover:bg-slate-50/50 transition-colors">
                <td className="px-6 py-5 text-center">
                  <div className="w-8 h-8 mx-auto rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-black">
                    {student.rank}
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                      {student.studentName[0]}
                    </div>
                    <div>
                      <p className="font-bold text-slate-800">{student.studentName}</p>
                      <p className="text-[10px] font-mono text-slate-400">ID: {student.studentId}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="font-mono font-bold text-emerald-600">{student.result.attendance} <span className="text-[10px] text-emerald-400 font-sans">/ {weights.attendance}점</span></span>
                    <ScoreInput 
                      label="조정"
                      value={student.manualScore.attendanceScore || 0} 
                      onChange={(val) => onUpdate(student.studentId, { attendanceScore: val })} 
                      colorClass="bg-slate-50 border-slate-200 text-slate-700 focus:ring-emerald-400 focus:bg-white" 
                    />
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="font-mono font-bold text-blue-600">{student.result.assignment} <span className="text-[10px] text-blue-400 font-sans">/ {weights.assignment}점</span></span>
                    <ScoreInput 
                      label="조정"
                      value={student.manualScore.assignmentScore || 0} 
                      onChange={(val) => onUpdate(student.studentId, { assignmentScore: val })} 
                      colorClass="bg-slate-50 border-slate-200 text-slate-700 focus:ring-blue-400 focus:bg-white" 
                    />
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="font-mono font-bold text-indigo-600">{student.result.bonus} <span className="text-[10px] text-indigo-400 font-sans">/ {weights.bonusMax}점</span></span>
                    <ScoreInput 
                      label="조정"
                      value={student.manualScore.specialScore || 0} 
                      onChange={(val) => onUpdate(student.studentId, { specialScore: val })} 
                      colorClass="bg-slate-50 border-slate-200 text-slate-700 focus:ring-indigo-400 focus:bg-white" 
                    />
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <span className="text-lg font-black text-blue-600">{student.result.total}</span>
                </td>
                <td className="px-6 py-5 text-center">
                  <span className="font-black text-slate-800">{grade}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
  );
};

const MaterialsView = ({ students, materials, processingId, onUpdate }: any) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {students.map((student: any) => {
        const studentMaterials = materials.filter((m: any) => m.studentId === student.studentId);
        
        return (
          <div key={student.studentId} className="bg-white rounded-[2.5rem] border border-slate-100 p-6 shadow-sm">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-12 h-12 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center">
                <Package size={24} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800">{student.studentName}</h3>
                <p className="text-[10px] text-slate-400">Items: {studentMaterials.length}</p>
              </div>
            </div>

            <div className="space-y-3">
              {studentMaterials.map((m: any, idx: number) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <span className="text-sm font-bold text-slate-700">{m.itemName}</span>
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                    m.status === '수령' ? 'bg-emerald-100 text-emerald-700' :
                    m.status === '배송중' ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-500'
                  }`}>
                    {m.status}
                  </span>
                </div>
              ))}
              
              <button 
                onClick={() => {
                  const name = prompt('교재/비품명을 입력하세요:');
                  if (name) onUpdate(student.studentId, name, '수령');
                }}
                className="w-full py-3 mt-2 rounded-xl border-2 border-dashed border-slate-200 text-slate-400 text-xs font-bold hover:border-blue-400 hover:text-blue-600 transition-all flex items-center justify-center gap-2"
              >
                <Plus size={14} /> 품목 추가
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};

const EmptyState = () => (
  <div className="text-center py-20 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-100">
    <AlertCircle size={48} className="mx-auto text-slate-200 mb-4" />
    <p className="text-slate-400 font-bold italic">데이터가 없거나 검색 결과가 없습니다.</p>
  </div>
);

const ScoreSettingsModal = ({ isOpen, onClose, settings, onSave }: any) => {
  const [localSettings, setLocalSettings] = useState<ScoreSettings>(settings);

  useEffect(() => {
    if (isOpen) setLocalSettings(structuredClone(settings));
  }, [isOpen]);

  if (!isOpen) return null;
  const weightSum = localSettings.weights.attendance + localSettings.weights.assignment;
  const invalid = weightSum !== 100 ? `출석과 과제 배점의 합이 100이어야 합니다. (지금 ${weightSum})`
    : localSettings.attendance.functional.present <= 0 || localSettings.assignment.submitted <= 0 ? '출석과 제출완료 점수는 0보다 커야 합니다.' : '';

  const handleChange = (category: string, subcategory: string | null, field: string, value: string) => {
    const numValue = Number(value);
    if (isNaN(numValue)) return;

    setLocalSettings((prev: any) => {
      const next = structuredClone(prev);
      if (subcategory) {
        next[category][subcategory][field] = numValue;
      } else {
        next[category][field] = numValue;
      }
      return next;
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center">
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <Settings size={24} className="text-blue-600" />
            출석/과제 점수 설정
          </h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-50 transition-colors">
            <Plus size={24} className="rotate-45" />
          </button>
        </div>
        
        <div className="p-6 space-y-6 max-h-[60vh] overflow-y-auto">
          {/* 배점 */}
          <div>
            <h3 className="font-bold text-slate-700 mb-1 flex items-center gap-2">
              <Trophy size={18} className="text-amber-500" />
              100점 만점 배점
            </h3>
            <p className="text-xs text-slate-500 mb-4">출석률과 과제 점수 비율에 이 배점을 곱해 총점을 냅니다.</p>
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 grid grid-cols-3 gap-4">
              {([['attendance', '출석'], ['assignment', '과제'], ['bonusMax', '가산점 최대']] as const).map(([key, label]) => (
                <div key={key}>
                  <label className="text-[10px] text-slate-400 font-bold block mb-1">{label}</label>
                  <input type="number" min={0} value={localSettings.weights[key]} onChange={(e) => handleChange('weights', null, key, e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                </div>
              ))}
            </div>
            {invalid && <p className="text-xs font-bold text-rose-600 mt-2">{invalid}</p>}
          </div>

          {/* Attendance Settings */}
          <div>
            <h3 className="font-bold text-slate-700 mb-4 flex items-center gap-2">
              <CalendarCheck size={18} className="text-emerald-500" />
              출석 점수 설정
            </h3>
            <div className="space-y-4">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <p className="text-xs font-bold text-slate-500 mb-3">스페셜 출석 (가산점)</p>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">출석</label>
                    <input type="number" step="0.5" value={localSettings.attendance.special.present} onChange={(e) => handleChange('attendance', 'special', 'present', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">지각</label>
                    <input type="number" step="0.5" value={localSettings.attendance.special.late} onChange={(e) => handleChange('attendance', 'special', 'late', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">결석</label>
                    <input type="number" step="0.5" value={localSettings.attendance.special.absent} onChange={(e) => handleChange('attendance', 'special', 'absent', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                </div>
              </div>
              
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <p className="text-xs font-bold text-slate-500 mb-3">기능 출석</p>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">출석</label>
                    <input type="number" step="0.5" value={localSettings.attendance.functional.present} onChange={(e) => handleChange('attendance', 'functional', 'present', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">지각</label>
                    <input type="number" step="0.5" value={localSettings.attendance.functional.late} onChange={(e) => handleChange('attendance', 'functional', 'late', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">결석</label>
                    <input type="number" step="0.5" value={localSettings.attendance.functional.absent} onChange={(e) => handleChange('attendance', 'functional', 'absent', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Assignment Settings */}
          <div>
            <h3 className="font-bold text-slate-700 mb-4 flex items-center gap-2">
              <FileSignature size={18} className="text-blue-500" />
              과제 점수 설정
            </h3>
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="text-[10px] text-slate-400 font-bold block mb-1">제출완료</label>
                  <input type="number" step="0.5" value={localSettings.assignment.submitted} onChange={(e) => handleChange('assignment', null, 'submitted', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 font-bold block mb-1">지각제출</label>
                  <input type="number" step="0.5" value={localSettings.assignment.late} onChange={(e) => handleChange('assignment', null, 'late', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 font-bold block mb-1">미제출</label>
                  <input type="number" step="0.5" value={localSettings.assignment.missing} onChange={(e) => handleChange('assignment', null, 'missing', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="p-6 border-t border-slate-100 bg-slate-50 flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-50 transition-colors">
            취소
          </button>
          <button onClick={() => onSave(localSettings)} disabled={!!invalid} className="disabled:opacity-50 flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 shadow-lg shadow-blue-200 transition-all">
            저장
          </button>
        </div>
      </div>
    </div>
  );
};

const AttendanceEditModal = ({ isOpen, onClose, student, manualScore, onSaveRecord, onSaveScore }: any) => {
  const [date, setDate] = useState(localDate());
  const [type, setType] = useState<AttendanceType>(AttendanceType.FUNCTIONAL);
  const [status, setStatus] = useState<AttendanceStatus>(AttendanceStatus.PRESENT);
  const [isAddingRecord, setIsAddingRecord] = useState(false);

  const [funcScore, setFuncScore] = useState(manualScore?.attendanceScore || 0);
  const [specScore, setSpecScore] = useState(manualScore?.specialScore || 0);

  useEffect(() => {
    if (isOpen) {
      setFuncScore(manualScore?.attendanceScore || 0);
      setSpecScore(manualScore?.specialScore || 0);
      setIsAddingRecord(false);
    }
  }, [isOpen, manualScore]);

  if (!isOpen || !student) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center">
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <CalendarCheck size={24} className="text-emerald-500" />
            출석 및 점수 관리
          </h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-50 transition-colors">
            <Plus size={24} className="rotate-45" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[70vh] overflow-y-auto">
          {/* Student Info */}
          <div className="px-4 py-3 bg-slate-50 rounded-xl border border-slate-100 font-bold text-slate-700 text-center">
            {student.studentName} ({student.studentId})
          </div>

          {/* Add Attendance Record */}
          <div className="space-y-4 bg-white border border-slate-200 p-4 rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={isAddingRecord} onChange={(e) => setIsAddingRecord(e.target.checked)} className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500" />
                <span className="font-bold text-slate-700 text-sm">출석 기록 추가·수정하기</span>
              </label>
            </div>
            
            {isAddingRecord && (
              <div className="grid grid-cols-2 gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">날짜</label>
                  <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">출석 구분</label>
                  <select value={type} onChange={(e) => setType(e.target.value as AttendanceType)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none">
                    <option value={AttendanceType.FUNCTIONAL}>기능 출석</option>
                    <option value={AttendanceType.SPECIAL}>스페셜 출석</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">상태</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value as AttendanceStatus)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none">
                    <option value={AttendanceStatus.PRESENT}>출석</option>
                    <option value={AttendanceStatus.LATE}>지각</option>
                    <option value={AttendanceStatus.ABSENT}>결석</option>
                    <option value={AttendanceStatus.EXCUSED}>공결 (계산 제외)</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Manual Score Adjustment */}
          <div className="space-y-4 bg-white border border-slate-200 p-4 rounded-2xl">
            <h3 className="font-bold text-slate-700 text-sm border-b border-slate-100 pb-2">점수 직접 조정 (자동 점수에 더하기)</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">출석 점수 조정</label>
                <input type="number" step="0.5" value={funcScore} onChange={(e) => setFuncScore(Number(e.target.value))} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">가산점 조정</label>
                <input type="number" step="0.5" value={specScore} onChange={(e) => setSpecScore(Number(e.target.value))} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-slate-100 bg-slate-50 flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-50 transition-colors">취소</button>
          <button onClick={() => {
            if (isAddingRecord) {
              onSaveRecord(student.studentId, status, type, date);
            }
            onSaveScore(student.studentId, { attendanceScore: funcScore, specialScore: specScore });
            onClose();
          }} className="flex-1 py-3 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-700 shadow-lg shadow-emerald-200 transition-all">
            모두 저장
          </button>
        </div>
      </div>
    </div>
  );
};

const AssignmentEditModal = ({ isOpen, onClose, student, assignment, onSave, onDelete, scoreRule }: any) => {
  const scoreFor = (st: string) => st === '제출완료' ? scoreRule.submitted : st === '지각제출' ? scoreRule.late : scoreRule.missing;
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('제출완료');
  const [score, setScore] = useState(scoreRule.submitted);
  const [fileUrl, setFileUrl] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTitle(assignment?.title || '');
      setStatus(assignment?.status || '제출완료');
      setScore(assignment?.score ?? scoreRule.submitted);
      setFileUrl(assignment?.fileUrl || '');
    }
  }, [isOpen, assignment]);

  if (!isOpen || !student) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="p-6 border-b border-slate-100 flex justify-between items-center">
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <FileSignature size={24} className="text-blue-500" />
            {assignment ? '과제 수정' : '새 과제 등록'}
          </h2>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-50 transition-colors">
            <Plus size={24} className="rotate-45" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="text-xs font-bold text-slate-500 block mb-2">수강생</label>
            <div className="px-4 py-3 bg-slate-50 rounded-xl border border-slate-100 font-bold text-slate-700">
              {student.studentName} ({student.studentId})
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-500 block mb-2">과제명</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="과제명을 입력하세요" className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-slate-500 block mb-2">상태</label>
              <select value={status} onChange={(e) => { setStatus(e.target.value); setScore(scoreFor(e.target.value)); }} className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none">
                <option value="제출완료">제출완료</option>
                <option value="지각제출">지각제출</option>
                <option value="미제출">미제출</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500 block mb-2">점수 (만점 {scoreRule.submitted})</label>
              <input type="number" value={score} onChange={(e) => setScore(Number(e.target.value))} className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-500 block mb-2">파일 링크 (선택)</label>
            <input type="text" value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} placeholder="https://..." className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
        </div>
        <div className="p-6 border-t border-slate-100 bg-slate-50 flex gap-3">
          {assignment && (
            <button onClick={() => {
              if (!window.confirm(`'${assignment.title}' 과제를 삭제할까요?`)) return;
              onDelete(assignment);
              onClose();
            }} className="px-4 py-3 bg-white border border-rose-200 text-rose-600 rounded-xl font-bold hover:bg-rose-50 transition-colors">삭제</button>
          )}
          <button onClick={onClose} className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-50 transition-colors">취소</button>
          <button onClick={() => {
            if (!title) return alert('과제명을 입력해주세요.');
            onSave({
              id: assignment?.id,
              studentId: student.studentId,
              studentName: student.studentName,
              title,
              score,
              status,
              fileUrl,
              submittedAt: assignment?.submittedAt || new Date().toISOString()
            });
            onClose();
          }} className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 shadow-lg shadow-blue-200 transition-all">저장</button>
        </div>
      </div>
    </div>
  );
};

export default Admissions;
