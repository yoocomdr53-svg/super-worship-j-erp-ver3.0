
import React, { useState, useEffect } from 'react';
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
  const [scoreSettings, setScoreSettings] = useState({
    attendance: {
      special: { present: 5, late: 2, absent: 0 },
      functional: { present: 10, late: 5, absent: 0 }
    },
    assignment: {
      submitted: 20,
      late: 10,
      missing: 0
    }
  });

  useEffect(() => {
    const savedSettings = localStorage.getItem('scoreSettings');
    if (savedSettings) {
      try {
        setScoreSettings(JSON.parse(savedSettings));
      } catch (e) {}
    }
  }, []);

  const handleSaveSettings = (newSettings: any) => {
    setScoreSettings(newSettings);
    localStorage.setItem('scoreSettings', JSON.stringify(newSettings));
    setShowSettingsModal(false);
  };

  const fetchData = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();
    
    if (isConnected) {
      try {
        const result = await sheetService.fetchMultiple([
          'Registrations', 
          'Admissions', 
          'Materials'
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

  useAutoRefresh(fetchData, ['Registrations', 'Admissions', 'Materials']);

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
  const handleAttendanceChange = async (studentId: string, status: string, type: string, date: string = new Date().toISOString().split('T')[0]) => {
    const student = admissions.find(a => a.studentId === studentId);
    if (!student) return;

    const statusStr = status === 'PRESENT' ? '출석' : status === 'LATE' ? '지각' : status === 'ABSENT' ? '결석' : status;

    const record: AttendanceRecord = {
      id: `ATT-${Date.now()}`,
      studentId: studentId,
      studentName: student.studentName,
      date: date,
      status: status as AttendanceStatus,
      type: type as AttendanceType,
      reason: ''
    };

    setAttendanceRecords(prev => {
      const existingIndex = prev.findIndex(r => r.studentId === studentId && r.date === date && r.type === type);
      if (existingIndex >= 0) {
        const newRecords = [...prev];
        newRecords[existingIndex] = record;
        return newRecords;
      }
      return [...prev, record];
    });
  };

  // --- Assignment Logic ---
  const handleAssignmentUpdate = async (assignment: Partial<Assignment>) => {
    setAssignments(prev => {
      if (assignment.id) {
        return prev.map(a => a.id === assignment.id ? { ...a, ...assignment } : a);
      } else {
        return [...prev, { ...assignment, id: `ASG-${Date.now()}` } as Assignment];
      }
    });
  };

  // --- Score Logic ---
  const calculateGrade = (score: number) => {
    if (score >= 90) return 'A';
    if (score >= 80) return 'B';
    if (score >= 70) return 'C';
    if (score >= 60) return 'D';
    return 'F';
  };

  const handleScoreUpdate = async (studentId: string, data: Partial<ScoreRecord>) => {
    const student = admissions.find(a => a.studentId === studentId);
    if (!student) return;

    setScores(prev => {
      const existingIndex = prev.findIndex(s => s.studentId === studentId);
      const existing = existingIndex >= 0 ? prev[existingIndex] : {
        id: `SCR-${Date.now()}`,
        studentId,
        studentName: student.studentName,
        attendanceScore: 0,
        assignmentScore: 0,
        specialScore: 0,
        totalScore: 0,
        grade: 'F',
        updatedAt: new Date().toISOString()
      };

      const updated = { ...existing, ...data };
      const total = (updated.attendanceScore * 0.3) + (updated.assignmentScore * 0.7) + updated.specialScore;
      
      const newRecord = {
        ...updated,
        totalScore: Math.min(100, total),
        grade: calculateGrade(total),
        updatedAt: new Date().toISOString()
      };

      if (existingIndex >= 0) {
        const newScores = [...prev];
        newScores[existingIndex] = newRecord;
        return newScores;
      }
      return [...prev, newRecord];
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
      csvContent += "수강생명,ID,스페셜출석점수,기능출석점수,총출석점수\n";
      filteredAdmissions.forEach(student => {
        const studentRecords = attendanceRecords.filter(r => r.studentId === student.studentId);
        const manualScore = scores.find(s => s.studentId === student.studentId) || { attendanceScore: 0, specialScore: 0 };
        let autoSpecialScore = 0;
        let autoFunctionalScore = 0;
        studentRecords.forEach(record => {
          if (record.type === AttendanceType.SPECIAL) {
            if (record.status === AttendanceStatus.PRESENT) autoSpecialScore += scoreSettings.attendance.special.present;
            else if (record.status === AttendanceStatus.LATE) autoSpecialScore += scoreSettings.attendance.special.late;
            else if (record.status === AttendanceStatus.ABSENT) autoSpecialScore += scoreSettings.attendance.special.absent;
          } else {
            if (record.status === AttendanceStatus.PRESENT) autoFunctionalScore += scoreSettings.attendance.functional.present;
            else if (record.status === AttendanceStatus.LATE) autoFunctionalScore += scoreSettings.attendance.functional.late;
            else if (record.status === AttendanceStatus.ABSENT) autoFunctionalScore += scoreSettings.attendance.functional.absent;
          }
        });
        const finalSpecialScore = autoSpecialScore + (manualScore.specialScore || 0);
        const finalFunctionalScore = autoFunctionalScore + (manualScore.attendanceScore || 0);
        csvContent += `${student.studentName},${student.studentId},${finalSpecialScore},${finalFunctionalScore},${finalSpecialScore + finalFunctionalScore}\n`;
      });
    } else if (activeTab === 'assignments') {
      filename = "과제_관리_데이터.csv";
      csvContent += "수강생명,ID,누적과제점수\n";
      filteredAdmissions.forEach(student => {
        const studentAssignments = assignments.filter(a => a.studentId === student.studentId);
        let cumulativeScore = 0;
        studentAssignments.forEach(assignment => {
          cumulativeScore += Number(assignment.score || 0);
        });
        csvContent += `${student.studentName},${student.studentId},${cumulativeScore}\n`;
      });
    } else if (activeTab === 'scores') {
      filename = "성적_관리_데이터.csv";
      csvContent += "순위,수강생명,ID,기능출석누적,과제누적,스페셜출석누적,총점,등급\n";
      
      const calculateGrade = (score: number) => {
        if (score >= 90) return 'A';
        if (score >= 80) return 'B';
        if (score >= 70) return 'C';
        if (score >= 60) return 'D';
        return 'F';
      };

      const studentScoresList = filteredAdmissions.map(student => {
        let autoAttendanceScore = 0;
        let autoSpecialScore = 0;
        let autoAssignmentScore = 0;

        const studentRecords = attendanceRecords.filter(r => r.studentId === student.studentId);
        studentRecords.forEach(record => {
          if (record.type === AttendanceType.SPECIAL) {
            if (record.status === AttendanceStatus.PRESENT) autoSpecialScore += scoreSettings.attendance.special.present;
            else if (record.status === AttendanceStatus.LATE) autoSpecialScore += scoreSettings.attendance.special.late;
            else if (record.status === AttendanceStatus.ABSENT) autoSpecialScore += scoreSettings.attendance.special.absent;
          } else {
            if (record.status === AttendanceStatus.PRESENT) autoAttendanceScore += scoreSettings.attendance.functional.present;
            else if (record.status === AttendanceStatus.LATE) autoAttendanceScore += scoreSettings.attendance.functional.late;
            else if (record.status === AttendanceStatus.ABSENT) autoAttendanceScore += scoreSettings.attendance.functional.absent;
          }
        });

        const studentAssignments = assignments.filter(a => a.studentId === student.studentId);
        studentAssignments.forEach(assignment => {
          autoAssignmentScore += Number(assignment.score || 0);
        });

        const manualScore = scores.find(s => s.studentId === student.studentId) || {
          attendanceScore: 0,
          assignmentScore: 0,
          specialScore: 0
        };

        const finalAttendanceScore = autoAttendanceScore + (manualScore.attendanceScore || 0);
        const finalAssignmentScore = autoAssignmentScore + (manualScore.assignmentScore || 0);
        const finalSpecialScore = autoSpecialScore + (manualScore.specialScore || 0);
        const totalScore = finalAttendanceScore + finalSpecialScore + finalAssignmentScore;

        return { ...student, finalAttendanceScore, finalAssignmentScore, finalSpecialScore, totalScore };
      });

      const sortedStudents = [...studentScoresList].sort((a, b) => b.totalScore - a.totalScore);
      let currentRank = 1;
      let previousScore = -1;

      sortedStudents.forEach((student, index) => {
        if (student.totalScore !== previousScore) {
          currentRank = index + 1;
          previousScore = student.totalScore;
        }
        const grade = calculateGrade(student.totalScore);
        csvContent += `${currentRank},${student.studentName},${student.studentId},${student.finalAttendanceScore},${student.finalAssignmentScore},${student.finalSpecialScore},${student.totalScore},${grade}\n`;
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
              students={filteredAdmissions}
              records={attendanceRecords}
              scores={scores}
              scoreSettings={scoreSettings}
              processingId={processingId}
              viewMode={viewMode}
              onUpdate={handleAttendanceChange}
              onOpenModal={(student: any, manualScore: any) => setAttendanceModal({ isOpen: true, student, manualScore })}
            />
          )}
          {activeTab === 'assignments' && (
            <AssignmentsView 
              students={filteredAdmissions}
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
              students={filteredAdmissions}
              scores={scores}
              attendanceRecords={attendanceRecords}
              assignments={assignments}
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
          onSaveRecord={(studentId: string, status: string, type: string, date: string) => {
            handleAttendanceChange(studentId, status, type);
          }}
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
          defaultScore={scoreSettings.assignment.submitted}
          onSave={handleAssignmentUpdate}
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

const AttendanceView = ({ students, records, scores, scoreSettings, processingId, onUpdate, onOpenModal, viewMode }: any) => {
  const today = new Date().toISOString().split('T')[0];

  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {students.map((student: any) => {
          const studentRecords = records.filter((r: any) => r.studentId === student.studentId);
          const manualScore = scores.find((s: any) => s.studentId === student.studentId) || { attendanceScore: 0, specialScore: 0 };
          
          let autoSpecialScore = 0;
          let autoFunctionalScore = 0;
          let todaySpecialStatus = '-';
          let todayFunctionalStatus = '-';

          const todaySpecial = studentRecords.find((r: any) => r.type === AttendanceType.SPECIAL && r.date === today);
          if (todaySpecial) {
            todaySpecialStatus = todaySpecial.status === AttendanceStatus.PRESENT ? '출석' : todaySpecial.status === AttendanceStatus.LATE ? '지각' : '결석';
          }

          const todayFunctional = studentRecords.find((r: any) => r.type === AttendanceType.FUNCTIONAL && r.date === today);
          if (todayFunctional) {
            todayFunctionalStatus = todayFunctional.status === AttendanceStatus.PRESENT ? '출석' : todayFunctional.status === AttendanceStatus.LATE ? '지각' : '결석';
          }

          studentRecords.forEach((record: any) => {
            if (record.type === AttendanceType.SPECIAL) {
              if (record.status === AttendanceStatus.PRESENT) autoSpecialScore += scoreSettings.attendance.special.present;
              else if (record.status === AttendanceStatus.LATE) autoSpecialScore += scoreSettings.attendance.special.late;
              else if (record.status === AttendanceStatus.ABSENT) autoSpecialScore += scoreSettings.attendance.special.absent;
            } else {
              if (record.status === AttendanceStatus.PRESENT) autoFunctionalScore += scoreSettings.attendance.functional.present;
              else if (record.status === AttendanceStatus.LATE) autoFunctionalScore += scoreSettings.attendance.functional.late;
              else if (record.status === AttendanceStatus.ABSENT) autoFunctionalScore += scoreSettings.attendance.functional.absent;
            }
          });

          const finalSpecialScore = autoSpecialScore + (manualScore.specialScore || 0);
          const finalFunctionalScore = autoFunctionalScore + (manualScore.attendanceScore || 0);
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
                  <p className="text-[9px] font-bold text-slate-400 uppercase mb-3">누적 합계</p>
                  <div className="flex flex-col gap-2 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">스페셜 점수</span>
                      <span className="font-mono font-bold text-indigo-600">{finalSpecialScore} pts</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-500">기능 점수</span>
                      <span className="font-mono font-bold text-emerald-600">{finalFunctionalScore} pts</span>
                    </div>
                    <div className="border-t border-slate-200 mt-1 pt-2 flex items-center justify-between">
                      <span className="font-black text-slate-700">총 누적</span>
                      <span className="font-black text-slate-800 text-sm">{finalSpecialScore + finalFunctionalScore} pts</span>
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
              <th className="px-8 py-5 text-center">누적 합계</th>
              <th className="px-8 py-5 text-center">관리</th>
            </tr>
          </thead>
        <tbody className="divide-y divide-slate-50">
          {students.map((student: any) => {
            const studentRecords = records.filter((r: any) => r.studentId === student.studentId);
            const manualScore = scores.find((s: any) => s.studentId === student.studentId) || { attendanceScore: 0, specialScore: 0 };
            
            // Calculate scores
            let autoSpecialScore = 0;
            let autoFunctionalScore = 0;

            let todaySpecialStatus = '-';
            let todayFunctionalStatus = '-';

            const todaySpecial = studentRecords.find((r: any) => r.type === AttendanceType.SPECIAL && r.date === today);
            if (todaySpecial) {
              todaySpecialStatus = todaySpecial.status === AttendanceStatus.PRESENT ? '출석' : todaySpecial.status === AttendanceStatus.LATE ? '지각' : '결석';
            }

            const todayFunctional = studentRecords.find((r: any) => r.type === AttendanceType.FUNCTIONAL && r.date === today);
            if (todayFunctional) {
              todayFunctionalStatus = todayFunctional.status === AttendanceStatus.PRESENT ? '출석' : todayFunctional.status === AttendanceStatus.LATE ? '지각' : '결석';
            }

            studentRecords.forEach((record: any) => {
              if (record.type === AttendanceType.SPECIAL) {
                if (record.status === AttendanceStatus.PRESENT) autoSpecialScore += scoreSettings.attendance.special.present;
                else if (record.status === AttendanceStatus.LATE) autoSpecialScore += scoreSettings.attendance.special.late;
                else if (record.status === AttendanceStatus.ABSENT) autoSpecialScore += scoreSettings.attendance.special.absent;
              } else {
                if (record.status === AttendanceStatus.PRESENT) autoFunctionalScore += scoreSettings.attendance.functional.present;
                else if (record.status === AttendanceStatus.LATE) autoFunctionalScore += scoreSettings.attendance.functional.late;
                else if (record.status === AttendanceStatus.ABSENT) autoFunctionalScore += scoreSettings.attendance.functional.absent;
              }
            });

            const finalSpecialScore = autoSpecialScore + (manualScore.specialScore || 0);
            const finalFunctionalScore = autoFunctionalScore + (manualScore.attendanceScore || 0);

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
                      <span className="font-bold text-slate-500">스페셜 점수</span>
                      <span className="font-mono font-bold text-indigo-600">{finalSpecialScore} pts</span>
                    </div>
                    <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-lg">
                      <span className="font-bold text-slate-500">기능 점수</span>
                      <span className="font-mono font-bold text-emerald-600">{finalFunctionalScore} pts</span>
                    </div>
                    <div className="text-right font-black text-slate-700 mt-1 text-xs">
                      총 누적: {finalSpecialScore + finalFunctionalScore} pts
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

const AssignmentsView = ({ students, assignments, scoreSettings, processingId, onUpdate, onOpenModal, viewMode }: any) => {
  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {students.map((student: any) => {
          const studentAssignments = assignments.filter((a: any) => a.studentId === student.studentId);
          const latestAssignment = studentAssignments[studentAssignments.length - 1];
          
          let cumulativeScore = 0;
          studentAssignments.forEach((assignment: any) => {
            cumulativeScore += Number(assignment.score || 0);
          });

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
                  onClick={() => onOpenModal(student, latestAssignment)}
                  disabled={isProcessing}
                  className="p-2 bg-slate-50 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
                >
                  {isProcessing ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                </button>
              </div>

              <div className="space-y-4">
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  <p className="text-[9px] font-bold text-slate-400 uppercase mb-3">최근 과제</p>
                  {latestAssignment ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-700 text-sm truncate max-w-[150px]">{latestAssignment.title}</span>
                        <span className={`text-[10px] font-black px-2 py-1 rounded-md ${
                          latestAssignment.status === '제출완료' ? 'bg-emerald-100 text-emerald-700' :
                          latestAssignment.status === '지각제출' ? 'bg-amber-100 text-amber-700' :
                          'bg-rose-100 text-rose-700'
                        }`}>
                          {latestAssignment.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-xs text-slate-500">점수</span>
                        <span className="font-mono font-bold text-blue-600">{latestAssignment.score || 0} pts</span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400 text-center py-2">제출된 과제가 없습니다</p>
                  )}
                </div>

                <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">누적 합계</span>
                  <span className="text-xl font-black text-blue-600">{cumulativeScore} pts</span>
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
              <th className="px-6 py-5 text-center">누적 합계</th>
              <th className="px-8 py-5 text-center">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {students.map((student: any) => {
              const studentAssignments = assignments.filter((a: any) => a.studentId === student.studentId);
              const lastAsg = studentAssignments[studentAssignments.length - 1];
              const isSubmitted = lastAsg?.status === '제출완료';
              const isProcessing = processingId === `ASG-${student.studentId}`;
              
              // Calculate cumulative score
              let cumulativeScore = 0;
              studentAssignments.forEach((asg: any) => {
                cumulativeScore += Number(asg.score || 0);
              });
              
              return (
                <tr key={student.studentId} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-8 py-5">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                        {student.studentName[0]}
                      </div>
                      <div>
                        <p className="font-bold text-slate-800">{student.studentName}</p>
                        <p className="text-[10px] text-slate-400">Assignments: {studentAssignments.length}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-5">
                    <p className="text-sm font-medium text-slate-600">{lastAsg?.title || '기본 과제'}</p>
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
                        const newScore = isSubmitted ? 0 : (scoreSettings?.assignment?.submitted || 20);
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
                      disabled={isProcessing}
                      className={`p-2 rounded-lg transition-all ${isSubmitted ? 'text-blue-600' : 'text-slate-200'}`}
                    >
                      {isProcessing ? <Loader2 size={24} className="animate-spin" /> : <CheckCircle size={24} />}
                    </button>
                  </td>
                  <td className="px-6 py-5 text-center">
                    <div className="flex flex-col items-center gap-1">
                      <span className="font-mono font-bold text-blue-600">{cumulativeScore} <span className="text-[10px] text-slate-400 font-sans">pts</span></span>
                      <span className="text-[10px] text-slate-400">최근: {lastAsg?.score || 0} pts</span>
                    </div>
                  </td>
                  <td className="px-8 py-5 text-center">
                    <button 
                      onClick={() => onOpenModal(student, lastAsg)}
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
        className={`w-14 px-1.5 py-1 text-xs font-bold text-center border rounded-lg focus:outline-none focus:ring-2 transition-all ${colorClass}`}
        value={localValue}
        onChange={(e) => setLocalValue(Number(e.target.value))}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
};

const ScoresView = ({ students, scores, attendanceRecords, assignments, scoreSettings, processingId, onUpdate, viewMode }: any) => {
  const calculateGrade = (score: number) => {
    if (score >= 90) return 'A';
    if (score >= 80) return 'B';
    if (score >= 70) return 'C';
    if (score >= 60) return 'D';
    return 'F';
  };

  // Calculate all student scores first to determine rankings
  const studentScoresList = students.map((student: any) => {
    let autoAttendanceScore = 0;
    let autoSpecialScore = 0;
    let autoAssignmentScore = 0;

    const studentRecords = attendanceRecords.filter((r: any) => r.studentId === student.studentId);
    studentRecords.forEach((record: any) => {
      if (record.type === 'SPECIAL') {
        if (record.status === 'PRESENT') autoSpecialScore += scoreSettings.attendance.special.present;
        else if (record.status === 'LATE') autoSpecialScore += scoreSettings.attendance.special.late;
        else if (record.status === 'ABSENT') autoSpecialScore += scoreSettings.attendance.special.absent;
      } else {
        if (record.status === 'PRESENT') autoAttendanceScore += scoreSettings.attendance.functional.present;
        else if (record.status === 'LATE') autoAttendanceScore += scoreSettings.attendance.functional.late;
        else if (record.status === 'ABSENT') autoAttendanceScore += scoreSettings.attendance.functional.absent;
      }
    });

    const studentAssignments = assignments.filter((a: any) => a.studentId === student.studentId);
    studentAssignments.forEach((assignment: any) => {
      autoAssignmentScore += Number(assignment.score || 0);
    });

    const manualScore = scores.find((s: any) => s.studentId === student.studentId) || {
      attendanceScore: 0,
      assignmentScore: 0,
      specialScore: 0
    };

    const finalAttendanceScore = autoAttendanceScore + (manualScore.attendanceScore || 0);
    const finalAssignmentScore = autoAssignmentScore + (manualScore.assignmentScore || 0);
    const finalSpecialScore = autoSpecialScore + (manualScore.specialScore || 0);

    // Total score is sum of functional attendance, special attendance, and assignments
    const totalScore = finalAttendanceScore + finalSpecialScore + finalAssignmentScore;

    return {
      ...student,
      finalAttendanceScore,
      finalAssignmentScore,
      finalSpecialScore,
      totalScore,
      manualScore,
      autoAttendanceScore,
      autoAssignmentScore,
      autoSpecialScore
    };
  });

  // Sort by total score descending to assign ranks
  const sortedStudents = [...studentScoresList].sort((a, b) => b.totalScore - a.totalScore);
  
  // Assign ranks (handling ties)
  let currentRank = 1;
  let previousScore = -1;
  let studentsAtCurrentRank = 0;

  const rankedStudents = sortedStudents.map((student, index) => {
    if (student.totalScore !== previousScore) {
      currentRank = index + 1;
      previousScore = student.totalScore;
    }
    return { ...student, rank: currentRank };
  });

  if (viewMode === 'grid') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {rankedStudents.map((student: any) => {
          const grade = calculateGrade(student.totalScore);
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
                    <p className="text-[10px] font-mono font-bold text-slate-400">GRADE: {grade}</p>
                  </div>
                </div>
                <div className="text-center">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Total</p>
                  <p className="text-3xl font-black text-blue-600 leading-none">{student.totalScore}</p>
                </div>
              </div>

              <div className="space-y-3 relative z-10">
                <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-100 flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-bold text-emerald-500 uppercase">기능 출석 누적</p>
                    <p className="font-black text-emerald-700">{student.finalAttendanceScore} pts</p>
                  </div>
                  <ScoreInput 
                    label="수동 가산점"
                    value={student.manualScore.attendanceScore || 0} 
                    onChange={(val) => onUpdate(student.studentId, { attendanceScore: val })} 
                    colorClass="bg-white border-emerald-200 text-emerald-700 focus:ring-emerald-400" 
                  />
                </div>

                <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-bold text-blue-500 uppercase">과제 누적</p>
                    <p className="font-black text-blue-700">{student.finalAssignmentScore} pts</p>
                  </div>
                  <ScoreInput 
                    label="수동 가산점"
                    value={student.manualScore.assignmentScore || 0} 
                    onChange={(val) => onUpdate(student.studentId, { assignmentScore: val })} 
                    colorClass="bg-white border-blue-200 text-blue-700 focus:ring-blue-400" 
                  />
                </div>

                <div className="bg-indigo-50 p-4 rounded-2xl border border-indigo-100 flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-bold text-indigo-400 uppercase">스페셜 출석 누적</p>
                    <p className="font-black text-indigo-700">{student.finalSpecialScore} pts</p>
                  </div>
                  <ScoreInput 
                    label="수동 가산점"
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
              <th className="px-6 py-5 text-center">기능 출석 누적</th>
              <th className="px-6 py-5 text-center">과제 누적</th>
              <th className="px-6 py-5 text-center">스페셜 출석 누적</th>
              <th className="px-6 py-5 text-center">총점</th>
              <th className="px-6 py-5 text-center">등급</th>
            </tr>
          </thead>
        <tbody className="divide-y divide-slate-50">
          {rankedStudents.map((student: any) => {
            const grade = calculateGrade(student.totalScore);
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
                    <span className="font-mono font-bold text-emerald-600">{student.finalAttendanceScore} <span className="text-[10px] text-emerald-400 font-sans">pts</span></span>
                    <ScoreInput 
                      label="수동"
                      value={student.manualScore.attendanceScore || 0} 
                      onChange={(val) => onUpdate(student.studentId, { attendanceScore: val })} 
                      colorClass="bg-slate-50 border-slate-200 text-slate-700 focus:ring-emerald-400 focus:bg-white" 
                    />
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="font-mono font-bold text-blue-600">{student.finalAssignmentScore} <span className="text-[10px] text-blue-400 font-sans">pts</span></span>
                    <ScoreInput 
                      label="수동"
                      value={student.manualScore.assignmentScore || 0} 
                      onChange={(val) => onUpdate(student.studentId, { assignmentScore: val })} 
                      colorClass="bg-slate-50 border-slate-200 text-slate-700 focus:ring-blue-400 focus:bg-white" 
                    />
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <div className="flex flex-col items-center gap-1.5">
                    <span className="font-mono font-bold text-indigo-600">{student.finalSpecialScore} <span className="text-[10px] text-indigo-400 font-sans">pts</span></span>
                    <ScoreInput 
                      label="수동"
                      value={student.manualScore.specialScore || 0} 
                      onChange={(val) => onUpdate(student.studentId, { specialScore: val })} 
                      colorClass="bg-slate-50 border-slate-200 text-slate-700 focus:ring-indigo-400 focus:bg-white" 
                    />
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <span className="text-lg font-black text-blue-600">{student.totalScore}</span>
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
  const [localSettings, setLocalSettings] = useState(settings);

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  if (!isOpen) return null;

  const handleChange = (category: string, subcategory: string | null, field: string, value: string) => {
    const numValue = Number(value);
    if (isNaN(numValue)) return;

    setLocalSettings((prev: any) => {
      const next = { ...prev };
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
                    <input type="number" value={localSettings.attendance.special.present} onChange={(e) => handleChange('attendance', 'special', 'present', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">지각</label>
                    <input type="number" value={localSettings.attendance.special.late} onChange={(e) => handleChange('attendance', 'special', 'late', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">결석</label>
                    <input type="number" value={localSettings.attendance.special.absent} onChange={(e) => handleChange('attendance', 'special', 'absent', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                </div>
              </div>
              
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <p className="text-xs font-bold text-slate-500 mb-3">기능 출석</p>
                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">출석</label>
                    <input type="number" value={localSettings.attendance.functional.present} onChange={(e) => handleChange('attendance', 'functional', 'present', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">지각</label>
                    <input type="number" value={localSettings.attendance.functional.late} onChange={(e) => handleChange('attendance', 'functional', 'late', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 font-bold block mb-1">결석</label>
                    <input type="number" value={localSettings.attendance.functional.absent} onChange={(e) => handleChange('attendance', 'functional', 'absent', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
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
                  <input type="number" value={localSettings.assignment.submitted} onChange={(e) => handleChange('assignment', null, 'submitted', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 font-bold block mb-1">지각제출</label>
                  <input type="number" value={localSettings.assignment.late} onChange={(e) => handleChange('assignment', null, 'late', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                </div>
                <div>
                  <label className="text-[10px] text-slate-400 font-bold block mb-1">미제출</label>
                  <input type="number" value={localSettings.assignment.missing} onChange={(e) => handleChange('assignment', null, 'missing', e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
                </div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="p-6 border-t border-slate-100 bg-slate-50 flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold hover:bg-slate-50 transition-colors">
            취소
          </button>
          <button onClick={() => onSave(localSettings)} className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 shadow-lg shadow-blue-200 transition-all">
            저장
          </button>
        </div>
      </div>
    </div>
  );
};

const AttendanceEditModal = ({ isOpen, onClose, student, manualScore, onSaveRecord, onSaveScore }: any) => {
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [type, setType] = useState('FUNCTIONAL');
  const [status, setStatus] = useState('PRESENT');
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
                <span className="font-bold text-slate-700 text-sm">출석 기록 추가하기</span>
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
                  <select value={type} onChange={(e) => setType(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none">
                    <option value="FUNCTIONAL">기능 출석</option>
                    <option value="SPECIAL">스페셜 출석</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">상태</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none">
                    <option value="PRESENT">출석</option>
                    <option value="LATE">지각</option>
                    <option value="ABSENT">결석</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Manual Score Adjustment */}
          <div className="space-y-4 bg-white border border-slate-200 p-4 rounded-2xl">
            <h3 className="font-bold text-slate-700 text-sm border-b border-slate-100 pb-2">수동 점수 조정 (추가 점수)</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">기능 출석 추가 점수</label>
                <input type="number" value={funcScore} onChange={(e) => setFuncScore(Number(e.target.value))} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">스페셜 출석 추가 점수</label>
                <input type="number" value={specScore} onChange={(e) => setSpecScore(Number(e.target.value))} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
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

const AssignmentEditModal = ({ isOpen, onClose, student, assignment, onSave, defaultScore }: any) => {
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState('제출완료');
  const [score, setScore] = useState(defaultScore);
  const [fileUrl, setFileUrl] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTitle(assignment?.title || '');
      setStatus(assignment?.status || '제출완료');
      setScore(assignment?.score || defaultScore);
      setFileUrl(assignment?.fileUrl || '');
    }
  }, [isOpen, assignment, defaultScore]);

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
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none">
                <option value="제출완료">제출완료</option>
                <option value="지각제출">지각제출</option>
                <option value="미제출">미제출</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500 block mb-2">점수</label>
              <input type="number" value={score} onChange={(e) => setScore(Number(e.target.value))} className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-500 block mb-2">파일 링크 (선택)</label>
            <input type="text" value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} placeholder="https://..." className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none" />
          </div>
        </div>
        <div className="p-6 border-t border-slate-100 bg-slate-50 flex gap-3">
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
