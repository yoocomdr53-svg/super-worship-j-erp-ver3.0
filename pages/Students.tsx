
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import DayFilterBar, { useDayFilter } from '../components/DayFilterBar';
import { dayOf } from '../calendarData';
import { io } from '../socketClient';
import { 
  Search, 
  Plus, 
  RefreshCw, 
  X, 
  User, 
  Phone, 
  MapPin, 
  Home, 
  CheckCircle2, 
  Trash2, 
  Edit3, 
  CheckSquare, 
  Square, 
  Loader2, 
  Mail, 
  Layers, 
  ChevronRight, 
  UserCheck, 
  Folder, 
  ChevronDown, 
  GraduationCap, 
  Info,
  CloudUpload, 
  Calendar,
  Tag,
  CreditCard
} from 'lucide-react';
import { Student } from '../types';
import { sheetService } from '../sheetService';
import { notifyTelegram } from '../telegramNotify';
import { MOCK_STUDENTS } from '../constants';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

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

const getDriveImageUrl = (url: string) => {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  
  let id = '';
  
  const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  const fileDMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  
  if (idMatch) {
      id = idMatch[1];
  } else if (fileDMatch) {
      id = fileDMatch[1];
  }
  
  if (id) {
      return `https://drive.google.com/thumbnail?sz=w1000&id=${id}`;
  }
  return url;
};

