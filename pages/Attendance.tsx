
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Search, ChevronLeft, ChevronRight, UserCheck, AlertCircle, Clock, CheckCircle2, QrCode, Settings, Save, X, Camera, Scan, Trash2, RefreshCw, Square, CheckSquare, Printer, Download, Users, Keyboard, CalendarClock } from 'lucide-react';
import jsQR from 'jsqr';
import { io } from '../socketClient';
import * as XLSX from 'xlsx';
import { MOCK_STUDENTS, MOCK_CLASSES } from '../constants';
import { AttendanceStatus, AttendanceType, AttendanceRecord, ClassTimeConfig, Student } from '../types';
import { sheetService } from '../sheetService';
import LoadingBar from '../components/LoadingBar';
import { Dialog } from '../components/Dialog';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { KeypadAttendanceResult } from '../components/KeypadKiosk';
import { syncAttendanceConfig, saveAttendanceConfig, isStillLate } from '../attendanceConfig';

const Attendance: React.FC = () => {
  const [selectedClass, setSelectedClass] = useState(MOCK_CLASSES[0].id);
  const [date, setDate] = useState(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const [currentType, setCurrentType] = useState<AttendanceType>(AttendanceType.SPECIAL);
  
  // Students State
  const [students, setStudents] = useState<Student[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<Student[]>([]); // Filtered for display
  const [loading, setLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(false); // 불러오는 중 (저장 중과 구분)
  const [courses, setCourses] = useState<string[]>([]); // Available courses
  const [selectedCourse, setSelectedCourse] = useState<string>('전체'); // Selected course filter

  // Mock Configuration State
  const [config, setConfig] = useState<ClassTimeConfig[]>([
    { id: '1', courseId: 'default', type: AttendanceType.SPECIAL, startTime: '09:00', lateThresholdMinutes: 10 },
    { id: '2', courseId: 'default', type: AttendanceType.FUNCTIONAL, startTime: '14:00', lateThresholdMinutes: 10 },
  ]);
  const configRef = useRef(config);
  useEffect(() => { configRef.current = config; }, [config]);
  const [showConfigModal, setShowConfigModal] = useState(false);
  const navigate = useNavigate();

  const socketRef = useRef<any>(null);

  useEffect(() => {
    const socket = io();
    socketRef.current = socket;

    socket.on('attendance-config-update', (newConfig) => {
      setConfig(newConfig);
      localStorage.setItem('attendanceConfig', JSON.stringify(newConfig));
    });

    socket.on('request-attendance-config', () => {
      const savedConfig = localStorage.getItem('attendanceConfig');
      if (savedConfig) {
        try {
          socket.emit('attendance-config-update', JSON.parse(savedConfig));
        } catch (e) {}
      }
    });

    socket.on('attendance-update', () => {
      fetchDataRef.current(true);
    });

    // Request config from server when connected
    socket.on('connect', () => {
      // The server will automatically send 'attendance-config-update' if it has one
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const fetchConfig = useCallback(async () => {
    const savedConfig = localStorage.getItem('attendanceConfig');
    if (savedConfig) {
      try {
        setConfig(JSON.parse(savedConfig));
      } catch (e) {
        console.error("Failed to parse saved config", e);
      }
    }
    // 구글시트(Attendance_Config)와 이 기기 중 더 최근에 저장된 설정 사용 (모든 기기 공통)
    const synced = await syncAttendanceConfig(configRef.current);
    setConfig(synced);
  }, []);

  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const handleSaveConfig = async () => {
    const toSave = config.map(c => ({ ...c, lateThresholdMinutes: Number(c.lateThresholdMinutes) || 0 }));
    setIsSavingConfig(true);
    if (socketRef.current) {
      socketRef.current.emit('attendance-config-update', toSave);
    }
    // 구글시트에 저장하고 다시 읽어 확인 → 키패드 출석 등 다른 기기도 같은 시간 기준 사용
    try {
      const result = await saveAttendanceConfig(toSave);
      setShowConfigModal(false);
      const summary = toSave.map(c => `${c.type === AttendanceType.SPECIAL ? '스패셜' : '기능'}: ${c.startTime} 시작, ${c.lateThresholdMinutes}분 지나면 지각`).join('\n');
      showDialog(result.ok ? 'success' : 'error', `${result.message}\n\n${summary}`);
    } catch (e) {
      console.error('Attendance_Config save error', e);
      showDialog('error', '출석 시간 설정 저장 중 오류가 났습니다. 다시 시도해 주세요.');
    } finally {
      setIsSavingConfig(false);
    }
  };

  // Attendance Data State
  const [attendanceData, setAttendanceData] = useState<AttendanceRecord[]>([]);
  const attendanceDataRef = useRef<AttendanceRecord[]>([]);
  useEffect(() => { attendanceDataRef.current = attendanceData; }, [attendanceData]);

  const [existingRecordIds, setExistingRecordIds] = useState<Set<string>>(new Set());
  const existingRecordIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => { existingRecordIdsRef.current = existingRecordIds; }, [existingRecordIds]);

  const [modifiedIds, setModifiedIds] = useState<Set<string>>(new Set());
  const [isSaving, setIsSaving] = useState(false);
  
  // Delete Mode State
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [activeTab, setActiveTab] = useState<'manage' | 'status'>('manage');
  const [attendanceStats, setAttendanceStats] = useState<{name: string, present: number, total: number, status: string}[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  
  // QR Scan / Manual Input State
  const [scanInput, setScanInput] = useState('');
  const [scanMessage, setScanMessage] = useState('');
  const [candidateStudents, setCandidateStudents] = useState<Student[]>([]); // For multiple matches

  // Table Search State
  const [tableSearchTerm, setTableSearchTerm] = useState('');

  // Camera Scanning State
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastScannedDataRef = useRef<string | null>(null);
  const recentUpdatesRef = useRef<Map<string, AttendanceRecord>>(new Map());

  // Dialog State
  const [dialogState, setDialogState] = useState<{
    isOpen: boolean;
    type: 'confirm' | 'alert' | 'success' | 'error';
    title?: string;
    message: string;
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    isOpen: false,
    type: 'alert',
    message: '',
    onConfirm: () => {},
  });

  const showDialog = (type: 'confirm' | 'alert' | 'success' | 'error', message: string, onConfirm: () => void = () => {}, onCancel?: () => void, title?: string) => {
    setDialogState({ isOpen: true, type, message, onConfirm, onCancel, title });
  };

  const closeDialog = () => {
    setDialogState(prev => ({ ...prev, isOpen: false }));
  };

  const getValue = (item: any, keys: string[]) => {
      for (const key of keys) {
          const cleanKey = key.toLowerCase().replace(/\s+/g, '');
          const match = Object.keys(item).find(k => k.toString().toLowerCase().replace(/\s+/g, '') === cleanKey);
          if (match && item[match] !== undefined && item[match] !== "") {
              return String(item[match]).trim();
          }
      }
      return "";
  };

  const normalizeDate = (dateStr: string) => {
      if (!dateStr) return "";
      
      // If it's already YYYY-MM-DD (simple check)
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
      
      // Parse date and use Local Time methods to ensure correct date in user's timezone
      // (Google Sheets often returns UTC timestamps that are shifted by timezone)
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
  };

  const formatTime = (timeStr: string) => {
      if (!timeStr) return "";
      // Check if it's ISO date string (e.g. 1899-12-30T...)
      if (timeStr.includes('T') || (timeStr.includes('-') && timeStr.includes(':'))) {
          const date = new Date(timeStr);
          if (!isNaN(date.getTime())) {
              // Format to HH:mm
              return date.toTimeString().slice(0, 5);
          }
      }
      // If it's already HH:mm or HH:mm:ss
      if (timeStr.includes(':')) {
          return timeStr.slice(0, 5);
      }
      return timeStr;
  };

  const isFetchingRef = useRef(false);

  // Fetch Students & Attendance
  const fetchData = useCallback(async (force: boolean | string[] = false, silent = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (!silent) { setLoading(true); setIsFetching(true); }
    
    const isConnected = sheetService.isConnected();
    const targetSheet = currentType === AttendanceType.SPECIAL ? 'Special_Attendance' : 'Functional_Attendance';

    try {
        if (isConnected) {
            // Use fetchMultiple to efficiently get all needed tables. 
            // When on status tab, we might want both, but for now let's stick to the requested functional view
            const results = await sheetService.fetchMultiple(['Students', 'Special_Attendance', 'Functional_Attendance', 'Classes'], force);
            
            const studentsResult = results?.Students;
            const attendanceResult = results?.[targetSheet];
            const allFunctionalResult = results?.Functional_Attendance;
            const classesResult = results?.Classes;

            let mappedStudents: Student[] = [];
            if (studentsResult && Array.isArray(studentsResult)) {
                mappedStudents = studentsResult.map((item: any) => ({
                    id: String(getValue(item, ["수강생번호", "id", "ID"]) || ""),
                    name: String(getValue(item, ["성명", "이름", "학생명", "name", "Name"]) || ""),
                    phone: String(getValue(item, ["전화번호", "phone", "Phone", "연락처"]) || ""),
                    course: String(getValue(item, ["수강과목", "course", "Course", "강좌"]) || ""),
                    status: String(getValue(item, ["상태", "status", "Status"]) || "재원") as any,
                    joinDate: String(getValue(item, ["등록일", "joinDate", "JoinDate"]) || ""),
                    photo: String(getValue(item, ["사진", "photo", "Photo"]) || "").trim()
                })).filter((s: any) => s.status === '재원');
                setStudents(mappedStudents);

                // Extract unique courses from Classes table if available
                if (classesResult && Array.isArray(classesResult) && classesResult.length > 0) {
                    const classNames = classesResult.map((c: any) => String(getValue(c, ["수강과목", "강좌명", "name", "Name"]) || "")).filter(Boolean);
                    const uniqueClassNames = Array.from(new Set(classNames));
                    setCourses(['전체', ...uniqueClassNames]);
                } else {
                    // Fallback to student courses
                    const uniqueCourses = Array.from(new Set(mappedStudents.map(s => s.course).filter(Boolean)));
                    setCourses(['전체', ...uniqueCourses]);
                }
            } else {
                setStudents([]);
                mappedStudents = [];
                setCourses(['전체']);
            }

            // Calculate Attendance Stats for Status Tab
            if (allFunctionalResult && Array.isArray(allFunctionalResult)) {
                const today = date;
                const todayAttendance = allFunctionalResult.filter((a: any) => {
                    const aDate = normalizeDate(String(getValue(a, ["날짜", "date", "Date"]) || ""));
                    return aDate === today;
                });

                const attGroups: Record<string, {present: number, total: number}> = {};
                mappedStudents.forEach((s: any) => {
                    const course = s.course || "기타";
                    if (!attGroups[course]) attGroups[course] = { present: 0, total: 0 };
                    attGroups[course].total++;
                    
                    const hasAttended = todayAttendance.some((a: any) => {
                        const aId = String(getValue(a, ["수강생번호", "studentId", "StudentId"]) || "").trim();
                        const aStatus = String(getValue(a, ["상태", "status", "Status"]) || "").trim();
                        return s.id === aId && (aStatus === '출석' || aStatus === '지각' || aStatus === '공결' || aStatus === 'PRESENT' || aStatus === 'LATE');
                    });
                    
                    if (hasAttended) attGroups[course].present++;
                });

                const stats = Object.entries(attGroups).map(([name, data]) => ({
                    name,
                    present: data.present,
                    total: data.total,
                    status: data.present === data.total ? '완료' : '대기'
                })).sort((a, b) => b.total - a.total);
                
                setAttendanceStats(stats);
            }

            // Process Attendance Data for Management View
            const currentExistingIds = new Set<string>();
            let fetchedRecords: AttendanceRecord[] = [];
            const processedStudentIds = new Set<string>(); // Track processed students to prevent duplicates

            if (attendanceResult && Array.isArray(attendanceResult)) {
                // Sort by time descending first so we keep the latest record if there are duplicates in the sheet
                attendanceResult.sort((a: any, b: any) => {
                    const timeA = String(getValue(a, ["입실시간", "checkInTime", "CheckInTime"]) || "");
                    const timeB = String(getValue(b, ["입실시간", "checkInTime", "CheckInTime"]) || "");
                    return timeB.localeCompare(timeA);
                });

                attendanceResult.forEach((item: any) => {
                    const rawDate = String(getValue(item, ["날짜", "date", "Date"]) || "");
                    const itemDate = normalizeDate(rawDate);
                    
                    // Filter by Date
                    if (itemDate === date) {
                        const studentId = String(getValue(item, ["수강생번호", "studentId", "StudentId"]) || "");
                        
                        // Skip if we already processed this student for this date (prevents duplicates)
                        if (processedStudentIds.has(studentId)) return;
                        processedStudentIds.add(studentId);

                        const id = String(getValue(item, ["ID", "id"]) || "");
                        currentExistingIds.add(id);
                        
                        // If it's in the sheet, remove from recentUpdatesRef
                        if (recentUpdatesRef.current.has(id)) {
                            recentUpdatesRef.current.delete(id);
                        }

                        const rawStatus = String(getValue(item, ["상태", "status", "Status"]) || "결석");
                        let statusEnum = AttendanceStatus.ABSENT;
                        if (rawStatus === '출석' || rawStatus === 'PRESENT') statusEnum = AttendanceStatus.PRESENT;
                        else if (rawStatus === '지각' || rawStatus === 'LATE') statusEnum = AttendanceStatus.LATE;
                        else if (rawStatus === '공결' || rawStatus === 'EXCUSED') statusEnum = AttendanceStatus.EXCUSED;

                        const rawTime = String(getValue(item, ["입실시간", "checkInTime", "CheckInTime"]) || "");

                        fetchedRecords.push({
                            id: id,
                            studentId: studentId,
                            studentName: String(getValue(item, ["성명", "studentName", "StudentName"]) || ""),
                            courseName: String(getValue(item, ["수강과목", "courseName", "CourseName"]) || ""),
                            date: itemDate,
                            type: currentType, 
                            status: statusEnum,
                            checkInTime: formatTime(rawTime),
                            reason: String(getValue(item, ["사유", "reason", "Reason"]) || "")
                        });
                    }
                });
            }
            
            // Merge with local recent updates to prevent data disappearance
            recentUpdatesRef.current.forEach((record) => {
                if (record.type === currentType && record.date === date) {
                    const index = fetchedRecords.findIndex(r => r.studentId === record.studentId);
                    if (index >= 0) {
                        fetchedRecords[index] = record; // Prefer local version
                    } else {
                        fetchedRecords.push(record); // Add if missing in sheet
                    }
                    currentExistingIds.add(record.id);
                }
            });

            // --- AUTO ABSENT LOGIC ---
            const currentConfig = configRef.current;
            const typeConfig = currentConfig.find(c => c.type === currentType) || currentConfig[0];
            const now = new Date();
            const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            const isToday = date === todayLocal;
            const isPast = date < todayLocal;
            
            let shouldAutoAbsent = isPast;
            if (currentType === AttendanceType.FUNCTIONAL) {
                shouldAutoAbsent = true; // 기능출석은 기본적으로 전체 결석 처리
            } else if (isToday) {
                const [startHour, startMinute] = typeConfig.startTime.split(':').map(Number);
                const startTimeDate = new Date(now);
                startTimeDate.setHours(startHour, startMinute, 0, 0);
                const lateTimeDate = new Date(startTimeDate.getTime() + typeConfig.lateThresholdMinutes * 60000);
                if (now > lateTimeDate) {
                    shouldAutoAbsent = true;
                }
            }

            if (shouldAutoAbsent) {
                mappedStudents.forEach(student => {
                    const hasRecord = fetchedRecords.some(r => r.studentId === student.id && r.type === currentType && r.date === date);
                    if (!hasRecord) {
                        const typeShort = currentType === AttendanceType.SPECIAL ? 'S' : 'F';
                        const dateShort = date.replace(/-/g, '').slice(2);
                        const recordId = `${student.id}-${typeShort}-${dateShort}`;
                        
                        fetchedRecords.push({
                            id: recordId,
                            studentId: student.id,
                            studentName: student.name,
                            courseName: student.course,
                            date: date,
                            type: currentType,
                            status: AttendanceStatus.ABSENT,
                            checkInTime: '',
                            reason: '자동 결석'
                        });
                    }
                });
            }
            // -------------------------

            // Sort by Time Descending
            fetchedRecords.sort((a, b) => (b.checkInTime || "").localeCompare(a.checkInTime || ""));

            setExistingRecordIds(currentExistingIds);
            setAttendanceData(fetchedRecords);

        } else {
            setStudents(MOCK_STUDENTS);
            setCourses(['전체', '기본과정']);
            // Mock initialization
            const initialData = MOCK_STUDENTS.map(student => ({
                id: `${student.id}-${currentType === AttendanceType.SPECIAL ? 'S' : 'F'}-${date.replace(/-/g, '').slice(2)}`,
                studentId: student.id,
                studentName: student.name,
                date: date,
                type: currentType,
                status: AttendanceStatus.ABSENT,
                checkInTime: undefined,
                reason: ''
            }));
            setAttendanceData(initialData);
        }
    } catch (e) {
        console.error("Fetch Data Error:", e);
        // Do not reset to MOCK_STUDENTS on error to prevent UI from disappearing
        // setStudents(MOCK_STUDENTS);
    } finally {
        if (!silent) { setLoading(false); setIsFetching(false); }
        isFetchingRef.current = false;
        setModifiedIds(new Set()); // Reset modifications on reload
    }
  }, [date, currentType]);

  const fetchDataRef = useRef(fetchData);
  useEffect(() => { fetchDataRef.current = fetchData; }, [fetchData]);

  useEffect(() => {
    fetchConfig();
    fetchData();
  }, [fetchData, fetchConfig]);

  useAutoRefresh(fetchData, ['Students', 'Classes', 'Special_Attendance', 'Functional_Attendance']);

  // Filter students when course selection changes or students/attendanceData updates
  useEffect(() => {
      if (currentType === AttendanceType.FUNCTIONAL && selectedCourse !== '전체') {
          const filtered = students.filter(s => s.course === selectedCourse);
          setFilteredStudents(filtered);
      } else {
          setFilteredStudents(students);
      }
  }, [selectedCourse, currentType, students]);

  const handleSave = async () => {
      if (modifiedIds.size === 0) {
          showDialog('alert', "변경 사항이 없습니다.", closeDialog);
          return;
      }

      showDialog('confirm', `${modifiedIds.size}건의 변경 사항을 저장하시겠습니까?`, async () => {
          closeDialog();
          setIsSaving(true);
          let successCount = 0;
          let failCount = 0;
          const targetSheet = currentType === AttendanceType.SPECIAL ? 'Special_Attendance' : 'Functional_Attendance';

          const recordsToSave = attendanceData.filter(r => modifiedIds.has(r.id));

          for (const record of recordsToSave) {
              const isUpdate = existingRecordIds.has(record.id);
              const action = isUpdate ? 'update' : 'add';
              
              const statusMap: any = {
                  [AttendanceStatus.PRESENT]: '출석',
                  [AttendanceStatus.ABSENT]: '결석',
                  [AttendanceStatus.LATE]: '지각',
                  [AttendanceStatus.EXCUSED]: '공결'
              };

              const dataToSave = {
                  'ID': record.id,
                  '날짜': record.date,
                  '수강생번호': record.studentId,
                  '성명': record.studentName,
                  '구분': record.type === AttendanceType.SPECIAL ? '스패셜' : '기능',
                  '상태': statusMap[record.status] || '결석',
                  '입실시간': record.checkInTime || '',
                  '사유': record.reason || ''
              };

              const success = await sheetService.sendAction(targetSheet, action, dataToSave);
              if (success) {
                  successCount++;
                  if (!isUpdate) {
                      setExistingRecordIds(prev => new Set(prev).add(record.id));
                  }
              } else {
                  failCount++;
              }
          }

          setIsSaving(false);
          setModifiedIds(new Set());
          showDialog('success', `저장 완료: 성공 ${successCount}건, 실패 ${failCount}건`, closeDialog);
          
          if (socketRef.current) {
            socketRef.current.emit('attendance-update');
          }
      }, closeDialog);
  };

  const findStudentRobustly = (idOrName: string, list: Student[]) => {
      const target = idOrName.toLowerCase().replace(/\s+/g, '');
      const targetPhone = idOrName.replace(/[^0-9]/g, '');

      return list.filter(s => {
          const sId = String(s.id).trim().toLowerCase().replace(/\s+/g, '');
          const sName = String(s.name).trim().toLowerCase().replace(/\s+/g, '');
          const sPhone = String(s.phone).trim().replace(/[^0-9]/g, '');
          
          if (sId === target || sName === target) return true;
          if (targetPhone.length >= 4 && sPhone.endsWith(targetPhone)) return true;
          
          if (target.length > 0 && (sId.includes(target) || target.includes(sId))) return true;
          if (target.length > 0 && (sName.includes(target) || target.includes(sName))) return true;

          return false;
      });
  };

  const handleScan = (studentId: string) => {
    const targetList = (currentType === AttendanceType.FUNCTIONAL && selectedCourse !== '전체') ? filteredStudents : students;
    
    const matchedInTarget = findStudentRobustly(studentId, targetList);
    
    if (matchedInTarget.length === 0) {
      const matchedGlobal = findStudentRobustly(studentId, students);
      if (matchedGlobal.length > 0) {
          setScanMessage(`현재 선택된 과정(${selectedCourse})의 수강생이 아닙니다: ${matchedGlobal[0].name}`);
      } else {
          setScanMessage(`학생을 찾을 수 없습니다. (${studentId})`);
      }
      return;
    }

    updateAttendanceStatus(matchedInTarget[0]);
  };

  const handleManualSubmit = () => {
      if (!scanInput.trim()) return;
      setCandidateStudents([]);
      
      const term = scanInput.trim().replace(/\s+/g, ''); // Remove spaces for robust search
      
      // Search in ALL students first
      const globalList = students;

      if (globalList.length === 0) {
          setScanMessage('학생 데이터가 로드되지 않았습니다. 잠시 후 다시 시도해주세요.');
          return;
      }

      // 1. Exact ID or Name match using robust logic
      const robustMatches = findStudentRobustly(term, globalList);
      
      if (robustMatches.length === 0) {
          setScanMessage(`'${term}' 학생을 찾을 수 없습니다.`);
          setTimeout(() => setScanMessage(''), 3000);
      } else if (robustMatches.length === 1) {
          checkAndMarkAttendance(robustMatches[0]);
          setScanInput('');
      } else {
          // Multiple matches
          setCandidateStudents(robustMatches);
          setScanMessage(`'${term}' 검색 결과가 ${robustMatches.length}건 있습니다. 아래에서 선택하세요.`);
      }
  };

  const checkAndMarkAttendance = (student: Student) => {
      const isInFilter = (currentType === AttendanceType.FUNCTIONAL && selectedCourse !== '전체') 
          ? student.course === selectedCourse 
          : true;

      if (!isInFilter) {
          showDialog('confirm', `경고: 해당 학생(${student.name})은 현재 선택된 과정(${selectedCourse}) 수강생이 아닙니다. (${student.course || '과목없음'})\n\n그래도 출석 처리하시겠습니까?`, () => {
              closeDialog();
              updateAttendanceStatus(student);
          }, closeDialog);
          return;
      }

      updateAttendanceStatus(student);
  };

  const handleCandidateSelect = (student: Student) => {
      checkAndMarkAttendance(student);
      setCandidateStudents([]);
      setScanInput('');
      setScanMessage('');
  };

  const saveAttendanceRecord = async (record: AttendanceRecord) => {
      const targetSheet = currentType === AttendanceType.SPECIAL ? 'Special_Attendance' : 'Functional_Attendance';
      const isUpdate = existingRecordIdsRef.current.has(record.id);
      const action = isUpdate ? 'update' : 'add';

      const statusMap: any = {
          [AttendanceStatus.PRESENT]: '출석',
          [AttendanceStatus.ABSENT]: '결석',
          [AttendanceStatus.LATE]: '지각',
          [AttendanceStatus.EXCUSED]: '공결'
      };

      const dataToSave: any = {
          'ID': record.id,
          '날짜': record.date,
          '수강생번호': record.studentId,
          '성명': record.studentName,
          '구분': record.type === AttendanceType.SPECIAL ? '스패셜' : '기능',
          '상태': statusMap[record.status] || '결석',
          '입실시간': record.checkInTime || '',
          '사유': record.reason || ''
      };

      if (currentType === AttendanceType.FUNCTIONAL) {
          dataToSave['수강과목'] = record.courseName || '';
      }

      try {
          const success = await sheetService.sendAction(targetSheet, action, dataToSave);
          if (success) {
              if (!isUpdate) {
                  setExistingRecordIds(prev => new Set(prev).add(record.id));
              }
              // Remove from modifiedIds since it's saved
              setModifiedIds(prev => {
                  const next = new Set(prev);
                  next.delete(record.id);
                  return next;
              });
          } else {
              console.error("Auto-save failed");
              // Keep in modifiedIds so user can manually save later
          }
      } catch (e) {
          console.error("Auto-save error", e);
      }
  };

  const updateAttendanceStatus = (student: Student, silent: boolean = false): KeypadAttendanceResult => {
    const now = new Date();
    const currentTimeString = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`; // HH:mm

    // Find config for current type
    const typeConfig = config.find(c => c.type === currentType) || config[0];
    
    // Calculate Status
    let status = AttendanceStatus.PRESENT;
    const [startHour, startMinute] = typeConfig.startTime.split(':').map(Number);
    const startTimeDate = new Date(now);
    startTimeDate.setHours(startHour, startMinute, 0, 0);
    
    const lateTimeDate = new Date(startTimeDate.getTime() + typeConfig.lateThresholdMinutes * 60000);

    if (now > lateTimeDate) {
      status = AttendanceStatus.LATE;
    }

    let updatedRecord: AttendanceRecord;

    // Check if record exists using ref to avoid stale closure
    const currentAttendanceData = attendanceDataRef.current;
    const existingRecordIndex = currentAttendanceData.findIndex(r => r.studentId === student.id && r.type === currentType && r.date === date);

    if (existingRecordIndex >= 0) {
        const record = currentAttendanceData[existingRecordIndex];

        // 시간을 고치기 전에 지각으로 찍혔지만 지금 기준으로는 지각이 아니면 출석으로 바로잡음 (사유가 적힌 기록은 그대로 둠)
        const fixLate = record.status === AttendanceStatus.LATE && !record.reason && !isStillLate(typeConfig, record.checkInTime, now);
        if (fixLate) status = AttendanceStatus.PRESENT;

        // 이미 출석 또는 지각 처리된 경우
        if (!fixLate && (record.status === AttendanceStatus.PRESENT || record.status === AttendanceStatus.LATE)) {
            const alreadyStatusText = record.status === AttendanceStatus.LATE ? '이미 지각처리 되었습니다' : '이미 출석처리 되었습니다';
            
            if (!silent && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
              const utterance = new SpeechSynthesisUtterance(alreadyStatusText);
              utterance.lang = 'ko-KR';
              window.speechSynthesis.speak(utterance);
            }
            
            setScanMessage(`${student.name} 학생은 ${alreadyStatusText}.`);
            setTimeout(() => setScanMessage(''), 3000);
            return record.status === AttendanceStatus.LATE ? 'already-late' : 'already-present'; // 더 이상 업데이트하지 않음
        }

        // Update existing
        updatedRecord = {
            ...record,
            status: status,
            checkInTime: (fixLate && record.checkInTime) || currentTimeString,
            reason: ''
        };
        
        setAttendanceData(prev => {
            const next = [...prev];
            const idx = next.findIndex(r => r.id === updatedRecord.id);
            if (idx >= 0) {
                next[idx] = updatedRecord;
            } else {
                next.push(updatedRecord);
            }
            return next;
        });
        setModifiedIds(prev => new Set(prev).add(updatedRecord.id));
    } else {
        // Create new
        const typeShort = currentType === AttendanceType.SPECIAL ? 'S' : 'F';
        const dateShort = date.replace(/-/g, '').slice(2);
        const recordId = `${student.id}-${typeShort}-${dateShort}`;
        
        updatedRecord = {
            id: recordId,
            studentId: student.id,
            studentName: student.name,
            courseName: student.course,
            date: date,
            type: currentType,
            status: status,
            checkInTime: currentTimeString,
            reason: ''
        };

        setAttendanceData(prev => [updatedRecord, ...prev]); // Add to top
        setModifiedIds(prev => new Set(prev).add(updatedRecord.id));
    }
    
    // Store in recent updates ref
    recentUpdatesRef.current.set(updatedRecord.id, updatedRecord);
    
    // Clear from recent updates after 10 seconds to allow sheet deletions to reflect
    setTimeout(() => {
        if (recentUpdatesRef.current.has(updatedRecord.id)) {
            recentUpdatesRef.current.delete(updatedRecord.id);
        }
    }, 10000);

    const statusText = status === AttendanceStatus.LATE ? '지각입니다' : '출석입니다';
    if (!silent && 'speechSynthesis' in window) {
      // Cancel any ongoing speech to prevent queuing up too many
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(statusText);
      utterance.lang = 'ko-KR';
      window.speechSynthesis.speak(utterance);
    }

    setScanMessage(`${student.name} 학생 ${status === AttendanceStatus.LATE ? '지각' : '출석'} 처리되었습니다.`);
    setTimeout(() => setScanMessage(''), 3000);

    // Auto-save
    saveAttendanceRecord(updatedRecord);
    return status === AttendanceStatus.LATE ? 'late' : 'present';
  };


  const processQrScan = (scannedData: string) => {
    let studentId = scannedData;
    try { 
        const parsed = JSON.parse(scannedData); 
        if (parsed.id) studentId = parsed.id; 
    } catch(e) {}
    
    if (lastScannedDataRef.current === studentId) return;
    
    lastScannedDataRef.current = studentId;
    handleScan(studentId);
    
    setTimeout(() => { lastScannedDataRef.current = null; }, 3000);
  };

  const processQrScanRef = useRef(processQrScan);
  useEffect(() => { processQrScanRef.current = processQrScan; }, [processQrScan]);

  // ... (Camera Logic - unchanged) ...
  useEffect(() => {
    let stream: MediaStream | null = null;
    let animationFrameId: number;

    const scanQRCode = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        if (video.videoWidth === 0 || video.videoHeight === 0) {
           animationFrameId = requestAnimationFrame(scanQRCode);
           return;
        }
        
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          
          try {
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: "dontInvert" });
            
            if (code && code.data) {
                ctx.beginPath();
                ctx.lineWidth = 4;
                ctx.strokeStyle = "#FF3B58";
                ctx.moveTo(code.location.topLeftCorner.x, code.location.topLeftCorner.y);
                ctx.lineTo(code.location.topRightCorner.x, code.location.topRightCorner.y);
                ctx.lineTo(code.location.bottomRightCorner.x, code.location.bottomRightCorner.y);
                ctx.lineTo(code.location.bottomLeftCorner.x, code.location.bottomLeftCorner.y);
                ctx.lineTo(code.location.topLeftCorner.x, code.location.topLeftCorner.y);
                ctx.stroke();

                processQrScanRef.current(code.data);
            }
          } catch (e) {
            console.error("QR Scan Error", e);
          }
        }
      }
      animationFrameId = requestAnimationFrame(scanQRCode);
    };

    if (isCameraOpen) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } } })
        .then(s => {
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            const playPromise = videoRef.current.play();
            if (playPromise !== undefined) {
              playPromise.catch(e => {
                if (e.name !== 'AbortError') console.error("Video play error", e);
              });
            }
            requestAnimationFrame(scanQRCode);
          }
        })
        .catch(e => {
          console.error("Camera access error", e);
          setIsCameraOpen(false);
          showDialog('error', "카메라에 접근할 수 없습니다.", closeDialog);
        });
    }

    return () => {
      if (stream) stream.getTracks().forEach(track => track.stop());
      cancelAnimationFrame(animationFrameId);
    };
  }, [isCameraOpen]);

  const handleManualStatusChange = (studentId: string, newStatus: AttendanceStatus) => {
    if ('speechSynthesis' in window) {
      let statusText = '';
      if (newStatus === AttendanceStatus.PRESENT) statusText = '출석입니다';
      else if (newStatus === AttendanceStatus.LATE) statusText = '지각입니다';
      else if (newStatus === AttendanceStatus.ABSENT) statusText = '결석입니다';
      else if (newStatus === AttendanceStatus.EXCUSED) statusText = '공결입니다';

      if (statusText) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(statusText);
        utterance.lang = 'ko-KR';
        window.speechSynthesis.speak(utterance);
      }
    }

    let recordToSave: AttendanceRecord | null = null;

    setAttendanceData(prev => prev.map(record => {
      if (record.studentId === studentId) {
        setModifiedIds(prevIds => new Set(prevIds).add(record.id)); // Track modification
        const updatedRecord = {
          ...record,
          status: newStatus,
          checkInTime: newStatus === AttendanceStatus.ABSENT ? undefined : record.checkInTime || new Date().toTimeString().slice(0, 5)
        };
        recordToSave = updatedRecord;
        return updatedRecord;
      }
      return record;
    }));

    if (recordToSave) {
        saveAttendanceRecord(recordToSave);
    }
  };

  const reasonSaveTimeoutRef = useRef<Record<string, NodeJS.Timeout>>({});

  const handleReasonChange = (studentId: string, reason: string) => {
    let recordToSave: AttendanceRecord | null = null;
    setAttendanceData(prev => prev.map(record => {
      if (record.studentId === studentId) {
        setModifiedIds(prevIds => new Set(prevIds).add(record.id)); // Track modification
        const updatedRecord = { ...record, reason };
        recordToSave = updatedRecord;
        return updatedRecord;
      }
      return record;
    }));
    
    if (recordToSave) {
        if (reasonSaveTimeoutRef.current[studentId]) {
            clearTimeout(reasonSaveTimeoutRef.current[studentId]);
        }
        const record = recordToSave;
        reasonSaveTimeoutRef.current[studentId] = setTimeout(() => {
            saveAttendanceRecord(record);
        }, 1000);
    }
  };

  // ===== 출석 기록 날짜 변경 (수퍼관리자 전용) =====
  const currentUser = (() => { try { return JSON.parse(localStorage.getItem('EDUPRO_USER') || 'null'); } catch (e) { return null; } })();
  const isSuperAdmin = String(currentUser?.role || '').replace(/\s+/g, '').toLowerCase() === 'superadmin';
  const [dateEditRecord, setDateEditRecord] = useState<AttendanceRecord | null>(null);
  const [dateEditValue, setDateEditValue] = useState('');
  const [dateEditSaving, setDateEditSaving] = useState(false);

  const openDateEdit = (record: AttendanceRecord) => {
      if (!isSuperAdmin) { showDialog('error', '출석 날짜는 수퍼관리자만 변경할 수 있습니다.'); return; }
      if (!existingRecordIdsRef.current.has(record.id)) { showDialog('alert', '구글시트에 저장된 출석 기록만 날짜를 바꿀 수 있습니다.'); return; }
      setDateEditRecord(record);
      setDateEditValue(record.date);
  };

  const handleChangeRecordDate = async () => {
      const record = dateEditRecord;
      if (!record) return;
      // 화면에서 한 번 더 권한 확인 (수퍼관리자 외에는 절대 변경 불가)
      const me = (() => { try { return JSON.parse(localStorage.getItem('EDUPRO_USER') || 'null'); } catch (e) { return null; } })();
      if (String(me?.role || '').replace(/\s+/g, '').toLowerCase() !== 'superadmin') {
          setDateEditRecord(null);
          showDialog('error', '출석 날짜는 수퍼관리자만 변경할 수 있습니다.');
          return;
      }
      const newDate = dateEditValue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) { showDialog('error', '날짜를 선택하세요.'); return; }
      if (newDate === record.date) { setDateEditRecord(null); return; }

      const targetSheet = record.type === AttendanceType.SPECIAL ? 'Special_Attendance' : 'Functional_Attendance';
      const typeShort = record.type === AttendanceType.SPECIAL ? 'S' : 'F';
      const newId = `${record.studentId}-${typeShort}-${newDate.replace(/-/g, '').slice(2)}`;
      setDateEditSaving(true);
      try {
          // 옮길 날짜에 같은 학생 기록이 이미 있으면 중단
          const rows: any[] = (await sheetService.fetchTable(targetSheet, true)) || [];
          const clash = rows.some(r => {
              const rid = String(getValue(r, ['ID', '출석ID', 'id']) || '');
              const sid = String(getValue(r, ['수강생번호', 'studentId']) || '').trim();
              const d = normalizeDate(String(getValue(r, ['날짜', 'date']) || ''));
              return rid === newId || (sid === record.studentId && d === newDate);
          });
          if (clash) { showDialog('error', `${newDate}에 ${record.studentName} 학생의 출석 기록이 이미 있습니다.\n그 기록을 먼저 확인하세요.`); return; }

          const statusMap: any = { [AttendanceStatus.PRESENT]: '출석', [AttendanceStatus.ABSENT]: '결석', [AttendanceStatus.LATE]: '지각', [AttendanceStatus.EXCUSED]: '공결' };
          const newRow: any = {
              'ID': newId,
              '날짜': newDate,
              '수강생번호': record.studentId,
              '성명': record.studentName,
              '구분': record.type === AttendanceType.SPECIAL ? '스패셜' : '기능',
              '상태': statusMap[record.status] || '결석',
              '입실시간': record.checkInTime || '',
              '사유': record.reason || '',
              '날짜변경기록': `${record.date} → ${newDate} (${me?.name || me?.email || '수퍼관리자'}, ${new Date().toLocaleString('ko-KR')})`,
          };
          if (record.type === AttendanceType.FUNCTIONAL) newRow['수강과목'] = record.courseName || '';

          const added = await sheetService.sendAction(targetSheet, 'add', newRow);
          if (!added) { showDialog('error', '구글시트에 저장하지 못했습니다. 잠시 후 다시 시도하세요.'); return; }
          await sheetService.sendAction(targetSheet, 'delete', { 'ID': record.id, '출석ID': record.id, 'id': record.id });

          setDateEditRecord(null);
          showDialog('success', `${record.studentName} 학생의 출석 날짜를 ${record.date} → ${newDate}로 변경했습니다.`);
          fetchDataRef.current(true);
      } catch (e) {
          console.error('date change error', e);
          showDialog('error', '날짜 변경 중 오류가 났습니다.');
      } finally {
          setDateEditSaving(false);
      }
  };

  const handleDelete = async () => {
      if (selectedIds.length === 0) return;
      
      showDialog('confirm', '정말 삭제하시겠습니까?', async () => {
          closeDialog();
          setIsSaving(true);
          
          const idsToDeleteFromSheet = selectedIds.filter(id => existingRecordIds.has(id));
          const targetSheet = currentType === AttendanceType.SPECIAL ? 'Special_Attendance' : 'Functional_Attendance';
          
          for (const id of idsToDeleteFromSheet) {
              // Google Apps Script expects the column name to match the key in the data object
              // In Attendance, the ID column is usually "출석ID" or "ID"
              await sheetService.sendAction(targetSheet, 'delete', { "ID": id, "출석ID": id, "id": id });
          }

          // Remove from list completely
          setAttendanceData(prev => prev.filter(r => !selectedIds.includes(r.id)));

          // Remove from recent updates ref
          selectedIds.forEach(id => {
              if (recentUpdatesRef.current.has(id)) {
                  recentUpdatesRef.current.delete(id);
              }
          });

          setExistingRecordIds(prev => {
              const next = new Set(prev);
              idsToDeleteFromSheet.forEach(id => next.delete(id));
              return next;
          });
          setModifiedIds(prev => {
              const next = new Set(prev);
              selectedIds.forEach(id => next.delete(id));
              return next;
          });

          setSelectedIds([]);
          setIsDeleteMode(false);
          setIsSaving(false);
      }, closeDialog);
  };

  const toggleSelectAll = () => {
      if (selectedIds.length === displayedRecords.length && displayedRecords.length > 0) setSelectedIds([]);
      else setSelectedIds(displayedRecords.map(r => r.id));
  };

  const statusIcons: any = {
    [AttendanceStatus.PRESENT]: { icon: CheckCircle2, color: 'text-emerald-500', bg: 'bg-emerald-50', label: '출석' },
    [AttendanceStatus.ABSENT]: { icon: AlertCircle, color: 'text-rose-500', bg: 'bg-rose-50', label: '결석' },
    [AttendanceStatus.LATE]: { icon: Clock, color: 'text-amber-500', bg: 'bg-amber-50', label: '지각' },
    [AttendanceStatus.EXCUSED]: { icon: UserCheck, color: 'text-blue-500', bg: 'bg-blue-50', label: '공결' }
  };

  // Compute displayed records
  const displayedRecords = attendanceData.filter(record => {
      // 1. Filter by Course (via filteredStudents)
      const isInFilteredList = filteredStudents.some(s => s.id === record.studentId);
      if (!isInFilteredList) return false;

      // 2. Filter by Search Term
      const matchesSearch = record.studentName.includes(tableSearchTerm) || record.studentId.includes(tableSearchTerm);
      return matchesSearch;
  });

  const initializeSheets = async () => {
    console.log("initializeSheets function triggered");
    try {
        if (!sheetService) {
            console.error("sheetService is undefined");
            showDialog('error', "오류: 서비스가 초기화되지 않았습니다. 페이지를 새로고침해주세요.", closeDialog);
            return;
        }

        const isConnected = sheetService.isConnected();
        console.log("Connection status:", isConnected);

        if (!isConnected) {
            showDialog('error', "구글 시트와 연결되어 있지 않습니다. 먼저 구글 시트를 연결해주세요.", closeDialog);
            return;
        }

        showDialog('confirm', "출석부 시트(Special_Attendance, Functional_Attendance)가 없는 경우 새로 생성합니다.\n(이미 존재하는 경우 데이터는 유지됩니다.)\n\n진행하시겠습니까?", async () => {
            closeDialog();
            setLoading(true);
            try {
                const specialHeaders = ['ID', '날짜', '수강생번호', '성명', '구분', '상태', '입실시간', '사유'];
                const functionalHeaders = ['ID', '날짜', '수강생번호', '성명', '수강과목', '구분', '상태', '입실시간', '사유'];
                
                console.log("Sending create_sheet action...");
                await sheetService.sendAction('Special_Attendance', 'create_sheet', { headers: specialHeaders });
                await sheetService.sendAction('Functional_Attendance', 'create_sheet', { headers: functionalHeaders });
                
                await new Promise(resolve => setTimeout(resolve, 2000));

                console.log("Verifying sheets...");
                const [specialCheck, functionalCheck] = await Promise.all([
                    sheetService.fetchTable('Special_Attendance', true),
                    sheetService.fetchTable('Functional_Attendance', true)
                ]);

                const isSuccess = specialCheck !== null && functionalCheck !== null;
                console.log("Verification result:", isSuccess);

                if (isSuccess) {
                     showDialog('success', "✅ 출석부 시트가 성공적으로 생성(또는 확인)되었습니다.\n이제 출석 데이터를 저장할 수 있습니다.", () => {
                         closeDialog();
                         fetchData();
                     });
                } else {
                    console.log("Explicit creation failed or not supported. Trying fallback...");
                    const dummyData = { id: 'INIT_SHEET', studentName: 'System Init' };
                    await sheetService.sendAction('Special_Attendance', 'add', dummyData);
                    await sheetService.sendAction('Functional_Attendance', 'add', dummyData);
                    
                    await new Promise(resolve => setTimeout(resolve, 2000));
                    
                    await sheetService.sendAction('Special_Attendance', 'delete', { id: 'INIT_SHEET' });
                    await sheetService.sendAction('Functional_Attendance', 'delete', { id: 'INIT_SHEET' });

                    const [retrySpecial, retryFunctional] = await Promise.all([
                        sheetService.fetchTable('Special_Attendance', true),
                        sheetService.fetchTable('Functional_Attendance', true)
                    ]);

                    if (retrySpecial !== null && retryFunctional !== null) {
                        showDialog('success', "✅ (Fallback) 출석부 시트가 생성되었습니다.", () => {
                            closeDialog();
                            fetchData();
                        });
                    } else {
                        showDialog('error', "❌ 시트 생성에 실패했습니다.\n\n[해결 방법]\n1. '설정 > 시스템 설정'에서 'Server Script (Code.gs)'를 복사하세요.\n2. 구글 시트의 '확장 프로그램 > Apps Script'에 붙여넣고 저장/배포해주세요.\n3. 배포 후 URL을 다시 연결해주세요.", closeDialog);
                    }
                }
            } catch (e) {
                console.error("Sheet initialization failed", e);
                showDialog('error', "시트 초기화 중 오류가 발생했습니다: " + (e instanceof Error ? e.message : String(e)), closeDialog);
            } finally {
                setLoading(false);
            }
        }, closeDialog);
    } catch (e) {
        console.error("Sheet initialization failed", e);
        showDialog('error', "시트 초기화 중 오류가 발생했습니다: " + (e instanceof Error ? e.message : String(e)), closeDialog);
    }
  };

  const handleExportToExcel = () => {
    if (displayedRecords.length === 0) {
      showDialog('alert', '저장할 출석 데이터가 없습니다.', closeDialog);
      return;
    }

    const typeStr = currentType === AttendanceType.SPECIAL ? '스패셜' : (selectedCourse === '전체' ? '기능' : `기능_${selectedCourse}`);
    
    const statusMap: any = {
        [AttendanceStatus.PRESENT]: '출석',
        [AttendanceStatus.ABSENT]: '결석',
        [AttendanceStatus.LATE]: '지각',
        [AttendanceStatus.EXCUSED]: '공결'
    };

    const data = displayedRecords.map(record => ({
        '날짜': record.date,
        '수강생번호': record.studentId,
        '성명': record.studentName,
        '구분': record.type === AttendanceType.SPECIAL ? '스패셜' : '기능',
        '상태': statusMap[record.status] || '결석',
        '입실시간': record.checkInTime || '',
        '사유': record.reason || ''
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "출석부");
    
    XLSX.writeFile(workbook, `출석부_${typeStr}_${date.replace(/-/g, '')}.xlsx`);
  };

  const handlePrint = () => {
    const printContent = document.getElementById('print-area');
    if (!printContent) {
        alert("출력할 내용이 없습니다.");
        return;
    }

    const printWindow = window.open('', '_blank', 'width=1200,height=800');
    if (!printWindow) {
        alert("팝업 차단을 해제해주세요.");
        return;
    }

    // Update input values to attributes so innerHTML captures them
    const inputs = printContent.querySelectorAll('input');
    inputs.forEach((input: any) => {
      input.setAttribute('value', input.value || '');
    });

    printWindow.document.write(`
        <html>
        <head>
          <title>출석부 인쇄 - ${currentType === AttendanceType.SPECIAL ? '스패셜' : (selectedCourse === '전체' ? '기능 - 전체' : `기능 - ${selectedCourse}`)} - ${date}</title>
          <script src="https://cdn.tailwindcss.com"></script>
          <style>
            @media print {
              .no-print { display: none !important; }
              body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
            body { font-family: 'Inter', 'Noto Sans KR', sans-serif; padding: 20px; background: white; }
          </style>
        </head>
        <body class="p-8">
          <div style="margin-bottom: 20px;">
            <h1 style="font-size: 24px; font-weight: bold; color: #1e293b;">출석부 (${currentType === AttendanceType.SPECIAL ? '스패셜' : (selectedCourse === '전체' ? '기능 - 전체' : `기능 - ${selectedCourse}`)})</h1>
            <p style="color: #64748b;">날짜: ${date}</p>
          </div>
          ${printContent.innerHTML}
          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
              }, 500);
            }
          </script>
        </body>
        </html>
    `);
    printWindow.document.close();
  };

  return (
    <>
      <Dialog 
        isOpen={dialogState.isOpen}
        type={dialogState.type}
        title={dialogState.title}
        message={dialogState.message}
        onConfirm={dialogState.onConfirm}
        onCancel={dialogState.onCancel}
      />
      <div className="space-y-6 animate-in fade-in duration-500 relative">
      <LoadingBar id="Attendance" show={isFetching} variant="inline" detail="출석 최신 데이터를 가져옵니다." />
      <style>{`
        @keyframes scan-pulse {
          0% { opacity: 0.2; transform: translateY(-50%) scaleX(0.95); }
          50% { opacity: 0.5; transform: translateY(-50%) scaleX(1.05); }
          100% { opacity: 0.2; transform: translateY(-50%) scaleX(0.95); }
        }
      `}</style>
      {/* Print Header */}
      <div className="hidden print:block mb-8">
        <h1 className="text-2xl font-bold text-slate-800">출석부 ({currentType === AttendanceType.SPECIAL ? '스패셜' : (selectedCourse === '전체' ? '기능 - 전체' : `기능 - ${selectedCourse}`)})</h1>
        <p className="text-slate-500">날짜: {date}</p>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">출석 관리 (QR)</h1>
            <p className="text-slate-500">QR 코드를 스캔하여 출석을 체크합니다.</p>
          </div>
          <div className="h-10 w-px bg-slate-200 mx-2 hidden sm:block"></div>
          <div className="bg-slate-100 p-1 rounded-xl flex shrink-0 self-start sm:self-auto">
            <button 
              onClick={() => setActiveTab('manage')}
              className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${activeTab === 'manage' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              출석 체크
            </button>
            <button 
              onClick={() => setActiveTab('status')}
              className={`px-4 py-2 rounded-lg text-sm font-bold transition-all whitespace-nowrap ${activeTab === 'status' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              출석 현황
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isDeleteMode ? (
            <>
                <button onClick={() => fetchData(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 shadow-sm active:scale-95 no-print">
                    <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
                </button>
                <button onClick={() => setIsDeleteMode(true)} className="flex items-center gap-2 px-4 py-2.5 bg-rose-50 text-rose-600 border border-rose-100 rounded-xl text-sm font-bold hover:bg-rose-100 active:scale-95 no-print">
                    <Trash2 size={18} /> <span className="hidden sm:inline">삭제 모드</span><span className="sm:hidden">삭제</span>
                </button>
                <button 
                    onClick={() => setShowConfigModal(true)}
                    className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition-colors flex items-center gap-2 text-sm font-bold no-print"
                >
                    <Settings size={20} /> <span className="hidden sm:inline">설정</span>
                </button>
                <button 
                    onClick={handleExportToExcel}
                    disabled={isSaving}
                    className="p-2.5 bg-white border border-slate-200 rounded-xl text-emerald-600 hover:bg-emerald-50 transition-colors flex items-center gap-2 text-sm font-bold no-print disabled:opacity-50"
                >
                    <Download size={20} /> <span className="hidden sm:inline">Excel 다운로드</span>
                </button>
                <button 
                    onClick={handlePrint}
                    className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 transition-colors flex items-center gap-2 text-sm font-bold no-print"
                >
                    <Printer size={20} /> <span className="hidden sm:inline">인쇄</span>
                </button>
            </>
          ) : (
            <div className="flex gap-2 no-print">
                <button onClick={() => { setIsDeleteMode(false); setSelectedIds([]); }} className="px-5 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-sm font-bold active:scale-95 hover:bg-slate-200">취소</button>
                <button disabled={selectedIds.length === 0} onClick={handleDelete} className="flex items-center gap-2 px-6 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-rose-100 active:scale-95 disabled:opacity-50">
                    <Trash2 size={18} /> {selectedIds.length}건 삭제
                </button>
            </div>
          )}
          
          <div className="flex items-center gap-2 bg-white p-1 rounded-xl border border-slate-200 shadow-sm ml-0 sm:ml-2">
            <button onClick={() => {
                const d = new Date(date);
                d.setDate(d.getDate() - 1);
                setDate(d.toISOString().split('T')[0]);
            }} className="p-2 hover:bg-slate-50 rounded-lg text-slate-500 no-print"><ChevronLeft size={20} /></button>
            <div className="px-2 sm:px-4 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">출석 체크 날짜</div>
                <div className="font-black text-slate-800 text-sm sm:text-base tabular-nums tracking-tight">{date}</div>
            </div>
            <button onClick={() => {
                const d = new Date(date);
                d.setDate(d.getDate() + 1);
                setDate(d.toISOString().split('T')[0]);
            }} className="p-2 hover:bg-slate-50 rounded-lg text-slate-500 no-print"><ChevronRight size={20} /></button>
          </div>
        </div>
      </div>

      {/* Type Toggle & Scan Section */}
      {activeTab === 'manage' ? (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 print:hidden">
            {/* Left: Controls */}
            <div className="lg:col-span-2 space-y-6 no-print">
              {/* Type Toggle & Course Filter */}
              <div className="flex flex-col sm:flex-row gap-4">
                  <div className="bg-white p-1 rounded-2xl border border-slate-200 inline-flex w-full sm:w-auto">
                    <button 
                      onClick={() => { setCurrentType(AttendanceType.SPECIAL); setSelectedCourse('전체'); }}
                      className={`flex-1 sm:flex-none px-6 py-3 rounded-xl text-sm font-bold transition-all ${currentType === AttendanceType.SPECIAL ? 'bg-slate-800 text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'}`}
                    >
                      스패셜 출석
                    </button>
                    <button 
                      onClick={() => setCurrentType(AttendanceType.FUNCTIONAL)}
                      className={`flex-1 sm:flex-none px-6 py-3 rounded-xl text-sm font-bold transition-all ${currentType === AttendanceType.FUNCTIONAL ? 'bg-slate-800 text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'}`}
                    >
                      기능 출석
                    </button>
                  </div>

                  {/* Course Dropdown (Only for Functional) */}
                  {currentType === AttendanceType.FUNCTIONAL && (
                      <div className="flex-1 sm:max-w-xs">
                          <select
                              value={selectedCourse}
                              onChange={(e) => setSelectedCourse(e.target.value)}
                              className="w-full h-full px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
                          >
                              {courses.map(course => (
                                  <option key={course} value={course}>{course}</option>
                              ))}
                          </select>
                      </div>
                  )}
              </div>

              {/* QR Scan Input (Simulation & Camera Trigger) */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <QrCode className="text-blue-600" /> QR 코드 스캔
                </h3>
                
                <div className="flex flex-col gap-4">
                    <button 
                        onClick={() => setIsCameraOpen(true)}
                        className="w-full py-4 bg-slate-800 text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-slate-900 transition-all shadow-md active:scale-95 relative overflow-hidden group"
                    >
                        <div className="absolute inset-0 bg-gradient-to-r from-blue-600 to-purple-600 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                        <div className="relative flex items-center gap-2">
                            <Camera size={20} /> 카메라로 스캔하기
                        </div>
                    </button>

                    <button 
                        onClick={() => navigate('/keypad-attendance')}
                        className="w-full py-4 bg-blue-600 text-white rounded-xl font-bold flex items-center justify-center gap-2 hover:bg-blue-700 transition-all shadow-md active:scale-95"
                    >
                        <Keyboard size={20} /> 키패드 출석 · 등록 확인 (전화번호)
                    </button>

                    <div className="flex items-center gap-2">
                        <div className="h-px bg-slate-200 flex-1"></div>
                        <span className="text-xs font-bold text-slate-400">또는 수강생 성명 직접 입력</span>
                        <div className="h-px bg-slate-200 flex-1"></div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 relative w-full">
                    <input 
                        type="text" 
                        value={scanInput}
                        onChange={(e) => setScanInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleManualSubmit()}
                        placeholder="수동 출석 처리 (이름/ID)"
                        className="w-full sm:flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 font-bold text-sm focus:ring-2 focus:ring-blue-500 outline-none [ime-mode:active] box-border"
                    />
                    <button 
                        onClick={handleManualSubmit}
                        className="w-full sm:w-auto bg-white border border-slate-200 text-slate-600 px-6 py-3 rounded-xl font-bold hover:bg-slate-50 transition-colors whitespace-nowrap box-border"
                    >
                        입력
                    </button>
                    
                    {/* Candidate Selection Dropdown */}
                    {candidateStudents.length > 0 && (
                        <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-slate-200 rounded-xl shadow-xl z-20 max-h-48 overflow-y-auto">
                            <div className="p-2 text-xs font-bold text-slate-400 border-b border-slate-100">
                                검색 결과 {candidateStudents.length}건 (선택하여 출석 처리)
                            </div>
                            {candidateStudents.map(s => (
                                <button 
                                    key={s.id}
                                    onClick={() => handleCandidateSelect(s)}
                                    className="w-full text-left px-4 py-3 hover:bg-blue-50 transition-colors flex justify-between items-center group"
                                >
                                    <span className="font-bold text-slate-700 group-hover:text-blue-700">{s.name}</span>
                                    <span className="text-xs text-slate-400 font-mono">{s.id}</span>
                                </button>
                            ))}
                        </div>
                    )}
                    </div>
                </div>

                {scanMessage && (
                  <div className={`mt-4 p-3 rounded-xl text-sm font-bold flex items-center gap-2 animate-in slide-in-from-top-2 ${scanMessage.includes('찾을 수') ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
                    {scanMessage.includes('찾을 수') ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                    {scanMessage}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Stats */}
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm print:col-span-3">
              <h3 className="text-lg font-bold text-slate-800 mb-4">출석 요약</h3>
              <div className="space-y-4">
                {Object.entries(statusIcons).map(([status, config]: [any, any]) => {
                  const count = attendanceData.filter(r => r.status === status).length;
                  return (
                    <div key={status} className="flex items-center justify-between p-3 rounded-xl bg-slate-50">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-lg ${config.bg} ${config.color}`}>
                          <config.icon size={16} />
                        </div>
                        <span className="font-bold text-slate-600">{config.label}</span>
                      </div>
                      <span className="text-xl font-black text-slate-800">{count}명</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Attendance List */}
          <div id="print-area" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden print:overflow-visible">
            <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row justify-between items-center gap-4">
              <div className="flex items-center gap-4 w-full sm:w-auto">
                  <h3 className="font-bold text-slate-800 whitespace-nowrap">학생 목록</h3>
                  <div className="relative w-full sm:w-64 no-print">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input 
                        type="text" 
                        placeholder="이름 검색..." 
                        value={tableSearchTerm}
                        onChange={(e) => setTableSearchTerm(e.target.value)}
                        className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]"
                    />
                  </div>
              </div>
              <div className="flex gap-2 text-xs font-bold text-slate-400 whitespace-nowrap no-print">
                <span>* 미스캔 시 자동 결석 처리됩니다.</span>
              </div>
            </div>

            {/* Mobile Card View */}
            <div className="block md:hidden p-4 space-y-4 bg-slate-50/50 print:hidden">
                {isDeleteMode && (
                    <div className="flex justify-between items-center px-2 mb-2">
                        <span className="text-sm font-bold text-slate-500">전체 선택</span>
                        <button onClick={toggleSelectAll} className="p-1 hover:bg-slate-200 rounded-lg transition-colors">
                            {selectedIds.length === displayedRecords.length && displayedRecords.length > 0
                            ? <CheckSquare size={24} className="text-rose-500" />
                            : <Square size={24} className="text-slate-300" />}
                        </button>
                    </div>
                )}
                {displayedRecords.map((record) => (
                    <div key={record.id} className={`bg-white p-4 rounded-xl border shadow-sm transition-all ${selectedIds.includes(record.id) ? 'border-rose-200 ring-1 ring-rose-200 bg-rose-50/30' : 'border-slate-200'}`}>
                        <div className="flex justify-between items-start mb-4">
                            <div className="flex items-center gap-3">
                                {isDeleteMode && (
                                    <button onClick={() => setSelectedIds(prev => prev.includes(record.id) ? prev.filter(i => i !== record.id) : [...prev, record.id])}>
                                        {selectedIds.includes(record.id) ? <CheckSquare size={24} className="text-rose-500" /> : <Square size={24} className="text-slate-300" />}
                                    </button>
                                )}
                                <div>
                                    <div className="font-bold text-slate-800 text-lg">{record.studentName}</div>
                                    <div className="text-xs text-slate-400 font-mono">{record.studentId}</div>
                                    {isSuperAdmin && existingRecordIds.has(record.id) && (
                                        <button onClick={() => openDateEdit(record)} className="mt-1 text-[11px] font-bold text-indigo-600 flex items-center gap-1 no-print"><CalendarClock size={12} /> 날짜 변경</button>
                                    )}
                                </div>
                            </div>
                            <div className="text-right">
                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">입실 시간</span>
                                {record.checkInTime ? (
                                    <span className="font-mono text-lg font-bold text-slate-700 bg-slate-100 px-2 py-1 rounded-lg">{record.checkInTime}</span>
                                ) : (
                                    <span className="text-sm text-slate-300 font-bold">-</span>
                                )}
                            </div>
                        </div>

                        <div className="space-y-3">
                            <div className="grid grid-cols-4 gap-2">
                                {Object.keys(statusIcons).map((status) => {
                                    const config = statusIcons[status];
                                    const isActive = record.status === status;
                                    return (
                                        <button 
                                            key={status}
                                            onClick={() => handleManualStatusChange(record.studentId, status as AttendanceStatus)}
                                            className={`flex flex-col items-center justify-center py-2 rounded-lg text-[10px] font-bold border transition-all ${
                                                isActive 
                                                ? `${config.bg} ${config.color} border-transparent ring-1 ring-offset-1 ring-${config.color.split('-')[1]}-200` 
                                                : 'bg-slate-50 text-slate-400 border-slate-100 hover:bg-slate-100'
                                            }`}
                                        >
                                            <config.icon size={14} className="mb-1" />
                                            {config.label}
                                        </button>
                                    );
                                })}
                            </div>

                            {record.status === AttendanceStatus.ABSENT && (
                                <input 
                                    type="text" 
                                    value={record.reason || ''}
                                    onChange={(e) => handleReasonChange(record.studentId, e.target.value)}
                                    placeholder="결석 사유 입력..."
                                    className="w-full bg-rose-50/50 border border-rose-100 rounded-xl px-4 py-3 text-sm text-rose-700 placeholder:text-rose-300 focus:ring-2 focus:ring-rose-200 outline-none"
                                />
                            )}
                        </div>
                    </div>
                ))}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto print:block print:overflow-visible">
              {Object.entries(
                displayedRecords.reduce((acc, record) => {
                    const student = students.find(s => s.id === record.studentId);
                    const groupKey = student?.course || '미지정';
                    if (!acc[groupKey]) acc[groupKey] = [];
                    acc[groupKey].push(record);
                    return acc;
                }, {} as Record<string, AttendanceRecord[]>)
              ).sort((a, b) => a[0].localeCompare(b[0])).map(([groupKey, records]: [string, AttendanceRecord[]]) => (
                <div key={groupKey} className="mb-8 print:break-inside-avoid">
                    <div className="px-6 py-3 bg-slate-100 border-y border-slate-200 font-bold text-slate-700 flex items-center gap-2">
                        <span className="bg-white px-2 py-1 rounded-md text-xs border border-slate-200 shadow-sm">{groupKey}</span>
                        <span className="text-xs text-slate-400 font-normal">({records.length}명)</span>
                    </div>
                    <table className="w-full text-left">
                        <thead>
                        <tr className="bg-slate-50 text-slate-500 text-xs font-bold uppercase tracking-wider border-b border-slate-100">
                            {isDeleteMode && (
                                <th className="px-6 py-4 w-12 text-center no-print">
                                    <button onClick={toggleSelectAll} className="p-1 hover:bg-slate-200 rounded-lg transition-colors">
                                        {selectedIds.length === displayedRecords.length && displayedRecords.length > 0
                                        ? <CheckSquare size={20} className="text-rose-500" />
                                        : <Square size={20} className="text-slate-300" />}
                                    </button>
                                </th>
                            )}
                            <th className="px-6 py-4">학생 정보</th>
                            <th className="px-6 py-4">상태</th>
                            <th className="px-6 py-4">입실 시간</th>
                            <th className="px-6 py-4">결석 사유 / 비고</th>
                        </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                        {records.map((record) => (
                            <tr key={record.id} className={`hover:bg-slate-50/50 transition-colors ${selectedIds.includes(record.id) ? 'bg-rose-50/30' : ''}`}>
                            {isDeleteMode && (
                                <td className="px-6 py-4 text-center no-print">
                                    <button onClick={() => setSelectedIds(prev => prev.includes(record.id) ? prev.filter(i => i !== record.id) : [...prev, record.id])}>
                                        {selectedIds.includes(record.id) ? <CheckSquare size={20} className="text-rose-500" /> : <Square size={20} className="text-slate-300" />}
                                    </button>
                                </td>
                            )}
                            <td className="px-6 py-4">
                                <div className="font-bold text-slate-800">{record.studentName}</div>
                                <div className="text-xs text-slate-400 font-mono">{record.studentId}</div>
                                {isSuperAdmin && existingRecordIds.has(record.id) && (
                                    <button onClick={() => openDateEdit(record)} className="mt-1 text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1 no-print" title="출석 날짜 변경 (수퍼관리자 전용)"><CalendarClock size={12} /> 날짜 변경</button>
                                )}
                            </td>
                            <td className="px-6 py-4">
                                <div className="flex gap-1">
                                {Object.keys(statusIcons).map((status) => {
                                    const config = statusIcons[status];
                                    const isActive = record.status === status;
                                    return (
                                    <button 
                                        key={status}
                                        onClick={() => handleManualStatusChange(record.studentId, status as AttendanceStatus)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                                        isActive 
                                            ? `${config.bg} ${config.color} border-transparent ring-1 ring-offset-1 ring-${config.color.split('-')[1]}-200` 
                                            : 'bg-white text-slate-400 border-slate-200 hover:border-slate-300'
                                        }`}
                                    >
                                        {config.label}
                                    </button>
                                    );
                                })}
                                </div>
                            </td>
                            <td className="px-6 py-4">
                                {record.checkInTime ? (
                                <span className="font-mono text-sm font-bold text-slate-700">{record.checkInTime}</span>
                                ) : (
                                <span className="text-xs text-slate-300">-</span>
                                )}
                            </td>
                            <td className="px-6 py-4">
                                {record.status === AttendanceStatus.ABSENT ? (
                                <input 
                                    type="text" 
                                    value={record.reason || ''}
                                    onChange={(e) => handleReasonChange(record.studentId, e.target.value)}
                                    placeholder="결석 사유를 입력하세요"
                                    className="w-full bg-rose-50/50 border border-rose-100 rounded-lg px-3 py-2 text-sm text-rose-700 placeholder:text-rose-300 focus:ring-2 focus:ring-rose-200 outline-none"
                                />
                                ) : (
                                <span className="text-xs text-slate-400">-</span>
                                )}
                            </td>
                            </tr>
                        ))}
                        </tbody>
                    </table>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white p-8 rounded-[2rem] border border-slate-200 shadow-sm animate-in zoom-in-95">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h3 className="text-xl font-bold text-slate-800">파트별 출석 현황</h3>
              <p className="text-slate-500 text-sm mt-1">오늘({date}) 각 파트별 출석 진행 상황입니다.</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-3 py-1 bg-blue-50 text-blue-600 rounded-lg text-xs font-bold">기능 출석 기준</span>
            </div>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {attendanceStats.length > 0 ? (
              attendanceStats.map((stat, idx) => (
                <div key={idx} className="group p-6 bg-slate-50/50 rounded-[1.8rem] border border-slate-100 hover:bg-white hover:shadow-xl hover:shadow-slate-200/50 transition-all duration-300">
                  <div className="flex items-center justify-between mb-6">
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-white rounded-2xl text-slate-400 shadow-sm group-hover:text-blue-500 transition-colors">
                        <Users size={24} />
                      </div>
                      <div>
                        <span className="text-sm font-bold text-slate-400 block mb-0.5 uppercase tracking-wider">Course Part</span>
                        <span className="text-lg font-black text-slate-700 tracking-tight">{stat.name}</span>
                      </div>
                    </div>
                    <span className={`px-4 py-1.5 rounded-xl text-xs font-black tracking-tight ${
                      stat.status === '완료' 
                        ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' 
                        : 'bg-amber-50 text-amber-600 border border-amber-100'
                    }`}>
                      {stat.status}
                    </span>
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-end justify-between">
                      <div className="flex items-baseline gap-1">
                        <span className="text-4xl font-black text-slate-800 tracking-tighter">{stat.present}</span>
                        <span className="text-sm font-bold text-slate-400">/ {stat.total}명</span>
                      </div>
                      <span className="text-lg font-black text-blue-600 tracking-tighter">
                        {Math.round((stat.present / (stat.total || 1)) * 100)}%
                      </span>
                    </div>

                    <div className="h-3 bg-slate-200/50 rounded-full overflow-hidden">
                      <div 
                        className={`h-full rounded-full transition-all duration-1000 ease-out ${
                          stat.status === '완료' ? 'bg-emerald-500' : 'bg-blue-500'
                        }`}
                        style={{ width: `${(stat.present / (stat.total || 1)) * 100}%` }}
                      ></div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-full flex flex-col items-center justify-center py-20 text-slate-300 border-2 border-dashed border-slate-100 rounded-[2rem]">
                <CheckCircle2 size={48} className="mb-4 opacity-20" />
                <p className="text-lg font-bold">오늘 출석 데이터가 없습니다</p>
                <p className="text-sm mt-1">출석 체크를 시작하면 현황이 표시됩니다.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Configuration Modal */}
      {dateEditRecord && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2"><CalendarClock size={20} className="text-indigo-500" /> 출석 날짜 변경</h3>
              <button onClick={() => setDateEditRecord(null)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="text-sm text-slate-600">
                <span className="font-bold text-slate-800">{dateEditRecord.studentName}</span> · {dateEditRecord.type === AttendanceType.SPECIAL ? '스패셜' : '기능'} ·
                현재 날짜 <span className="font-mono font-bold">{dateEditRecord.date}</span>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 mb-1">바꿀 날짜</label>
                <input type="date" value={dateEditValue} onChange={e => setDateEditValue(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-700 focus:ring-2 focus:ring-indigo-500 outline-none" />
              </div>
              <p className="text-xs text-slate-400">수퍼관리자만 변경할 수 있으며, 변경 내역은 구글시트 '날짜변경기록' 열에 남습니다.</p>
              <div className="flex justify-end gap-2">
                <button onClick={() => setDateEditRecord(null)} className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-sm font-bold">취소</button>
                <button onClick={handleChangeRecordDate} disabled={dateEditSaving}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold disabled:opacity-60">{dateEditSaving ? '변경 중…' : '날짜 변경'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showConfigModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Settings size={20} className="text-slate-400" /> 출석 시간 설정
              </h3>
              <button onClick={() => setShowConfigModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={20} />
              </button>
            </div>
            <div className="p-6 space-y-6">
              {config.map((c, idx) => (
                <div key={c.id} className="space-y-3 pb-6 border-b border-slate-50 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 text-sm bg-slate-100 px-3 py-1 rounded-full">
                      {c.type === AttendanceType.SPECIAL ? '스패셜 출석' : '기능 출석'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">시작 시간</label>
                      <input 
                        type="time" 
                        value={c.startTime}
                        onChange={(e) => {
                          const newConfig = [...config];
                          newConfig[idx].startTime = e.target.value;
                          setConfig(newConfig);
                        }}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1">지각 허용 (분)</label>
                      <div className="relative">
                        <input 
                          type="number" 
                          value={c.lateThresholdMinutes}
                          onChange={(e) => {
                            const newConfig = [...config];
                            newConfig[idx].lateThresholdMinutes = Number(e.target.value);
                            setConfig(newConfig);
                          }}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-bold text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold">분</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="p-4 bg-slate-50 flex flex-col gap-3">
              <div className="border-t border-slate-200 pt-4">
                <h4 className="text-xs font-bold text-slate-500 mb-2 uppercase">데이터 시트 관리</h4>
                <button 
                    onClick={initializeSheets}
                    className="w-full py-3 bg-blue-50 border border-blue-200 text-blue-700 rounded-xl font-bold text-sm hover:bg-blue-100 transition-colors flex items-center justify-center gap-2 shadow-sm"
                >
                    <RefreshCw size={16} /> 출석부 시트 생성/초기화
                </button>
                <p className="text-[10px] text-slate-400 mt-2 text-center leading-relaxed">
                    * 구글 스프레드시트에 'Special_Attendance' 및 'Functional_Attendance' 시트가 없는 경우 생성합니다.<br/>
                    * 시트가 이미 존재하는 경우 데이터는 안전하게 유지됩니다.
                </p>
              </div>
              <div className="flex justify-end pt-2">
                <button 
                    onClick={handleSaveConfig}
                    disabled={isSavingConfig}
                    className="bg-slate-900 text-white px-6 py-3 rounded-xl font-bold text-sm shadow-lg hover:bg-slate-800 transition-all flex items-center gap-2 disabled:opacity-60"
                >
                    <Save size={16} /> {isSavingConfig ? '구글시트에 저장 중…' : '설정 저장'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Camera Scan Modal */}
      {isCameraOpen && (
        <div className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="relative w-full max-w-lg bg-black rounded-3xl overflow-hidden shadow-2xl border border-white/10">
                <div className="absolute top-4 right-4 z-10">
                    <button 
                        onClick={() => setIsCameraOpen(false)}
                        className="p-2 bg-black/50 text-white rounded-full hover:bg-white/20 transition-all"
                    >
                        <X size={24} />
                    </button>
                </div>
                
                <div className="relative aspect-[3/4] sm:aspect-square bg-black flex items-center justify-center">
                    <video ref={videoRef} className="absolute inset-0 w-full h-full object-cover" playsInline muted></video>
                    <canvas ref={canvasRef} className="absolute inset-0 w-full h-full object-cover pointer-events-none"></canvas>
                    
                    {/* Scan Overlay UI */}
                    <div className="absolute inset-0 border-[30px] border-black/50 pointer-events-none">
                        <div className="w-full h-full border-2 border-white/30 relative">
                            <div className="absolute top-0 left-0 w-10 h-10 border-t-4 border-l-4 border-blue-500 rounded-tl-xl"></div>
                            <div className="absolute top-0 right-0 w-10 h-10 border-t-4 border-r-4 border-blue-500 rounded-tr-xl"></div>
                            <div className="absolute bottom-0 left-0 w-10 h-10 border-b-4 border-l-4 border-blue-500 rounded-bl-xl"></div>
                            <div className="absolute bottom-0 right-0 w-10 h-10 border-b-4 border-r-4 border-blue-500 rounded-br-xl"></div>
                            
                            {/* Subdued Scanning Indicator (Static Pulse instead of moving line) */}
                            <div className="absolute left-8 right-8 top-1/2 -translate-y-1/2 h-0.5 bg-blue-500/30 shadow-[0_0_15px_rgba(59,130,246,0.3)] animate-[scan-pulse_3s_ease-in-out_infinite]"></div>
                        </div>
                    </div>
                </div>

                <div className="p-6 bg-slate-900 text-center">
                    <h3 className="text-white font-bold text-lg mb-1">QR 코드를 스캔하세요</h3>
                    <p className="text-slate-400 text-sm">카메라에 QR 코드를 비추면 자동으로 인식됩니다.</p>
                </div>
            </div>
        </div>
      )}
      </div>
    </>
  );
};

export default Attendance;