const Students: React.FC = () => {
  const navigate = useNavigate();
  
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [students, setStudents] = useState<Student[]>([]);
  
  const [courseOptions, setCourseOptions] = useState<string[]>([]);

  // Form State including ALL fields
  const [formData, setFormData] = useState({
    name: '',
    gender: '남' as '남' | '여',
    birthDate: '',
    age: '',
    phoneRest: '',
    email: '',
    school: '', 
    postalCode: '', 
    homeAddress: '',
    denomination: '',
    church: '',
    churchAddress: '',
    course: '',
    motivation: '',
    status: '미등록' as Student['status'],
    photo: '',
    category: '',
    tuitionFee: '' as any,
    feeName: '',
    consent: false
  });

  const [birthYear, setBirthYear] = useState('');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthDay, setBirthDay] = useState('');
  
  const yearRef = useRef<HTMLInputElement>(null);
  const monthRef = useRef<HTMLInputElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isModalOpen) {
      if (formData.birthDate) {
        const parts = formData.birthDate.split('-');
        if (parts.length === 3) {
          setBirthYear(parts[0]);
          setBirthMonth(parts[1]);
          setBirthDay(parts[2]);
        }
      } else {
        setBirthYear('');
        setBirthMonth('');
        setBirthDay('');
      }
    }
  }, [isModalOpen, editingStudent]); 

  // Auto-calculate Age
  useEffect(() => {
    if (birthYear && birthMonth && birthDay) {
        const y = birthYear.padStart(4, '0');
        const m = birthMonth.padStart(2, '0');
        const d = birthDay.padStart(2, '0');
        
        if (y.length === 4 && m.length === 2 && d.length === 2) {
            const fullDate = `${y}-${m}-${d}`;
            if (formData.birthDate !== fullDate) {
                const calculatedAge = calculateAge(fullDate);
                setFormData(prev => ({ ...prev, birthDate: fullDate, age: calculatedAge }));
            }
        }
    } else {
        // 입력값이 하나라도 지워지면 기존의 잘못된 생년월일 데이터가 남지 않도록 초기화
        if (formData.birthDate !== '') {
            setFormData(prev => ({ ...prev, birthDate: '', age: '' }));
        }
    }
  }, [birthYear, birthMonth, birthDay]);

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const korean = dayOf(dateStr); // 세계 표준시로 온 날짜가 하루 앞당겨지지 않게 한국 날짜로 읽음
    if (korean) return korean;
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      return date.toISOString().split('T')[0];
    } catch (e) {
      return dateStr;
    }
  };

  const calculateAge = (birthDate: string) => {
    if (!birthDate) return '';
    const cleanDate = formatDate(birthDate);
    const birth = new Date(cleanDate);
    const today = new Date();
    if (isNaN(birth.getTime())) return '';
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age >= 0 ? age.toString() : '0';
  };

  // Image Compression
  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 800; 
          const MAX_HEIGHT = 800; 
          let width = img.width;
          let height = img.height;

          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          resolve(dataUrl);
        };
        img.onerror = (err) => reject(err);
      };
      reader.onerror = (err) => reject(err);
    });
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
        try {
            setUploading(true);
            const compressed = await compressImage(file);
            setFormData(prev => ({ ...prev, photo: compressed }));
            setUploading(false);
        } catch (e) {
            console.error(e);
            alert("이미지 처리 실패");
            setUploading(false);
        }
    }
  };

  const fetchStudents = async (force: boolean | string[] = false, silent = false) => {
    let progressTimer: ReturnType<typeof setInterval>;
    if (!silent) {
        setIsFetching(true);
        setUploadProgress(0);
        setLoading(true);
        progressTimer = setInterval(() => {
            setUploadProgress(prev => {
                if (prev >= 90) return prev;
                return prev + Math.random() * 20;
            });
        }, 100);
    }
    const isConnected = sheetService.isConnected();
    
    try {
      if (isConnected) {
        const result = await sheetService.fetchMultiple(['Students', 'Classes', '설문지 응답 1', 'Form Responses 1'], force);
        if (result) {
          if (result.Classes && Array.isArray(result.Classes)) {
            const courses = result.Classes.map((c: any) => getValue(c, ["수강과목", "강좌명", "name"])).filter((c) => !!c) as string[];
            setCourseOptions(Array.from(new Set(courses)).sort());
          }

          let studentsList: Student[] = [];

          if (result.Students && Array.isArray(result.Students)) {
            studentsList = result.Students.map((item: any, index: number) => {
              const rawBirthDate = getValue(item, ["생년월일", "생일"]);
              const cleanBirthDate = formatDate(rawBirthDate);
              const cleanJoinDate = formatDate(getValue(item, ["등록일", "가입일"]));
              const id = getValue(item, ["수강생번호", "id", "번호"]) || `PENDING-${index}`;
              const consentStr = String(getValue(item, ["개인정보동의", "동의", "개인정보", "개인정보수집및이용동의", "개인정보수집"]) || "");
              
              return {
                id,
                name: getValue(item, ["성명", "학생명", "성함", "이름"]),
                gender: (getValue(item, ["성별"]) || "남") as any,
                birthDate: cleanBirthDate,
                age: parseInt(getValue(item, ["나이"])) || (cleanBirthDate ? parseInt(calculateAge(cleanBirthDate)) : undefined),
                phone: getValue(item, ["전화번호", "연락처", "휴대폰"]),
                school: getValue(item, ["학교", "소속", "school"]), 
                email: getValue(item, ["이메일", "Email", "메일"]),
                postalCode: getValue(item, ["우편번호", "postalcode", "zipcode", "우편"]),
                homeAddress: getValue(item, ["자택주소", "주소", "집주소"]),
                denomination: getValue(item, ["교단", "denomination"]),
                church: getValue(item, ["교회명", "교회", "church", "소속"]),
                churchAddress: getValue(item, ["교회주소"]),
                course: getValue(item, ["수강과목", "과목", "course"]),
                motivation: getValue(item, ["지원동기", "동기", "신청사유", "비고", "메모", "설명", "Note"]),
                status: (getValue(item, ["상태", "status"]) || "미등록") as any,
                joinDate: cleanJoinDate,
                photo: getValue(item, ["사진", "photo", "이미지"]),
                category: getValue(item, ["구분", "category", "분류", "수강구분", "등록구분", "수강형태"]),
                tuitionFee: Number(String(getValue(item, ["수강료", "tuitionFee", "금액", "결제금액", "입금액", "수강금액"]) || "0").replace(/[^0-9.-]+/g, "")),
                feeName: getValue(item, ["수강명칭", "feeName"]),
                consent: consentStr.includes("동의함") || consentStr.includes("동의합니다") || consentStr.includes("O") || consentStr.includes("Y") || consentStr.includes("TRUE") || (consentStr.includes("동의") && !consentStr.includes("하지 않") && !consentStr.includes("미동의"))
              };
            });
          }

          const formResponses = result['설문지 응답 1'] || result['Form Responses 1'];
          if (formResponses && Array.isArray(formResponses)) {
            const formStudents = formResponses.map((item: any, index: number) => {
              const name = getValue(item, ["성명", "학생명", "이름"]);
              const phone = getValue(item, ["전화번호", "연락처", "휴대폰"]);
              
              if (!name) return null;
              
              // [NEW] Check locally deleted
              const locallyDeleted = JSON.parse(localStorage.getItem('DELETED_STUDENTS') || '[]');
              if (locallyDeleted.includes(`${name}-${phone}`)) return null;

              // Check if already in studentsList
              const exists = studentsList.some(s => s.name === name && s.phone === phone);
              if (exists) return null;
              
              const rawBirthDate = getValue(item, ["생년월일", "생일"]);
              const cleanBirthDate = formatDate(rawBirthDate);
              
              const category = getValue(item, ["구분", "category", "분류", "수강구분", "등록구분", "수강형태"]);
              const tuitionFeeStr = getValue(item, ["수강료", "tuitionFee", "금액", "결제금액", "입금액", "수강금액"]);
              const tuitionFee = tuitionFeeStr ? Number(String(tuitionFeeStr).replace(/[^0-9.-]+/g, "")) : 0;
              const consentStr = String(getValue(item, ["개인정보동의", "동의", "개인정보", "개인정보수집및이용동의", "개인정보수집"]) || "");
              
              return {
                id: `FORM-${index}`,
                name,
                gender: (getValue(item, ["성별"]) || "남") as any,
                birthDate: cleanBirthDate,
                age: cleanBirthDate ? parseInt(calculateAge(cleanBirthDate)) : undefined,
                phone,
                school: getValue(item, ["학교", "소속"]),
                email: getValue(item, ["이메일"]),
                homeAddress: getValue(item, ["자택주소", "주소"]),
                denomination: getValue(item, ["교단"]),
                church: getValue(item, ["교회명", "교회"]),
                course: getValue(item, ["수강과목", "강좌명", "course"]),
                motivation: getValue(item, ["지원동기", "동기", "신청사유", "비고"]),
                status: '미등록' as any,
                joinDate: formatDate(getValue(item, ["타임스탬프", "등록일", "가입일"])) || new Date().toISOString().split('T')[0],
                photo: '',
                category: category || '신규(설문)',
                tuitionFee: tuitionFee,
                feeName: getValue(item, ["수강명칭", "수강료명", "feeName", "강좌명칭"]),
                consent: consentStr.includes("동의함") || consentStr.includes("동의합니다") || consentStr.includes("O") || consentStr.includes("Y") || consentStr.includes("TRUE") || (consentStr.includes("동의") && !consentStr.includes("하지 않") && !consentStr.includes("미동의"))
              };
            }).filter(s => s !== null) as Student[];
            
            studentsList = [...studentsList, ...formStudents];
          }
          
          setStudents(studentsList);
        }
      } else {
        setStudents(MOCK_STUDENTS as any);
        setCourseOptions(["예배인도", "보컬", "드럼", "기타", "건반"]);
      }
    } finally {
      if (!silent) {
        setUploadProgress(100);
        clearInterval(progressTimer!);
        setTimeout(() => {
            setLoading(false);
            setIsFetching(false);
            setUploadProgress(0);
        }, 300);
      }
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  useAutoRefresh(fetchStudents, ['Students']);

  const { day: onlyDay, clear: showAll } = useDayFilter();
  // 캘린더의 접수 인원과 같은 기준: 등록일이 그날이고 이름이 있는 수강생
  const dayStudents = useMemo(() => (onlyDay ? students.filter(s => s.name && s.joinDate === onlyDay && !s.id.startsWith('FORM-')) : students), [students, onlyDay]);
  const filteredStudents = useMemo(() => {
    return dayStudents.filter(s => 
      (s.name || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
      (s.phone || '').includes(searchTerm) ||
      (s.church || '').toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [dayStudents, searchTerm]);

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/[^0-9]/g, '');
    if (val.length <= 8) setFormData({ ...formData, phoneRest: val });
  };

  const formatFullPhone = (rest: string) => {
    const cleaned = rest.replace(/[^0-9]/g, '');
    if (cleaned.length <= 4) return `010-${cleaned}`;
    return `010-${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const isEdit = !!editingStudent;
    const fullPhone = formatFullPhone(formData.phoneRest);

    // 중복 등록 체크 (신규 등록일 경우에만)
    if (!isEdit) {
        const isDuplicate = students.some(s => 
            s.name.trim() === formData.name.trim() && 
            s.phone.replace(/[^0-9]/g, '') === fullPhone.replace(/[^0-9]/g, '')
        );
        
        if (isDuplicate) {
            if (!window.confirm(`동일한 이름(${formData.name})과 연락처(${fullPhone})를 가진 수강생이 이미 존재합니다.\n그래도 등록하시겠습니까?`)) {
                return;
            }
        }
    }

    setLoading(true);
    setUploadProgress(0);

    const progressTimer = setInterval(() => {
        setUploadProgress(prev => {
            if (prev >= 90) return prev;
            return prev + Math.random() * 10;
        });
    }, 200);

    const isFromForm = isEdit && editingStudent?.id.startsWith('FORM-');
    const studentId = (isEdit && !isFromForm) ? editingStudent!.id : `STU-${Date.now().toString().slice(-6)}`;
    const joinDate = isEdit ? editingStudent!.joinDate : new Date().toISOString().split('T')[0];

    let finalPhotoUrl = formData.photo;

    // Image Upload Logic (if connected)
    if (sheetService.isConnected() && formData.photo && formData.photo.startsWith('data:image')) {
        try {
            setUploadProgress(30);
            const fileName = `${formData.name}_${studentId}.jpg`;
            const uploadRes = await sheetService.uploadImage(studentId, fileName, formData.photo, 'student');
            if (uploadRes.success && uploadRes.url) {
                finalPhotoUrl = uploadRes.url;
                setUploadProgress(60);
            }
        } catch (uploadError) {
            console.error("Upload process error:", uploadError);
        }
    }

    const studentData: Student = {
      id: studentId,
      name: formData.name,
      gender: formData.gender,
      birthDate: formData.birthDate,
      age: parseInt(formData.age) || undefined,
      phone: fullPhone,
      email: formData.email,
      school: formData.school,
      postalCode: formData.postalCode,
      homeAddress: formData.homeAddress,
      denomination: formData.denomination,
      church: formData.church,
      churchAddress: formData.churchAddress,
      course: formData.course,
      motivation: formData.motivation,
      status: formData.status as any,
      joinDate,
      photo: finalPhotoUrl,
      category: formData.category,
      tuitionFee: Number(formData.tuitionFee),
      feeName: formData.feeName,
      consent: formData.consent
    };

    setStudents(prev => (isEdit && !isFromForm) ? prev.map(s => s.id === studentId ? studentData : s) : [studentData, ...prev]);
    
    if (sheetService.isConnected()) {
      const sheetData: any = {
        "수강생번호": studentId,
        "성명": formData.name,
        "성별": formData.gender,
        "생년월일": formData.birthDate,
        "나이": formData.age,
        "전화번호": fullPhone,
        "이메일": formData.email,
        "학교": formData.school,
        "우편번호": formData.postalCode,
        "자택주소": formData.homeAddress,
        "교단": formData.denomination,
        "교회": formData.church,
        "교회주소": formData.churchAddress,
        "수강과목": formData.course,
        "지원동기": formData.motivation,
        "상태": formData.status,
        "등록상태": formData.status,
        "status": formData.status,
        "Status": formData.status,
        "등록일": joinDate,
        "사진": finalPhotoUrl,
        "비고": formData.motivation,
        "구분": formData.category,
        "수강료": formData.tuitionFee,
        "수강명칭": formData.feeName,
        "개인정보동의": formData.consent ? "동의함" : "미동의",
        "개인 정보 수집 및 이용 동의": formData.consent ? "동의함" : "미동의"
      };
      
      const saved = await sheetService.sendAction('Students', (isEdit && !isFromForm) ? 'update' : 'add', sheetData);

      // 텔레그램 알림: 신규 등록, 그리고 기존 수강생의 상태가 미등록으로/미등록에서 바뀐 경우
      const isNew = !isEdit || isFromForm;
      const previousStatus = isNew ? '' : editingStudent!.status;
      const unregisteredChanged = !isNew && previousStatus !== formData.status &&
        (previousStatus === '미등록' || formData.status === '미등록');
      if (saved && (isNew || unregisteredChanged)) {
        notifyTelegram('notify-student', {
          id: studentId,
          name: formData.name,
          phone: fullPhone,
          course: formData.course,
          church: formData.church,
          status: formData.status,
          previousStatus: unregisteredChanged ? previousStatus : undefined,
          source: isFromForm ? '구글 설문지' : 'ERP 수강생 관리'
        });
      }
      
      // 실시간 알림 전송 (미등록 상태인 경우에만)
      if ((!isEdit || isFromForm) && formData.status === '미등록') {
        const socket = io();
        socket.emit('student-notification', {
          type: 'new',
          name: formData.name,
          status: formData.status,
          message: `새로운 미등록 수강생이 등록되었습니다: ${formData.name}`
        });
      }

      setUploadProgress(100);
      await fetchStudents(true);
    } else {
      setUploadProgress(100);
    }

    clearInterval(progressTimer);
    
    // [신규 등록 시 사진 미등록 알림 및 이동 로직 추가]
    if (!isEdit && !finalPhotoUrl) {
        if (window.confirm("프로필 사진이 등록되지 않았습니다.\n사진 촬영 메뉴로 이동하여 지금 촬영하시겠습니까?\n(입력한 정보는 저장되었습니다)")) {
            setLoading(false);
            setUploadProgress(0);
            setIsModalOpen(false);
            setEditingStudent(null);
            navigate('/photos'); // 사진 촬영 페이지로 이동
            return;
        }
    }

    setTimeout(() => {
        setLoading(false);
        setUploadProgress(0);
        setIsModalOpen(false);
        setEditingStudent(null);
    }, 500);
  };

  const handleDelete = async () => {
    if (selectedIds.length === 0) return;
    
    // UI 낙관적 업데이트로 빠른 반응 제공
    setDeleteConfirmOpen(false);
    
    const studentsToDelete = students.filter(s => selectedIds.includes(s.id));
    setStudents(prev => prev.filter(s => !selectedIds.includes(s.id)));
    setSelectedIds([]);
    setIsSelectionMode(false);

    // 삭제된 학생 로컬 기억 (임시 캐시 처리)
    const locallyDeleted = JSON.parse(localStorage.getItem('DELETED_STUDENTS') || '[]');
    studentsToDelete.forEach(s => {
        if (!locallyDeleted.includes(`${s.name}-${s.phone}`)) {
            locallyDeleted.push(`${s.name}-${s.phone}`);
        }
    });
    localStorage.setItem('DELETED_STUDENTS', JSON.stringify(locallyDeleted));

    if (sheetService.isConnected()) {
      // 비동기로 백그라운드 삭제 처리 (UI 멈춤 방지)
      (async () => {
        try {
          const promises = studentsToDelete.map(student => 
            sheetService.sendAction('Students', 'delete', { "수강생번호": student.id })
          );
          
          const formPromises1 = studentsToDelete.map(student => 
            sheetService.sendAction('설문지 응답 1', 'delete', { "성명": student.name, "전화번호": student.phone })
          );
          const formPromises2 = studentsToDelete.map(student => 
            sheetService.sendAction('설문지 응답 1', 'delete', { "이름": student.name, "연락처": student.phone })
          );
          
          const formPromises3 = studentsToDelete.map(student => 
            sheetService.sendAction('Form Responses 1', 'delete', { "성명": student.name, "전화번호": student.phone })
          );

          await Promise.allSettled([...promises, ...formPromises1, ...formPromises2, ...formPromises3]);
          // 조용히 재조회 (캐시 갱신 목적)
          sheetService.fetchTable('Students', true); 
        } catch (err) {
          console.error("Background delete error:", err);
        }
      })();
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredStudents.length) setSelectedIds([]);
    else setSelectedIds(filteredStudents.map(s => s.id));
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case '재원': case '등록': return 'bg-blue-100 text-blue-700';
      case '미등록': return 'bg-rose-100 text-rose-700'; 
      case '휴원': return 'bg-amber-100 text-amber-700';
      case '퇴원': case '취소': return 'bg-slate-200 text-slate-600';
      default: return 'bg-slate-100 text-slate-500';
    }
  };

  const handleGoToRegistration = (student: Student) => {
    navigate('/registrations', { 
      state: { 
        autoOpen: true, 
        studentId: student.id, 
        studentName: student.name, 
        studentCourse: student.course 
      } 
    });
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500 pb-20 relative">
      {/* Progress Overlay */}
      {loading && (
        <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center animate-in fade-in duration-200">
          <div className="bg-white p-8 rounded-[2.5rem] shadow-2xl border border-slate-100 w-full max-w-sm flex flex-col items-center gap-6">
            <div className="relative">
                <div className="w-24 h-24 rounded-full border-4 border-slate-100 flex items-center justify-center">
                    <CloudUpload size={40} className={`text-blue-600 ${uploadProgress < 100 ? 'animate-bounce' : ''}`} />
                </div>
                <svg className="absolute top-0 left-0 w-24 h-24 transform -rotate-90">
                    <circle 
                        cx="48" cy="48" r="44" 
                        fill="transparent" 
                        stroke="#2563eb" 
                        strokeWidth="4" 
                        strokeDasharray="276.46" 
                        strokeDashoffset={276.46 - (276.46 * uploadProgress) / 100}
                        className="transition-all duration-300 ease-out"
                    />
                </svg>
            </div>
            
            <div className="w-full space-y-2 text-center">
                <h3 className="text-xl font-black text-slate-800 tracking-tight">
                    {uploadProgress < 100 ? (isFetching ? '데이터 불러오는 중...' : '데이터 저장 중...') : '완료되었습니다!'}
                </h3>
                <p className="text-xs font-bold text-slate-400">
                    {isFetching ? `수강생 최신 데이터를 가져옵니다. (${Math.round(uploadProgress)}%)` : `클라우드 서버에 안전하게 저장하고 있습니다. (${Math.round(uploadProgress)}%)`}
                </p>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 no-print">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
            <UserCheck className="text-blue-600" /> 수강생 종합
          </h1>
          <p className="text-slate-500 font-medium mt-1 text-sm">상세 프로필부터 수강 현황까지 일괄 관리합니다.</p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {!isSelectionMode ? (
            <div className="flex flex-wrap gap-2 w-full">
              <button onClick={() => fetchStudents(true)} className="flex-1 sm:flex-none p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 transition-all shadow-sm active:scale-95 flex justify-center shrink-0"><RefreshCw size={20} className={loading && uploadProgress === 0 ? 'animate-spin' : ''} /></button>
              <button onClick={() => setIsSelectionMode(true)} className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2 bg-rose-50 text-rose-600 border border-rose-100 rounded-xl text-sm font-bold active:scale-95 hover:bg-rose-100 shadow-sm whitespace-nowrap shrink-0">
                <Trash2 size={18} /> <span className="hidden sm:inline">삭제 모드</span><span className="sm:hidden">삭제</span>
              </button>
              <button 
                onClick={() => { 
                  setEditingStudent(null); 
                  setBirthYear(''); setBirthMonth(''); setBirthDay('');
                  setFormData({name:'', gender:'남', birthDate:'', age: '', phoneRest:'', email:'', school: '', postalCode: '', homeAddress: '', denomination:'', church:'', churchAddress:'', course:'', motivation:'', status:'미등록', photo:'', category: '', tuitionFee: '' as any, feeName: '', consent: false}); 
                  setIsModalOpen(true); 
                }} 
                className="w-full sm:w-auto bg-blue-600 text-white px-6 py-2.5 rounded-xl text-sm font-bold shadow-lg shadow-blue-100 transition-all active:scale-95 hover:bg-blue-700 flex items-center justify-center whitespace-nowrap shrink-0"
              >
                <Plus size={20} className="inline mr-1" /> 신규 등록
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2 w-full">
              <button onClick={() => { setIsSelectionMode(false); setSelectedIds([]); }} className="flex-1 sm:flex-none px-5 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-sm font-bold active:scale-95 hover:bg-slate-200 whitespace-nowrap shrink-0">취소</button>
              <button disabled={selectedIds.length === 0} onClick={() => setDeleteConfirmOpen(true)} className="flex-1 sm:flex-none px-6 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-rose-100 active:scale-95 hover:bg-rose-700 disabled:opacity-50 whitespace-nowrap shrink-0">선택 삭제 ({selectedIds.length})</button>
            </div>
          )}
        </div>
      </div>

      <DayFilterBar day={onlyDay} what="접수한 수강생" count={dayStudents.length} onClear={showAll} />

      {/* Search */}
      <div className="relative mb-6 no-print">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
        <input 
          type="text" 
          placeholder="이름, 연락처, 소속 교회 등으로 통합 검색..." 
          className="w-full pl-12 pr-4 py-4 bg-white border border-slate-100 rounded-2xl text-sm font-medium shadow-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all [ime-mode:active]"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      {/* Table */}
      <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm overflow-hidden no-print">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left whitespace-nowrap">
          <thead>
            <tr className="bg-slate-50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
              {isSelectionMode && (
                <th className="px-6 py-5 w-12 text-center">
                  <button onClick={toggleSelectAll} className="p-1 hover:bg-slate-200 rounded-lg transition-colors">
                    {selectedIds.length === filteredStudents.length && filteredStudents.length > 0 
                      ? <CheckSquare className="text-indigo-500" size={20} /> 
                      : <Square className="text-slate-300" size={20} />}
                  </button>
                </th>
              )}
              <th className="px-8 py-5">프로필/성명</th>
              <th className="px-6 py-5">성별/나이/생일</th>
              <th className="px-6 py-5">연락처/이메일</th>
              <th className="px-6 py-5">소속(교단/교회)</th>
              <th className="px-6 py-5">수강과목/명칭</th>
              <th className="px-6 py-5">구분/수강료</th>
              <th className="px-6 py-5 text-center">상태</th>
              <th className="px-8 py-5 text-center">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {filteredStudents.map((s) => (
              <tr key={s.id} className={`hover:bg-slate-50/50 transition-colors group ${selectedIds.includes(s.id) ? 'bg-indigo-50/20' : ''}`}>
                {isSelectionMode && (
                  <td className="px-6 py-5 text-center">
                    <button onClick={() => toggleSelectOne(s.id)}>
                      {selectedIds.includes(s.id) ? <CheckSquare className="text-indigo-500" size={20} /> : <Square className="text-slate-200" size={20} />}
                    </button>
                  </td>
                )}
                <td className="px-8 py-5">
                  <div className="flex items-center gap-4">
                    {s.photo ? (
                      <div className="relative w-10 h-10 rounded-xl overflow-hidden shadow-sm border border-slate-100">
                        <img src={getDriveImageUrl(s.photo)} referrerPolicy="no-referrer" alt={s.name} className="w-full h-full object-cover" />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-slate-100 text-slate-400 font-bold">
                        {s.name.charAt(0)}
                      </div>
                    )}
                    <div>
                      <p className="font-bold text-slate-800">{s.name}</p>
                      <p className="text-[10px] font-mono text-slate-400 uppercase tracking-tighter">#{s.id.slice(-6)}</p>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex flex-col">
                    <span className={`text-xs font-black ${s.gender === '남' ? 'text-blue-500' : 'text-pink-500'}`}>{s.gender} <span className="text-slate-400 text-[10px] font-bold">({s.age || calculateAge(s.birthDate || '')}세)</span></span>
                    <span className="text-[11px] text-slate-400 font-bold">{s.birthDate || '-'}</span>
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex flex-col">
                    <span className="text-sm font-bold text-slate-700">{s.phone}</span>
                    <span className="text-[10px] text-slate-400 font-medium">{s.email || '-'}</span>
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-slate-600">{s.church || '-'}</span>
                    <span className="text-[10px] text-slate-400 font-medium">{s.denomination || '-'}</span>
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex flex-col items-start gap-1">
                    <span className="px-2.5 py-1 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-black uppercase tracking-wider">{s.course || '미지정'}</span>
                    {s.feeName && <span className="text-[10px] text-slate-500 font-bold">{s.feeName}</span>}
                  </div>
                </td>
                <td className="px-6 py-5">
                  <div className="flex flex-col">
                    <span className="text-xs font-bold text-slate-600">{s.category || '-'}</span>
                    <span className="text-[10px] text-slate-400 font-medium">{s.tuitionFee ? `${s.tuitionFee.toLocaleString()}원` : '-'}</span>
                  </div>
                </td>
                <td className="px-6 py-5 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${getStatusBadgeStyle(s.status)}`}>{s.status}</span>
                </td>
                <td className="px-8 py-5 text-center">
                  <div className="flex justify-center gap-2">
                    <button 
                      onClick={() => {
                        setEditingStudent(s);
                        let bYear = '', bMonth = '', bDay = '';
                        if (s.birthDate) {
                            const parts = s.birthDate.split('-');
                            if (parts.length === 3) {
                                bYear = parts[0]; bMonth = parts[1]; bDay = parts[2];
                            }
                        }
                        setBirthYear(bYear); setBirthMonth(bMonth); setBirthDay(bDay);

                        setFormData({
                          name: s.name, gender: s.gender || '남', birthDate: s.birthDate || '',
                          age: s.age ? String(s.age) : calculateAge(s.birthDate || ''),
                          phoneRest: s.phone.replace('010-', '').replace(/-/g, ''), email: s.email || '',
                          school: s.school || '', 
                          postalCode: s.postalCode || '',
                          homeAddress: s.homeAddress || '',
                          denomination: s.denomination || '', church: s.church || '',
                          churchAddress: s.churchAddress || '', course: s.course || '',
                          motivation: s.motivation || '', status: s.status, photo: s.photo || '',
                          category: s.category || '',
                          tuitionFee: s.tuitionFee || '' as any,
                          feeName: s.feeName || '',
                          consent: s.consent || false
                        });
                        setIsModalOpen(true);
                      }}
                      className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-xl transition-all"
                    >
                      <Edit3 size={18} />
                    </button>
                    <button onClick={() => handleGoToRegistration(s)} className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition-all">
                      <ChevronRight size={18} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </div>

      {/* Registration Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 no-print">
          <div className="bg-white w-full max-w-2xl rounded-[2.5rem] shadow-2xl overflow-hidden animate-in zoom-in-95 border border-slate-100 flex flex-col max-h-[90vh]">
            <div className="px-8 py-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h2 className="text-xl font-black text-slate-800 tracking-tight">{editingStudent ? '수강생 프로필 수정' : '신규 수강생 통합 등록'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:bg-white rounded-xl active:scale-95 transition-all"><X size={20} /></button>
            </div>
            <form onSubmit={handleSave} className="p-8 space-y-8 overflow-y-auto custom-scrollbar">
              
              <div className="flex flex-col md:flex-row gap-8">
                {/* Photo Input */}
                <div className="flex flex-col items-center gap-3 shrink-0">
                  <div className="w-32 h-40 bg-slate-50 border-2 border-dashed border-slate-200 rounded-3xl flex flex-col items-center justify-center text-slate-300 overflow-hidden relative group">
                    {formData.photo ? (
                        <img src={getDriveImageUrl(formData.photo)} referrerPolicy="no-referrer" alt="Preview" className="w-full h-full object-cover" />
                    ) : (
                        <div className="flex flex-col items-center"><Folder size={32} className="text-blue-200 mb-2" /><span className="text-[9px] font-bold text-slate-400 text-center px-2">드라이브 연동</span></div>
                    )}
                    <label className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                        <CloudUpload size={24} className="mb-1" />
                        <span className="text-xs font-bold">사진 변경</span>
                        <input type="file" accept="image/*" className="hidden" onChange={handlePhotoSelect} />
                    </label>
                  </div>
                  <div className="text-center w-32"><p className="text-[10px] text-blue-500 font-bold bg-blue-50 px-2 py-1 rounded leading-tight">자동 연동 모드<br/><span className="text-slate-400 font-normal">구글 드라이브에<br/>[이름.jpg] 저장</span></p></div>
                </div>
                
                <div className="flex-1 grid grid-cols-2 gap-4">
                  <div className="space-y-1.5 col-span-2 sm:col-span-1"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">이름 <span className="text-rose-500">*</span></label><div className="relative"><User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300" size={16} /><input lang="ko" required type="text" className="w-full pl-10 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} /></div></div>
                  <div className="space-y-1.5 col-span-2 sm:col-span-1"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">성별</label><div className="flex bg-slate-50 p-1 rounded-2xl shadow-inner"><button type="button" onClick={() => setFormData({...formData, gender: '남'})} className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all ${formData.gender === '남' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400'}`}>남성</button><button type="button" onClick={() => setFormData({...formData, gender: '여'})} className={`flex-1 py-2.5 rounded-xl text-xs font-black transition-all ${formData.gender === '여' ? 'bg-pink-600 text-white shadow-lg' : 'text-slate-400'}`}>여성</button></div></div>
                  
                  {/* Birth Date Split Inputs */}
                  <div className="space-y-1.5 col-span-2 sm:col-span-1">
                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">생년월일</label>
                    <div className="flex items-center gap-1">
                        <div className="relative flex-1">
                            <input ref={yearRef} type="text" placeholder="YYYY" maxLength={4} className="w-full px-4 py-3.5 bg-slate-50 border-none rounded-l-2xl text-sm font-bold text-left shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:inactive] pl-4" value={birthYear} onFocus={(e) => e.target.select()} onChange={(e) => { const val = e.target.value.replace(/[^0-9]/g, ''); setBirthYear(val); if(val.length === 4) monthRef.current?.focus(); }} />
                        </div>
                        <div className="relative w-16">
                            <input ref={monthRef} type="text" placeholder="MM" maxLength={2} className="w-full px-2 py-3.5 bg-slate-50 border-none text-sm font-bold text-left shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:inactive] pl-3" value={birthMonth} onFocus={(e) => e.target.select()} onChange={(e) => { const val = e.target.value.replace(/[^0-9]/g, ''); setBirthMonth(val); if(val.length === 2) dayRef.current?.focus(); }} />
                        </div>
                        <div className="relative w-16">
                            <input ref={dayRef} type="text" placeholder="DD" maxLength={2} className="w-full px-2 py-3.5 bg-slate-50 border-none rounded-r-2xl text-sm font-bold text-left shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:inactive] pl-3" value={birthDay} onFocus={(e) => e.target.select()} onChange={(e) => setBirthDay(e.target.value.replace(/[^0-9]/g, ''))} />
                        </div>
                    </div>
                  </div>

                  {/* Auto Age */}
                  <div className="space-y-1.5 col-span-2 sm:col-span-1">
                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">만 나이 <span className="text-[9px] text-blue-400 font-bold">(자동계산)</span></label>
                    <div className="relative">
                      <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-blue-500 font-black text-xs uppercase tracking-widest">나이</div>
                      <input readOnly type="text" placeholder="생일 입력 시 자동" className="w-full pl-14 pr-4 py-3.5 bg-blue-50/30 border-none rounded-2xl text-sm font-black text-blue-700 shadow-inner outline-none cursor-default" value={formData.age ? `${formData.age} 세` : ''} />
                    </div>
                  </div>

                  <div className="space-y-1.5 col-span-2 sm:col-span-1"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">연락처 <span className="text-rose-500">*</span></label><div className="relative flex items-center"><span className="absolute left-3.5 text-xs font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-100 pointer-events-none">010</span><input required type="tel" className="w-full pl-20 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 font-mono [ime-mode:inactive]" placeholder="12345678" value={formData.phoneRest} onChange={handlePhoneChange} /></div></div>
                  
                  {/* Email Field */}
                  <div className="space-y-1.5 col-span-2 sm:col-span-1">
                    <label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">이메일</label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                      <input type="email" placeholder="example@email.com" className="w-full pl-10 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:inactive]" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} />
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="space-y-5">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2"><div className="w-1.5 h-4 bg-blue-500 rounded-full"></div><h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">주소 및 소속 정보</h3></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 col-span-2 sm:col-span-1"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">우편번호</label><div className="relative"><MapPin className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300" size={16} /><input lang="ko" type="text" placeholder="우편번호" className="w-full pl-10 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]" value={formData.postalCode} onChange={e => setFormData({...formData, postalCode: e.target.value})} /></div></div>
                  <div className="space-y-1.5 col-span-2"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">자택 주소</label><div className="relative"><Home className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300" size={16} /><input lang="ko" type="text" placeholder="거주지 상세 주소를 입력하세요" className="w-full pl-10 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]" value={formData.homeAddress} onChange={e => setFormData({...formData, homeAddress: e.target.value})} /></div></div>
                  <div className="space-y-1.5"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">학교 / 소속</label><div className="relative"><GraduationCap className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300" size={16} /><input lang="ko" type="text" placeholder="학교명 또는 소속" className="w-full pl-10 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]" value={formData.school} onChange={e => setFormData({...formData, school: e.target.value})} /></div></div>
                  <div className="space-y-1.5"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">수강과목</label><div className="relative"><Layers className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-300" size={16} /><select className="w-full pl-10 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 appearance-none cursor-pointer [ime-mode:active]" value={formData.course} onChange={e => setFormData({...formData, course: e.target.value})}><option value="">과목 선택</option>{courseOptions.map(c => (<option key={c} value={c}>{c}</option>))}</select><ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={16} /></div></div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-1.5"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">교단</label><input lang="ko" type="text" placeholder="예: 대한예수교장로회" className="w-full px-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]" value={formData.denomination} onChange={e => setFormData({...formData, denomination: e.target.value})} /></div>
                  <div className="space-y-1.5"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">교회명</label><input lang="ko" type="text" placeholder="출석 교회 입력" className="w-full px-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]" value={formData.church} onChange={e => setFormData({...formData, church: e.target.value})} /></div>
                  <div className="space-y-1.5 col-span-2"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">교회 주소</label><input lang="ko" type="text" placeholder="교회 위치/주소" className="w-full px-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]" value={formData.churchAddress} onChange={e => setFormData({...formData, churchAddress: e.target.value})} /></div>
                </div>
              </div>
              
              {/* 구분 & 수강료 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">수강명칭</label>
                  <div className="relative">
                    <Tag className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <input 
                      type="text" 
                      placeholder="수강명칭 입력" 
                      className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={formData.feeName}
                      onChange={(e) => setFormData({...formData, feeName: e.target.value})}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">구분</label>
                  <div className="relative">
                    <Tag className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <input 
                      type="text" 
                      placeholder="예: 일반, 장학생 등" 
                      className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={formData.category}
                      onChange={(e) => setFormData({...formData, category: e.target.value})}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">수강료</label>
                  <div className="relative">
                    <CreditCard className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                    <input 
                      type="number" 
                      placeholder="수강료 입력" 
                      className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border-none rounded-2xl text-sm font-bold focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                      value={formData.tuitionFee}
                      onChange={(e) => setFormData({...formData, tuitionFee: e.target.value})}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2"><label className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">지원 동기 및 신청 사유 (비고)</label><textarea rows={4} className="w-full px-5 py-4 bg-slate-50 border-none rounded-[1.5rem] text-sm font-bold text-slate-700 shadow-inner outline-none focus:ring-2 focus:ring-blue-500 resize-none leading-relaxed [ime-mode:active]" placeholder="지원 동기 또는 비고 사항을 자유롭게 작성해주세요." value={formData.motivation} onChange={e => setFormData({...formData, motivation: e.target.value})} /></div>
              
              <div className={`p-4 rounded-2xl border ${formData.consent ? 'bg-blue-50/50 border-blue-100' : 'bg-slate-50 border-slate-200'}`}>
                <p className="text-sm font-bold text-slate-700 mb-2">개인 정보 수집 및 이용 동의 <span className="text-rose-500">*</span></p>
                <div className="flex gap-6 mb-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" name="consent" checked={formData.consent} onChange={(e) => setFormData({...formData, consent: e.target.checked})} className="w-5 h-5 rounded text-blue-600 focus:ring-blue-500 border-slate-300" />
                    <span className={`text-sm font-bold ${formData.consent ? 'text-blue-700' : 'text-slate-500'}`}>개인 정보 수집 및 이용에 동의합니다</span>
                  </label>
                </div>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  수집항목: 이름, 생년월일, 연락처, 주소 등<br/>
                  수집목적: 수강생 관리 및 학사 운영, 안내 사항 전달
                </p>
              </div>

              <div className="pt-6 flex gap-3"><button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black transition-all active:scale-95 text-sm uppercase tracking-widest">취소</button><button type="submit" disabled={loading || uploading} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-black shadow-xl flex items-center justify-center gap-2 transition-all active:scale-95 shadow-blue-100 text-sm uppercase tracking-widest">{uploading ? <Loader2 className="animate-spin" size={18} /> : <CheckCircle2 size={18} />}{editingStudent ? '프로필 수정 완료' : '등록 완료'}</button></div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-sm:max-w-xs max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 animate-in zoom-in-95 shadow-2xl border border-slate-100">
            <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border-4 border-rose-100 shadow-inner"><Trash2 size={40} /></div>
            <div><h3 className="text-xl font-black text-slate-800 tracking-tight">정말 삭제하시겠습니까?</h3><p className="text-slate-500 mt-2 text-sm leading-relaxed px-4 font-medium">수강생 정보와 함께 연동된 모든 <strong>수납(통장잔액 조정), 등록, 미수(Invoices)</strong> 내역이 영구적으로 삭제됩니다.</p></div>
            <div className="flex gap-3 pt-2"><button onClick={() => setDeleteConfirmOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black active:scale-95 text-sm uppercase tracking-widest">아니오</button><button onClick={handleDelete} className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-black hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-100 text-sm uppercase tracking-widest">예</button></div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Students;
