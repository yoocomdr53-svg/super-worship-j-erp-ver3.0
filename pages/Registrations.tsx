
// ... (imports)
import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Plus, Search, Calendar, RefreshCw, X, CheckCircle2, Trash2, Edit3, CheckSquare, Square, User, BookOpen, GraduationCap, Loader2, Info, Coins, Camera, Video, Scan, Zap, AlertTriangle, Volume2, Sun, CloudUpload, Folder, FileText, Settings as SettingsIcon, Maximize2, Minimize2 } from 'lucide-react';
import jsQR from 'jsqr';
import { io, Socket } from '../socketClient';
import { Registration, Student, Payment } from '../types';
import { sheetService } from '../sheetService';
import { notifyTelegram } from '../telegramNotify';
import { MOCK_REGISTRATIONS, MOCK_PAYMENTS } from '../constants';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

// ... (existing constants & helpers)
const DEFAULT_COURSES = ["예배인도", "보컬", "어쿠스틱", "드럼", "일렉", "음향", "베이스"];

interface FeeItem {
  id: string;
  name: string;
  amount: number;
  category: string;
  startDate: string;
  endDate: string;
}

interface ScanResultState {
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
  studentName?: string;
}

const formatDate = (dateStr: string) => {
  if (!dateStr) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  try {
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  } catch (e) {
    return '';
  }
};

const speak = (message: string) => {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.lang = 'ko-KR'; 
    utterance.rate = 1.0; 
    utterance.pitch = 1.0; 
    utterance.volume = 1.0; 
    window.speechSynthesis.speak(utterance);
  }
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

interface RegistrationsProps {
  user: any;
}

const Registrations: React.FC<RegistrationsProps> = ({ user }) => {
  // ... (existing hooks)
  const location = useLocation();
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0); 
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [editingReg, setEditingReg] = useState<Registration | null>(null);
  
  // 데이터 상태
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]); 
  const [availableCourses, setAvailableCourses] = useState<string[]>(DEFAULT_COURSES);
  const [dynamicFees, setDynamicFees] = useState<FeeItem[]>([]);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isConnected, setIsConnected] = useState(false); // [New] Connection status

  // ... (camera refs)
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isPhotoWindowOpen, setIsPhotoWindowOpen] = useState(false);
  const [isPhotoFullScreen, setIsPhotoFullScreen] = useState(false);
  const [photoCapturedImage, setPhotoCapturedImage] = useState<string | null>(null);
  const [photoCameraLoading, setPhotoCameraLoading] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoOverlayMessage, setPhotoOverlayMessage] = useState<string>('');
  const [photoCountdownNumber, setPhotoCountdownNumber] = useState<number | null>(null);
  const [photoSelectedStudent, setPhotoSelectedStudent] = useState<Student | null>(null);
  const [photoSearchTerm, setPhotoSearchTerm] = useState('');
  const [photoFilterType, setPhotoFilterType] = useState<'all' | 'unsubmitted' | 'submitted'>('unsubmitted');
  
  const socketRef = useRef<Socket | null>(null);
  const photoStreamRef = useRef<MediaStream | null>(null);
  const photoSequenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const photoVideoRef = useRef<HTMLVideoElement>(null);
  const photoCanvasRef = useRef<HTMLCanvasElement>(null);
  const [scanResult, setScanResult] = useState<ScanResultState | null>(null);
  const [notification, setNotification] = useState<{ type: 'success' | 'error' | 'info' | 'warning', title: string, message: string, onConfirm?: () => void } | null>(null);
  const lastScannedDataRef = useRef<string | null>(null);

  const studentsRef = useRef<Student[]>([]);
  const registrationsRef = useRef<any[]>([]);
  const paymentsRef = useRef<Payment[]>([]); 
  const dynamicFeesRef = useRef<FeeItem[]>([]);
  const availableCoursesRef = useRef<string[]>([]);
  const scanResultRef = useRef<ScanResultState | null>(null);

  const [scannerPos, setScannerPos] = useState({ x: 20, y: 80 });
  const [scannerSize, setScannerSize] = useState({ width: 320, height: 450 });
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const resizeStart = useRef({ width: 0, height: 0, x: 0, y: 0 });

  const [photoWindowPos, setPhotoWindowPos] = useState({ x: 20, y: 80 });
  const [photoWindowSize, setPhotoWindowSize] = useState({ width: 400, height: 600 });
  const [isPhotoDragging, setIsPhotoDragging] = useState(false);
  const [isPhotoResizing, setIsPhotoResizing] = useState(false);
  const photoDragOffset = useRef({ x: 0, y: 0 });
  const photoResizeStart = useRef({ width: 0, height: 0, x: 0, y: 0 });

  // Initialize positions to be centered on small screens or reasonable defaults
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      
      setScannerPos(prev => ({
        x: Math.max(0, Math.min(prev.x, width - 320)),
        y: Math.max(0, Math.min(prev.y, height - 100))
      }));
      setPhotoWindowPos(prev => ({
        x: Math.max(0, Math.min(prev.x, width - 320)),
        y: Math.max(0, Math.min(prev.y, height - 100))
      }));
    };

    const width = window.innerWidth;
    const height = window.innerHeight;
    
    // Default positions based on screen size
    if (width < 768) {
      // Mobile: Center them
      setScannerPos({ x: (width - Math.min(width * 0.9, 320)) / 2, y: 80 });
      setPhotoWindowPos({ x: (width - Math.min(width * 0.9, 320)) / 2, y: 120 });
    } else if (width < 1024) {
      // Tablet: Better distribution
      setScannerPos({ x: 20, y: 80 });
      setPhotoWindowPos({ x: width - 360, y: 80 });
    } else {
      // Desktop: Spread them out
      setScannerPos({ x: 20, y: 80 });
      setPhotoWindowPos({ x: Math.min(width - 420, 450), y: 80 });
    }

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // [New] Socket.io connection for real-time QR scan sync
  const processQrScanRef = useRef<any>(null);

  useEffect(() => {
    if (!user) return;

    // Connect to the same host as the app
    const socket = io();
    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('Connected to real-time server');
      setIsConnected(true);
    });

    socket.on('disconnect', () => {
      console.log('Disconnected from real-time server');
      setIsConnected(false);
    });

    return () => {
      socket.disconnect();
    };
  }, [user]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.resize-handle')) return;
    setIsDragging(true);
    dragOffset.current = {
      x: e.clientX - scannerPos.x,
      y: e.clientY - scannerPos.y
    };
  };

  const handleResizeDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsResizing(true);
    resizeStart.current = {
      width: scannerSize.width,
      height: scannerSize.height,
      x: e.clientX,
      y: e.clientY
    };
  };

  const handlePhotoMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.resize-handle')) return;
    setIsPhotoDragging(true);
    photoDragOffset.current = {
      x: e.clientX - photoWindowPos.x,
      y: e.clientY - photoWindowPos.y
    };
  };

  const handlePhotoResizeDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsPhotoResizing(true);
    photoResizeStart.current = {
      width: photoWindowSize.width,
      height: photoWindowSize.height,
      x: e.clientX,
      y: e.clientY
    };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const newX = e.clientX - dragOffset.current.x;
        const newY = e.clientY - dragOffset.current.y;
        
        // Keep within bounds
        const boundedX = Math.max(0, Math.min(newX, window.innerWidth - (isFullScreen ? window.innerWidth : scannerSize.width)));
        const boundedY = Math.max(0, Math.min(newY, window.innerHeight - 100));

        setScannerPos({ x: boundedX, y: boundedY });
      }
      if (isResizing) {
        const deltaX = e.clientX - resizeStart.current.x;
        const deltaY = e.clientY - resizeStart.current.y;
        
        const newWidth = Math.max(280, Math.min(resizeStart.current.width + deltaX, window.innerWidth - scannerPos.x - 20));
        const newHeight = Math.max(350, Math.min(resizeStart.current.height + deltaY, window.innerHeight - scannerPos.y - 20));
        
        setScannerSize({ width: newWidth, height: newHeight });
      }
      if (isPhotoDragging) {
        const newX = e.clientX - photoDragOffset.current.x;
        const newY = e.clientY - photoDragOffset.current.y;

        // Keep within bounds
        const boundedX = Math.max(0, Math.min(newX, window.innerWidth - (isPhotoFullScreen ? window.innerWidth : photoWindowSize.width)));
        const boundedY = Math.max(0, Math.min(newY, window.innerHeight - 100));

        setPhotoWindowPos({ x: boundedX, y: boundedY });
      }
      if (isPhotoResizing) {
        const deltaX = e.clientX - photoResizeStart.current.x;
        const deltaY = e.clientY - photoResizeStart.current.y;
        
        const newWidth = Math.max(300, Math.min(photoResizeStart.current.width + deltaX, window.innerWidth - photoWindowPos.x - 20));
        const newHeight = Math.max(400, Math.min(photoResizeStart.current.height + deltaY, window.innerHeight - photoWindowPos.y - 20));
        
        setPhotoWindowSize({ width: newWidth, height: newHeight });
      }
    };
    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
      setIsPhotoDragging(false);
      setIsPhotoResizing(false);
    };

    if (isDragging || isResizing || isPhotoDragging || isPhotoResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, isResizing, isPhotoDragging, isPhotoResizing, photoWindowSize, photoWindowPos, scannerSize, scannerPos]);

  useEffect(() => { studentsRef.current = students; }, [students]);
  useEffect(() => { registrationsRef.current = registrations; }, [registrations]);
  useEffect(() => { paymentsRef.current = payments; }, [payments]);
  useEffect(() => { dynamicFeesRef.current = dynamicFees; }, [dynamicFees]);
  useEffect(() => { availableCoursesRef.current = availableCourses; }, [availableCourses]);
  useEffect(() => { scanResultRef.current = scanResult; }, [scanResult]);

  const [formData, setFormData] = useState({
    studentId: '',
    studentName: '',
    courseName: '',
    startDate: new Date().toISOString().split('T')[0],
    endDate: new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString().split('T')[0],
    feeName: '',
    feeType: '개인',
    monthlyFee: '0',
    category: '',
    status: '등록' as '등록' | '환불' | '활성' | '보류',
    note: '',
    photo: '',
    consent: false
  });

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

  const fetchData = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const connected = sheetService.isConnected();
    setIsConnected(connected);
    
    try {
      if (connected) {
        const result = await sheetService.fetchMultiple(['Registrations', 'Students', 'Classes', 'Fees', 'Payments'], force);

        if (result) {
          if (result.Registrations) {
            const mapped = result.Registrations.map((item: any) => ({
              id: String(getValue(item, ["등록ID", "id"]) || ""),
              studentId: String(getValue(item, ["수강생번호", "studentId"]) || ""),
              studentName: String(getValue(item, ["성명", "학생명", "studentName"]) || ""),
              courseName: String(getValue(item, ["수강강좌", "courseName"]) || ""),
              feeName: String(getValue(item, ["수강명칭", "feeName"]) || ""),
              category: String(getValue(item, ["구분", "분류", "카테고리", "유형", "구 분", "category"]) || "").trim(),
              startDate: formatDate(String(getValue(item, ["시작일", "startDate"]) || "")),
              endDate: formatDate(String(getValue(item, ["종료일", "endDate"]) || "")),
              monthlyFee: Number(String(getValue(item, ["수강료", "월수강료", "금액", "수 강 료", "monthlyFee"]) || "0").replace(/[^0-9.-]+/g, "")),
              discount: 0,
              status: (getValue(item, ["상태", "status"]) || "등록") as any,
              note: String(getValue(item, ["비고", "메모", "note"]) || "")
            }));
            setRegistrations(mapped);
          }

          if (result.Students) {
            const mappedStu = result.Students.map((item: any, index: number) => ({
              id: String(getValue(item, ["수강생번호", "id", "번호"]) || `PENDING-${index}`),
              name: String(getValue(item, ["성명", "학생명", "성함", "이름"]) || ""),
              phone: String(getValue(item, ["전화번호", "연락처", "휴대폰"]) || ""),
              course: String(getValue(item, ["수강과목", "과목", "course"]) || ""),
              status: String(getValue(item, ["상태", "status"]) || ""),
              photo: String(getValue(item, ["사진", "photo"]) || "").trim(),
              category: String(getValue(item, ["구분", "분류", "카테고리", "유형", "구 분", "category"]) || "").trim(),
              tuitionFee: Number(String(getValue(item, ["수강료", "월수강료", "금액", "수 강 료", "tuitionFee"]) || "0").replace(/[^0-9.-]+/g, ""))
            }));
            setStudents(mappedStu as any);
          }

          if (result.Classes) {
            const dynamicCourses = result.Classes.map((c: any) => String(c["수강과목"] || c.name || "").trim()).filter(name => name.length > 0);
            if (dynamicCourses.length > 0) setAvailableCourses(Array.from(new Set(dynamicCourses)));
          }

          if (result.Fees) {
            const mappedFees = result.Fees.map((f: any) => ({
              id: String(f["항목ID"] || ""),
              name: String(f["수강명칭"] || ""),
              amount: Number(String(f["기본수강료"] || "0").replace(/[^0-9.-]+/g, "")),
              category: String(f["카테고리"] || ""),
              startDate: formatDate(String(f["시작날짜"] || "")), 
              endDate: formatDate(String(f["종료날짜"] || ""))
            })).filter(f => f.name !== "");
            setDynamicFees(mappedFees);
          }

          if (result.Payments) {
            const mappedPayments = result.Payments.map((p: any) => ({
                id: String(p["결제ID"] || p.id || ""),
                studentId: String(p["수강생번호"] || p.studentId || ""),
                studentName: String(p["성명"] || p["학생명"] || p.studentName || ""),
                registrationId: String(p["등록ID"] || p.registrationId || ""),
                type: String(p["구분"] || p.type || "수납"),
                status: (p["상태"] || p.status || "완료") as any
            }));
            setPayments(mappedPayments as any);
          }
        }
      } else {
        setRegistrations(MOCK_REGISTRATIONS as any);
        setAvailableCourses(DEFAULT_COURSES);
        setDynamicFees([
          { id: 'F1', name: '26년CBN찬양학교', amount: 150000, category: '개인', startDate: '2024-01-01', endDate: '2025-12-31' },
          { id: 'F2', name: '26년CBN찬양학교', amount: 130000, category: '단체', startDate: '2024-01-01', endDate: '2025-12-31' }
        ]);
        setPayments(MOCK_PAYMENTS);
      }
    } catch (error) {
      console.error("Data fetch error:", error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, ['Registrations', 'Students', 'Payments']);

  // ... (rest of the file: compressImage, handlePhotoSelect, processQrScan, camera useEffect, handleStudentSelect, handleSave, handleDelete)
  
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
          if (width > height) { if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; } } 
          else { if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; } }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.8));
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
            setUploading(false);
        }
    }
  };

  const processQrScan = async (scannedData: string, isFromSocket: boolean = false) => {
    let studentId = String(scannedData).trim();
    
    // Check if it's a URL
    try {
        if (studentId.startsWith('http')) {
            const url = new URL(studentId);
            const idParam = url.searchParams.get('id');
            if (idParam) {
                studentId = idParam.trim();
            } else {
                // If it's a URL but no 'id' param, maybe the last path segment is the ID
                const parts = url.pathname.split('/').filter(Boolean);
                if (parts.length > 0) {
                    studentId = parts[parts.length - 1].trim();
                }
            }
        }
    } catch(e) {}

    // Check if it's JSON
    try { 
        const parsed = JSON.parse(scannedData); 
        if (parsed.id) studentId = String(parsed.id).trim(); 
        else if (parsed.studentId) studentId = String(parsed.studentId).trim();
        else if (parsed.수강생번호) studentId = String(parsed.수강생번호).trim();
    } catch(e) {}
    
    // Clean up the target ID for comparison
    const targetId = studentId.toLowerCase().replace(/\s+/g, '');
    const targetPhone = studentId.replace(/[^0-9]/g, '');

    // Find all matching students
    const matchedStudents = studentsRef.current.filter(s => {
        const sId = String(s.id).trim().toLowerCase();
        const sName = String(s.name).trim().toLowerCase();
        
        // Exact match (ID or Name)
        if (sId === targetId || sName === targetId) return true;
        
        return false;
    });
    
    if (matchedStudents.length === 0) {
        console.warn(`QR Scan failed. No match for: "${studentId}"`);
        speak("등록불가"); 
        setScanResult({ type: 'error', message: `등록불가 (학생정보 없음)`, studentName: 'Unknown' });
        setTimeout(() => { setScanResult(null); lastScannedDataRef.current = null; }, 3000);
        return;
    }

    // If multiple students match, prefer the one with exactly matching ID
    let student = matchedStudents[0];
    if (matchedStudents.length > 1) {
        const exactIdMatch = matchedStudents.find(s => String(s.id).trim().toLowerCase() === targetId);
        if (exactIdMatch) student = exactIdMatch;
    }

    // Check conditions for registration
    // 0. Is already registered?
    if (student.status === '재원') {
        const existingReg = registrationsRef.current.find(r => r.studentId === student.id && r.status === '등록');
        if (existingReg) {
            const msg = "등록완료된 수강생입니다.";
            speak("등록완료했습니다");
            setScanResult({ type: 'info', message: msg, studentName: student.name });
            setTimeout(() => { setScanResult(null); lastScannedDataRef.current = null; }, 3000);
            return;
        }
    }

    // Criteria met: Open registration form
    setScanResult({ type: 'success', message: '인증 성공! 등록 폼을 엽니다.', studentName: student.name });
    
    setTimeout(() => {
        setScanResult(null);
        lastScannedDataRef.current = null;
        
        const courseToSet = student.course || availableCoursesRef.current[0] || "일반과정";
        setFormData({
            studentId: student.id,
            studentName: student.name,
            courseName: courseToSet,
            startDate: new Date().toISOString().split('T')[0],
            endDate: new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString().split('T')[0],
            feeName: '', feeType: '개인', monthlyFee: '0', category: '', 
            status: '등록',
            note: 'QR 인증 등록',
            photo: student.photo || '',
            consent: false
        });
        setIsModalOpen(true);
        speak(`${student.name}님 등록 폼을 열었습니다.`);
    }, 1500);
  };

  useEffect(() => {
    processQrScanRef.current = processQrScan;
  }, [processQrScan]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let animationFrameId: number;
    const scanQRCode = () => {
      if (scanResultRef.current) { animationFrameId = requestAnimationFrame(scanQRCode); return; }
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
        if (video.videoWidth === 0 || video.videoHeight === 0) { animationFrameId = requestAnimationFrame(scanQRCode); return; }
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          const scale = Math.min(1, 640 / video.videoWidth);
          canvas.width = video.videoWidth * scale; canvas.height = video.videoHeight * scale;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          try {
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: "dontInvert" });
            if (code && code.data && code.data !== lastScannedDataRef.current) {
                  lastScannedDataRef.current = code.data;
                  processQrScan(code.data);
            }
          } catch (e) {}
        }
      }
      animationFrameId = requestAnimationFrame(scanQRCode);
    };
    if (isCameraOpen) {
      setScanResult(null); lastScannedDataRef.current = null;
      
      // Force refresh data to ensure we have the latest students before scanning
      fetchData(['Students', 'Payments', 'Registrations'], true);

      navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } } }).then(s => {
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            const playPromise = videoRef.current.play();
            if (playPromise !== undefined) {
              playPromise.catch(e => {});
            }
            requestAnimationFrame(scanQRCode);
          }
      }).catch(e => setIsCameraOpen(false));
    }
    return () => { if (stream) stream.getTracks().forEach(track => track.stop()); cancelAnimationFrame(animationFrameId); };
  }, [isCameraOpen]); 

  const startPhotoAutoCaptureSequence = () => {
    if (photoSequenceTimerRef.current) clearTimeout(photoSequenceTimerRef.current);
    setPhotoOverlayMessage("카메라 정면을 바라보세요");
    setPhotoCountdownNumber(null);
    photoSequenceTimerRef.current = setTimeout(() => {
        setPhotoOverlayMessage("");
        let count = 3;
        setPhotoCountdownNumber(count);
        const runCountdown = () => {
            photoSequenceTimerRef.current = setTimeout(() => {
                count--;
                if (count > 0) {
                    setPhotoCountdownNumber(count);
                    runCountdown();
                } else {
                    setPhotoCountdownNumber(null);
                    capturePhotoInWindow();
                }
            }, 1000);
        };
        runCountdown();
    }, 2000);
  };

  const startPhotoCamera = async () => {
    stopPhotoCamera();
    setPhotoCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } 
      });
      photoStreamRef.current = stream;
      if (photoVideoRef.current) {
        photoVideoRef.current.srcObject = stream;
        photoVideoRef.current.onloadedmetadata = () => {
            const playPromise = photoVideoRef.current?.play();
            if (playPromise !== undefined) {
              playPromise.catch(e => {
                if (e.name !== 'AbortError') console.error("Play error:", e);
              });
            }
            setPhotoCameraLoading(false);
            startPhotoAutoCaptureSequence();
        };
      }
    } catch (err) {
      console.error(err);
      setPhotoCameraLoading(false);
    }
  };

  const stopPhotoCamera = () => {
    if (photoSequenceTimerRef.current) {
        clearTimeout(photoSequenceTimerRef.current);
        photoSequenceTimerRef.current = null;
    }
    setPhotoOverlayMessage('');
    setPhotoCountdownNumber(null);
    if (photoStreamRef.current) {
      photoStreamRef.current.getTracks().forEach(track => track.stop());
      photoStreamRef.current = null;
    }
    if (photoVideoRef.current) {
        photoVideoRef.current.srcObject = null;
    }
  };

  const capturePhotoInWindow = () => {
    if (photoVideoRef.current && photoCanvasRef.current) {
      const video = photoVideoRef.current;
      const canvas = photoCanvasRef.current;
      const context = canvas.getContext('2d');
      if (context && video.videoWidth > 0 && video.videoHeight > 0) {
        const MAX_WIDTH = 1080; // 해상도 상향 (기존 400)
        const MAX_HEIGHT = 1080;
        let width = video.videoWidth;
        let height = video.videoHeight;
        if (width > height) { if (width > MAX_WIDTH) { height *= MAX_WIDTH / width; width = MAX_WIDTH; } } 
        else { if (height > MAX_HEIGHT) { width *= MAX_HEIGHT / height; height = MAX_HEIGHT; } }
        canvas.width = width; canvas.height = height;
        context.translate(width, 0);
        context.scale(-1, 1);
        context.drawImage(video, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.9) /* 화질 상향 (기존 0.5) */;
        setPhotoCapturedImage(dataUrl);
        stopPhotoCamera();
      }
    }
  };

  const handlePhotoDriveUpload = async () => {
    if (!photoSelectedStudent || !photoCapturedImage) return;
    if (!sheetService.isConnected()) {
        setNotification({ type: 'warning', title: '연동 필요', message: '구글 시트/드라이브 연동이 필요합니다.' });
        return;
    }
    setPhotoUploading(true);
    try {
        const fileName = `${photoSelectedStudent.name}_${photoSelectedStudent.id}.jpg`;
        const uploadRes = await sheetService.uploadImage(photoSelectedStudent.id, fileName, photoCapturedImage, 'student');
        if (uploadRes.success && uploadRes.url) {
            const latestData = await sheetService.fetchTable<any>('Students', true);
            const currentStudentRow = latestData?.find((item: any) => {
                const itemId = String(item["수강생번호"] || item["수강생번"] || item["id"] || item["ID"] || item["Student ID"] || "").trim();
                return itemId === photoSelectedStudent.id;
            });
            let updatePayload = currentStudentRow ? { ...currentStudentRow } : { ...((photoSelectedStudent as any)._raw || {}) };
            updatePayload["사진"] = uploadRes.url;
            updatePayload["photo"] = uploadRes.url;
            updatePayload["수강생번호"] = photoSelectedStudent.id;
            delete updatePayload['_row'];
            delete updatePayload['_rowIndex'];
            await sheetService.sendAction('Students', 'update', updatePayload);
            setStudents(prev => prev.map(s => s.id === photoSelectedStudent.id ? {...s, photo: uploadRes.url!} : s));
            setPhotoSelectedStudent(prev => prev ? {...prev, photo: uploadRes.url!} : null);
            setNotification({ type: 'success', title: '업로드 완료', message: '사진이 저장되었습니다.' });
            speak("사진이 저장되었습니다");
        } else {
            setNotification({ type: 'error', title: '업로드 실패', message: uploadRes.message || '업로드 중 오류가 발생했습니다.' });
        }
    } catch (e: any) {
        console.error("Drive upload error:", e);
        setNotification({ type: 'error', title: '오류', message: e.message || 'Unknown error' });
    } finally {
        setPhotoUploading(false);
    }
  };

  useEffect(() => {
    if (isPhotoWindowOpen && photoSelectedStudent) {
        setPhotoCapturedImage(null);
        startPhotoCamera();
    } else {
        stopPhotoCamera();
    }
    return () => stopPhotoCamera();
  }, [isPhotoWindowOpen, photoSelectedStudent?.id]);

  const handleStudentSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setFormData(prev => ({ ...prev, studentName: val }));
    const student = students.find(s => s.name === val || `${s.name} (${s.phone ? s.phone.slice(-4) : s.id})` === val);
    if (student) {
      const updateData: any = { studentId: student.id, studentName: student.name, photo: student.photo || '' };
      
      // Pre-fill category and fee from student record if available
      if (student.category) updateData.category = student.category;
      if (student.tuitionFee) updateData.monthlyFee = String(student.tuitionFee);

      if (student.course && student.course.trim() !== '') {
         updateData.courseName = student.course!;
      } else {
          const studentRegs = registrations.filter(r => r.studentId === student.id);
          const lastReg = studentRegs.sort((a, b) => (a.id > b.id ? -1 : 1))[0];
          if (lastReg) {
            if (lastReg.courseName) updateData.courseName = lastReg.courseName;
            if (!updateData.category && lastReg.category) updateData.category = lastReg.category;
            if (!updateData.monthlyFee && lastReg.monthlyFee) updateData.monthlyFee = String(lastReg.monthlyFee);
          }
      }
      setFormData(prev => ({ ...prev, ...updateData }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.studentId) { 
      setNotification({ type: 'warning', title: '입력 오류', message: '유효한 학생을 선택해주세요.' });
      return; 
    }
    
    // Check Registration Criteria (Must have completed payment or already be '재원')
    const student = students.find(s => s.id === formData.studentId);
    const hasCompletedPayment = payments.some(p => 
        (p.studentId === formData.studentId && p.studentName === formData.studentName) && 
        (p.status === '완료' || p.status === '결제완료')
    );
    
    if (student?.status !== '재원' && !hasCompletedPayment) {
        setNotification({ type: 'error', title: '등록 불가', message: '수납이 완료되지 않았습니다.' });
        speak("등록불가");
        return;
    }

    if (!editingReg) {
      const isDuplicate = registrations.some(r => r.studentId === formData.studentId && r.courseName === formData.courseName && r.status !== '환불');
      if (isDuplicate) { 
        setNotification({ type: 'warning', title: '중복 등록', message: '현재 등록되어 있습니다. 확인하시고 다시 진행해주십시오' });
        return; 
      }
    }

    setLoading(true);
    setUploadProgress(0);
    const timer = setInterval(() => { setUploadProgress(prev => { if (prev >= 90) return prev; return prev + Math.random() * 20; }); }, 50);

    const isEdit = !!editingReg;
    const regId = isEdit ? editingReg!.id : `REG-${Date.now().toString().slice(-6)}`;
    
    let finalPhotoUrl = formData.photo;
    let photoUpdated = false;

    if (sheetService.isConnected() && formData.photo && formData.photo.startsWith('data:image')) {
        try {
            setUploadProgress(20);
            const uploadRes = await sheetService.uploadImage(formData.studentId, `${formData.studentName}_${formData.studentId}.jpg`, formData.photo, 'student');
            if (uploadRes.success && uploadRes.url) { finalPhotoUrl = uploadRes.url; photoUpdated = true; setUploadProgress(40); }
        } catch (e) {}
    }

    const regData: Registration = {
      id: regId,
      studentId: formData.studentId,
      studentName: formData.studentName,
      courseName: formData.courseName,
      feeName: formData.feeName,
      category: formData.category,
      startDate: formData.startDate,
      endDate: formData.endDate,
      monthlyFee: Number(formData.monthlyFee),
      discount: 0,
      status: formData.status as any,
      note: formData.note 
    };

    if (isEdit) setRegistrations(prev => prev.map(r => r.id === regId ? regData : r));
    else setRegistrations(prev => [regData, ...prev]);
    
    if (regData.status === '등록') {
        setStudents(prev => prev.map(s => s.id === regData.studentId ? { 
          ...s, 
          status: '재원', 
          course: regData.courseName,
          // category: regData.category, // Do not overwrite category
          // tuitionFee: regData.monthlyFee, // Do not overwrite tuitionFee
          photo: finalPhotoUrl || s.photo 
        } : s));
    } else {
        setStudents(prev => prev.map(s => s.id === regData.studentId ? { 
          ...s, 
          course: regData.courseName,
          // category: regData.category, // Do not overwrite category
          // tuitionFee: regData.monthlyFee, // Do not overwrite tuitionFee
          photo: photoUpdated ? finalPhotoUrl : s.photo 
        } : s));
    }

    setIsModalOpen(false);
    setEditingReg(null);
    setUploadProgress(100);
    clearInterval(timer);
    
    setNotification({ type: 'success', title: '등록 완료', message: '등록되었습니다' });
    speak("등록완료했습니다");

    if (sheetService.isConnected()) {
      const sheetData: any = {
        "등록ID": regId,
        "수강생번호": regData.studentId,
        "성명": regData.studentName,
        "수강강좌": regData.courseName,
        "수강명칭": regData.feeName,
        "구분": regData.category,
        "시작일": regData.startDate,
        "종료일": regData.endDate,
        "수강료": regData.monthlyFee,
        "상태": regData.status,
        "비고": regData.note 
      };
      
      // Background sync to prevent UI blocking
      (async () => {
          try {
              if (photoUpdated) await sheetService.sendAction('Students', 'update', { "수강생번호": formData.studentId, "사진": finalPhotoUrl });
              const saved = await sheetService.sendAction('Registrations', isEdit ? 'update' : 'add', sheetData);
              if (saved && !isEdit) {
                  notifyTelegram('notify-registration', {
                      name: regData.studentName,
                      course: regData.courseName,
                      startDate: regData.startDate,
                      endDate: regData.endDate,
                      status: regData.status
                  });
              }
              
              const studentUpdateData: any = { 
                  "수강생번호": regData.studentId, 
                  // "구분": regData.category, // Do not overwrite category
                  // "수강료": regData.monthlyFee, // Do not overwrite tuition fee
                  "수강과목": regData.courseName
              };
              if (regData.status === '등록') studentUpdateData["상태"] = "재원";
              
              await sheetService.sendAction('Students', 'update', studentUpdateData);

              fetchData(['Registrations', 'Students', 'Payments'], true);
          } catch (err) {}
      })();
    }

    const needsPhoto = !finalPhotoUrl;

    if (needsPhoto) {
      setNotification({
        type: 'info',
        title: '사진 누락',
        message: '프로필 사진이 없습니다.\n지금 바로 사진을 촬영하시겠습니까?',
        onConfirm: () => {
          const student = students.find(s => s.id === formData.studentId);
          if (student) {
            setPhotoSelectedStudent(student);
            setIsPhotoWindowOpen(true);
          }
        }
      });
    }
    
    setTimeout(() => { 
        setLoading(false); 
        setUploadProgress(0); 
    }, 200);
  };

  const handleDelete = async () => {
    if (selectedIds.length === 0) return;
    setLoading(true); setUploadProgress(0);
    const timer = setInterval(() => setUploadProgress(p => p < 90 ? p + 10 : p), 100);

    const linkedPaymentsToDelete = payments.filter(p => selectedIds.includes(p.registrationId) && (p.status === '완료' || p.status === '결제완료' || p.status === '환불'));
    const linkedPaymentIds = linkedPaymentsToDelete.map(p => p.id);
    const regsToDelete = registrations.filter(r => selectedIds.includes(r.id));
    const studentIdsToCancel = [...new Set(regsToDelete.map(r => r.studentId))];

    setRegistrations(prev => prev.filter(r => !selectedIds.includes(r.id)));
    setPayments(prev => prev.filter(p => !linkedPaymentIds.includes(p.id)));
    setStudents(prev => prev.map(s => studentIdsToCancel.includes(s.id) ? { ...s, status: '취소' as any } : s));
    setDeleteConfirmOpen(false);
    
    if (sheetService.isConnected()) {
      try {
        const deleteRegPromises = selectedIds.map(id => sheetService.sendAction('Registrations', 'delete', { "등록ID": id }));
        const deletePayPromises = linkedPaymentIds.map(id => sheetService.sendAction('Payments', 'delete', { "결제ID": id }));
        const updateStudentPromises = studentIdsToCancel.map(id => sheetService.sendAction('Students', 'update', { "수강생번호": id, "상태": "취소" }));
        await Promise.all([...deleteRegPromises, ...deletePayPromises, ...updateStudentPromises]);
        setUploadProgress(100);
        speak(`삭제 완료`);
        await fetchData(['Registrations', 'Payments', 'Students'], true);
      } catch (err) {}
    } else {
         setUploadProgress(100);
    }
    clearInterval(timer);
    setTimeout(() => { setLoading(false); setUploadProgress(0); setSelectedIds([]); setIsDeleteMode(false); }, 500);
  };

  const filtered = registrations.filter(r => 
    (r.studentName || '').includes(searchTerm) || (r.courseName || '').includes(searchTerm) || (r.id || '').includes(searchTerm) || (r.note || '').includes(searchTerm)
  );

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length && filtered.length > 0) setSelectedIds([]);
    else setSelectedIds(filtered.map(r => r.id));
  };

  const uniqueFeeNames = Array.from(new Set(dynamicFees.map(f => f.name)));

  return (
    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500 pb-20 relative">
      {/* ... (Progress Bar - unchanged) ... */}
      {loading && (
        <div className="fixed inset-0 z-[300] bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center animate-in fade-in duration-200">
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
                    {uploadProgress < 100 ? '데이터 동기화 중...' : '완료되었습니다!'}
                </h3>
                <p className="text-xs font-bold text-slate-400">
                    클라우드 서버에 안전하게 저장하고 있습니다.<br/>({Math.round(uploadProgress)}%)
                </p>
            </div>
          </div>
        </div>
      )}

      {/* [New] Connection Warning Banner */}
      {!isConnected && (
        <div className="bg-rose-50 border border-rose-100 rounded-2xl p-4 flex items-center justify-between shadow-sm animate-pulse">
            <div className="flex items-center gap-3">
                <AlertTriangle className="text-rose-500" size={20} />
                <div>
                    <h3 className="text-sm font-bold text-rose-700">시스템 미연동 상태 (로컬 모드)</h3>
                    <p className="text-xs text-rose-600">데이터가 브라우저에만 임시 저장됩니다. 구글 시트와 연동하세요.</p>
                </div>
            </div>
            <button 
                onClick={() => navigate('/settings')}
                className="flex items-center gap-2 bg-white text-rose-600 px-4 py-2 rounded-xl text-xs font-bold shadow-sm hover:bg-rose-50 transition-all border border-rose-100"
            >
                <SettingsIcon size={14} /> 설정 바로가기
            </button>
        </div>
      )}

      {/* Main UI Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">수강등록</h1>
          <p className="text-slate-500 font-medium mt-1 font-bold italic underline decoration-blue-200 decoration-4 text-sm">학생의 수강 강좌와 개별 수강료 정책을 관리합니다.</p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {!isDeleteMode ? (
            <div className="flex flex-wrap gap-2 w-full">
              <button onClick={() => fetchData(true)} className="flex-1 sm:flex-none p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 shadow-sm active:scale-95 flex justify-center items-center shrink-0">
                <RefreshCw size={20} className={loading && uploadProgress === 0 ? 'animate-spin' : ''} />
              </button>
              <button onClick={() => setIsDeleteMode(true)} className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 py-2 bg-rose-50 text-rose-600 border border-rose-100 rounded-xl text-xs sm:text-sm font-bold hover:bg-rose-100 active:scale-95 whitespace-nowrap shrink-0">
                <Trash2 size={18} /> <span>삭제</span>
              </button>
              <button onClick={() => setIsCameraOpen(!isCameraOpen)} className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 py-2 border rounded-xl text-xs sm:text-sm font-bold transition-all active:scale-95 whitespace-nowrap shrink-0 ${isCameraOpen ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-600 border-emerald-100 hover:bg-emerald-100'}`}>
                <Scan size={18} /> QR 인증기
              </button>
              <button onClick={() => setIsPhotoWindowOpen(!isPhotoWindowOpen)} className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 py-2 border rounded-xl text-xs sm:text-sm font-bold transition-all active:scale-95 whitespace-nowrap shrink-0 ${isPhotoWindowOpen ? 'bg-blue-600 text-white border-blue-600' : 'bg-blue-50 text-blue-600 border-blue-100 hover:bg-blue-100'}`}>
                <Camera size={18} /> 사진촬영
              </button>
              <button onClick={() => {
                setEditingReg(null);
                setFormData({
                  studentId: '', studentName: '', courseName: availableCourses[0],
                  startDate: new Date().toISOString().split('T')[0],
                  endDate: new Date(new Date().setMonth(new Date().getMonth() + 1)).toISOString().split('T')[0],
                  feeName: '', feeType: '개인', monthlyFee: '0', category: '', status: '등록', photo: '', note: '', consent: false
                });
                setIsModalOpen(true);
              }} className="col-span-2 sm:col-auto flex items-center justify-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold hover:bg-blue-700 shadow-lg shadow-blue-100 active:scale-95 whitespace-nowrap">
                <Plus size={20} /> 수강 등록
              </button>
            </div>
          ) : (
            <div className="flex gap-2 w-full">
              <button onClick={() => { setIsDeleteMode(false); setSelectedIds([]); }} className="flex-1 px-5 py-2.5 bg-slate-100 text-slate-600 rounded-xl text-sm font-bold active:scale-95 hover:bg-slate-200">취소</button>
              <button disabled={selectedIds.length === 0} onClick={() => setDeleteConfirmOpen(true)} className="flex-[2] flex items-center justify-center gap-2 px-6 py-2.5 bg-rose-600 text-white rounded-xl text-sm font-bold shadow-lg shadow-rose-100 active:scale-95 disabled:opacity-50">
                <Trash2 size={18} /> {selectedIds.length}건 삭제 실행
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Table Section */}
      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-50 flex gap-4 bg-slate-50/30">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder="학생명, 강좌명, 비고 내용 검색..." 
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all shadow-sm [ime-mode:active]"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left whitespace-nowrap">
            <thead>
              <tr className="bg-slate-50/80 text-slate-400 text-[11px] font-bold uppercase tracking-widest border-b border-slate-100">
                {isDeleteMode && (
                  <th className="px-6 py-4 w-12 text-center">
                    <button onClick={toggleSelectAll} className="p-1 hover:bg-slate-200 rounded-lg transition-colors">
                      {selectedIds.length === filtered.length && filtered.length > 0
                        ? <CheckSquare size={20} className="text-rose-500" />
                        : <Square size={20} className="text-slate-300" />}
                    </button>
                  </th>
                )}
                <th className="px-6 py-4">등록 ID</th>
                <th className="px-6 py-4">학생명</th>
                <th className="px-6 py-4">수강 강좌</th>
                <th className="px-6 py-4">수강명칭</th>
                <th className="px-6 py-4">구분</th>
                <th className="px-6 py-4">수강료</th>
                <th className="px-6 py-4">비고</th> 
                <th className="px-6 py-4 text-center">상태</th>
                <th className="px-6 py-4 text-center">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.map((reg) => (
                <tr key={reg.id} className={`hover:bg-slate-50/50 transition-colors group ${selectedIds.includes(reg.id) ? 'bg-rose-50/30' : ''}`}>
                  {isDeleteMode && (
                    <td className="px-6 py-4 text-center">
                      <button onClick={() => setSelectedIds(prev => prev.includes(reg.id) ? prev.filter(i => i !== reg.id) : [...prev, reg.id])}>
                        {selectedIds.includes(reg.id) ? <CheckSquare size={20} className="text-rose-500" /> : <Square size={20} className="text-slate-300" />}
                      </button>
                    </td>
                  )}
                  <td className="px-6 py-4">
                    <span className="text-[10px] font-mono font-bold text-blue-500 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">{reg.id}</span>
                  </td>
                  <td className="px-6 py-4 font-bold text-slate-800">{reg.studentName}</td>
                  <td className="px-6 py-4">
                    <span className="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold">{reg.courseName}</span>
                  </td>
                  <td className="px-6 py-4 font-bold text-slate-700 text-xs">{reg.feeName}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${reg.category === '개인' ? 'bg-indigo-50 text-indigo-600' : 'bg-amber-50 text-amber-600'}`}>
                      {reg.category}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-black text-slate-700 text-sm">{(reg.monthlyFee || 0).toLocaleString()}원</td>
                  <td className="px-6 py-4">
                    <p className="text-xs text-slate-500 font-medium truncate max-w-[120px]" title={reg.note}>
                        {reg.note || '-'}
                    </p>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                      reg.status === '등록' ? 'bg-emerald-100 text-emerald-700' : 
                      reg.status === '활성' ? 'bg-blue-100 text-blue-700' : 
                      reg.status === '보류' ? 'bg-amber-100 text-amber-700' : 
                      'bg-rose-100 text-rose-700'
                    }`}>
                      {reg.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <div className="flex justify-center items-center gap-1">
                      <button 
                        onClick={() => navigate('/admissions', { state: { studentName: reg.studentName } })}
                        className="p-2 text-slate-300 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-all active:scale-90"
                      >
                        <GraduationCap size={18} />
                      </button>
                      <button onClick={() => { 
                        const stu = students.find(s => s.id === reg.studentId);
                        setEditingReg(reg); 
                        setFormData({
                          studentId: reg.studentId, studentName: reg.studentName, 
                          courseName: reg.courseName, startDate: reg.startDate, 
                          endDate: reg.endDate, feeName: reg.feeName || '',
                          feeType: reg.category === '단체' ? '단체' : '개인',
                          monthlyFee: String(reg.monthlyFee), category: reg.category || '',
                          status: reg.status,
                          note: reg.note || '', // Load existing note
                          photo: stu ? (stu.photo || '') : '',
                          consent: false
                        }); 
                        setIsModalOpen(true); 
                      }} className="p-2 text-slate-300 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all active:scale-90">
                        <Edit3 size={18} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 수강 등록/수정 모달 */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 no-print">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden animate-in zoom-in-95 border border-slate-100 flex flex-col max-h-[95vh]">
            <div className="px-8 py-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <h2 className="text-xl font-bold text-slate-800">{editingReg ? '수강 정보 수정' : '신규 수강 등록'}</h2>
              <button onClick={() => setIsModalOpen(false)} className="p-2 text-slate-400 hover:bg-white rounded-xl active:scale-95"><X size={20} /></button>
            </div>

            <form onSubmit={handleSave} className="p-8 space-y-5 overflow-y-auto custom-scrollbar">
              
              <div className="flex gap-4">
                  {/* Photo Upload Area */}
                  <div className="flex flex-col gap-2 shrink-0">
                    <div className="w-24 h-32 bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl flex flex-col items-center justify-center text-slate-300 overflow-hidden relative group">
                      {formData.photo ? (
                          <img src={getDriveImageUrl(formData.photo)} referrerPolicy="no-referrer" alt="Preview" className="w-full h-full object-cover" />
                      ) : (
                          <div className="flex flex-col items-center"><Folder size={24} className="text-blue-200 mb-1" /><span className="text-[8px] font-bold text-slate-400 text-center px-1">사진 업로드</span></div>
                      )}
                      <label className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                          <CloudUpload size={20} className="mb-1" />
                          <span className="text-[9px] font-bold">변경/등록</span>
                          <input type="file" accept="image/*" className="hidden" onChange={handlePhotoSelect} />
                      </label>
                    </div>
                    <button 
                      type="button"
                      onClick={() => {
                        if (formData.studentId) {
                          const student = students.find(s => s.id === formData.studentId);
                          if (student) {
                            setPhotoSelectedStudent(student);
                            setIsPhotoWindowOpen(true);
                          }
                        } else {
                          setIsPhotoWindowOpen(true);
                        }
                      }}
                      className="w-full py-1.5 bg-blue-50 text-blue-600 rounded-lg text-[10px] font-bold hover:bg-blue-100 transition-colors flex items-center justify-center gap-1"
                    >
                      <Camera size={12} /> 사진촬영 (창)
                    </button>
                  </div>

              <div className="space-y-2 flex-1">
                <label className="text-xs font-bold text-slate-500 ml-1 uppercase">학생 선택 <span className="text-rose-500">*</span></label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                  <input 
                    list="student-list"
                    required
                    placeholder="학생명을 검색하여 선택하세요"
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 shadow-inner outline-none focus:ring-2 focus:ring-blue-500 [ime-mode:active]"
                    value={formData.studentName}
                    onChange={handleStudentSelect}
                  />
                  <datalist id="student-list">
                    {students.map(s => (
                      <option key={s.id} value={`${s.name} (${s.phone ? s.phone.slice(-4) : s.id})`} />
                    ))}
                  </datalist>
                </div>
                <p className="text-[10px] text-slate-400 font-medium ml-1">
                    * 사진이 없는 경우 좌측 영역을 클릭하여 등록하세요.
                </p>
              </div>
              </div>

              {/* ... (Existing fields) ... */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase">수강 강좌</label>
                  <div className="relative">
                    <BookOpen className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                    <select 
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-sm cursor-pointer [ime-mode:active]" 
                      value={formData.courseName} 
                      onChange={(e) => setFormData({...formData, courseName: e.target.value})}
                    >
                      {availableCourses.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase">수강명칭</label>
                  <div className="relative">
                    <BookOpen className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                    <select 
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-sm cursor-pointer [ime-mode:active]" 
                      value={formData.feeName} 
                      onChange={(e) => {
                        const selectedFeeName = e.target.value;
                        const feePolicy = dynamicFees.find(f => f.name === selectedFeeName);
                        setFormData(prev => ({
                          ...prev,
                          feeName: selectedFeeName,
                          ...(feePolicy ? { monthlyFee: String(feePolicy.amount), category: feePolicy.category || prev.category } : {})
                        }));
                      }}
                    >
                      <option value="">수강명칭 선택</option>
                      {uniqueFeeNames.map(name => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase">구분 (분류)</label>
                  <select 
                    className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-sm cursor-pointer" 
                    value={formData.category} 
                    onChange={(e) => setFormData({...formData, category: e.target.value})}
                  >
                    <option value="">선택하세요</option>
                    <option value="개인">개인</option>
                    <option value="단체">단체</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase">수강료 (월)</label>
                  <div className="relative">
                    <Coins className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" size={16} />
                    <input 
                      type="number" 
                      placeholder="0" 
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold text-slate-700 outline-none shadow-sm" 
                      value={formData.monthlyFee} 
                      onChange={(e) => setFormData({...formData, monthlyFee: e.target.value})}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase">시작일</label>
                  <input type="date" className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-medium outline-none" value={formData.startDate} onChange={(e) => setFormData({...formData, startDate: e.target.value})} />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-500 ml-1 uppercase">종료일</label>
                  <input type="date" className="w-full px-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-medium outline-none" value={formData.endDate} onChange={(e) => setFormData({...formData, endDate: e.target.value})} />
                </div>
              </div>

              {/* [New] Note Input Field */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-500 ml-1 uppercase">비고 / 설명</label>
                <div className="relative">
                  <FileText className="absolute left-3 top-3 text-slate-300" size={16} />
                  <textarea 
                    rows={3}
                    placeholder="특이사항, 할인 사유, 상담 메모 등..." 
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-medium text-slate-700 outline-none shadow-inner resize-none [ime-mode:active]"
                    value={formData.note}
                    onChange={(e) => setFormData({...formData, note: e.target.value})}
                  />
                </div>
              </div>

              <div className={`flex items-start gap-3 p-4 rounded-2xl border mt-4 ${formData.consent ? 'bg-blue-50/50 border-blue-100' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center h-5 mt-0.5">
                  <input 
                    id="consent-reg" 
                    type="checkbox" 
                    required
                    checked={formData.consent}
                    onChange={(e) => setFormData({...formData, consent: e.target.checked})}
                    className={`w-4 h-4 bg-white border-slate-300 rounded focus:ring-2 cursor-pointer ${formData.consent ? 'text-blue-600 focus:ring-blue-500' : 'text-slate-400 focus:ring-slate-500'}`}
                  />
                </div>
                <div className="flex flex-col">
                  <label htmlFor="consent-reg" className={`text-sm font-bold cursor-pointer ${formData.consent ? 'text-blue-700' : 'text-slate-500'}`}>
                    개인 정보 수집 및 이용에 동의합니다 <span className="text-rose-500">*</span>
                  </label>
                  <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">
                    수집항목: 이름, 생년월일, 연락처, 주소 등<br/>
                    수집목적: 수강생 관리 및 학사 운영, 안내 사항 전달
                  </p>
                </div>
              </div>

              <div className="pt-4 flex gap-3 shrink-0">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold transition-all active:scale-95">취소</button>
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-4 bg-slate-200 text-slate-700 rounded-2xl font-bold transition-all active:scale-95">닫기</button>
                <button type="submit" disabled={loading || uploading} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-xl flex items-center justify-center gap-2 transition-all active:scale-95 shadow-blue-100">
                  <CheckCircle2 size={18} />
                  {editingReg ? '수정 사항 저장' : '등록확정'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      
      {/* ... (Camera & Delete Modals remain same) ... */}
      {isCameraOpen && (
        <div 
          style={{ 
            left: isFullScreen ? 0 : `${scannerPos.x}px`, 
            top: isFullScreen ? 0 : `${scannerPos.y}px`,
            width: isFullScreen ? '100vw' : `${scannerSize.width}px`,
            height: isFullScreen ? '100vh' : `${scannerSize.height}px`,
            maxHeight: isFullScreen ? '100vh' : '95vh'
          }}
          className={`fixed z-[500] bg-slate-900 ${isFullScreen ? '' : 'rounded-3xl border-4 border-slate-800 shadow-2xl'} overflow-hidden animate-in zoom-in-95 duration-200 select-none flex flex-col`}
        >
          {/* Header/Drag handle */}
          <div 
            onMouseDown={isFullScreen ? undefined : handleMouseDown}
            className={`p-4 bg-slate-800 flex items-center justify-between ${isFullScreen ? '' : 'cursor-move'}`}
          >
            <div className="flex items-center gap-3 text-white">
              <div className="p-1.5 bg-emerald-500/20 rounded-lg">
                <Scan size={18} className="text-emerald-400" />
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-black uppercase tracking-widest leading-none">QR Scanner</span>
                <span className="text-[9px] font-bold text-slate-400 mt-0.5">실시간 QR 인증 시스템</span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button 
                onClick={() => setIsFullScreen(!isFullScreen)} 
                className="p-2 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl transition-all"
                title={isFullScreen ? "창 모드로 전환" : "전체 화면으로 전환"}
              >
                {isFullScreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </button>
              <button onClick={() => { setIsCameraOpen(false); setIsFullScreen(false); }} className="p-2 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 rounded-xl transition-all">
                <X size={18} />
              </button>
            </div>
          </div>

          <div className={`relative bg-black flex-1 ${isFullScreen ? '' : 'aspect-square'}`}>
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover transform scale-x-[-1]" />
            <canvas ref={canvasRef} className="hidden" /> 
            
            {!scanResult && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className={`${isFullScreen ? 'w-64 h-64' : 'w-40 h-40'} border-2 border-white/20 rounded-3xl relative`}>
                  <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl -mt-1 -ml-1"></div>
                  <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl -mt-1 -mr-1"></div>
                  <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl -mb-1 -ml-1"></div>
                  <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-emerald-400 rounded-br-xl -mb-1 -mr-1"></div>
                  <div className="absolute top-1/2 left-0 right-0 h-1 bg-emerald-500/40 animate-pulse shadow-[0_0_15px_rgba(16,185,129,0.5)]"></div>
                </div>
              </div>
            )}

            {scanResult && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-black/70 backdrop-blur-md animate-in fade-in duration-200">
                <div className={`p-6 rounded-[2rem] shadow-2xl flex flex-col items-center gap-4 text-center mx-6 border-2 ${scanResult.type === 'success' ? 'bg-emerald-50 border-emerald-400' : scanResult.type === 'info' ? 'bg-blue-50 border-blue-400' : 'bg-rose-50 border-rose-400'}`}>
                  <div className={`p-4 rounded-full ${scanResult.type === 'success' ? 'bg-emerald-100 text-emerald-600' : scanResult.type === 'info' ? 'bg-blue-100 text-blue-600' : 'bg-rose-100 text-rose-600'}`}>
                    {scanResult.type === 'success' ? <CheckCircle2 size={32} /> : scanResult.type === 'info' ? <Info size={32} /> : <AlertTriangle size={32} />}
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-slate-800 mb-1">{scanResult.studentName}</h3>
                    <p className="text-xs font-bold text-slate-500 leading-relaxed">{scanResult.message}</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {!isFullScreen && (
            <div className="p-4 bg-slate-800/80 backdrop-blur-md border-t border-slate-700 relative">
              <p className="text-[10px] text-slate-400 font-bold text-center flex items-center justify-center gap-2">
                <Info size={12} className="text-blue-400" /> 상단 바를 드래그하여 이동하고, 우측 하단을 드래그하여 크기를 조절하세요.
              </p>
              {/* Resize Handle */}
              <div 
                onMouseDown={handleResizeDown}
                className="resize-handle absolute bottom-0 right-0 w-6 h-6 cursor-nwse-resize flex items-end justify-end p-1 group"
              >
                <div className="w-2 h-2 border-r-2 border-b-2 border-slate-600 group-hover:border-emerald-500 transition-colors"></div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Photo Capture Window */}
      {isPhotoWindowOpen && (
        <div 
          style={
            typeof window !== 'undefined' && window.innerWidth <= 768 
              ? { left: 0, top: 0, right: 0, bottom: 0, width: '100%', height: '100%', borderRadius: 0, borderWidth: 0 }
              : { 
                  left: isPhotoFullScreen ? 0 : `${photoWindowPos.x}px`, 
                  top: isPhotoFullScreen ? 0 : `${photoWindowPos.y}px`,
                  width: isPhotoFullScreen ? '100vw' : `${photoWindowSize.width}px`,
                  height: isPhotoFullScreen ? '100vh' : `${photoWindowSize.height}px`,
                  maxHeight: isPhotoFullScreen ? '100vh' : '95vh'
                }
          }
          className={`fixed z-[500] bg-slate-900 ${isPhotoFullScreen ? '' : 'rounded-3xl border-4 border-slate-800 shadow-2xl'} overflow-hidden animate-in zoom-in-95 duration-200 select-none flex flex-col`}
        >
          {/* Header/Drag handle */}
          <div 
            onMouseDown={isPhotoFullScreen ? undefined : handlePhotoMouseDown}
            className={`p-4 bg-slate-800 flex items-center justify-between shrink-0 ${isPhotoFullScreen ? '' : 'cursor-move'}`}
          >
            <div className="flex items-center gap-3 text-white">
              <div className="p-1.5 bg-blue-500/20 rounded-lg">
                <Camera size={18} className="text-blue-400" />
              </div>
              <div className="flex flex-col">
                <span className="text-[11px] font-black uppercase tracking-widest leading-none">Photo Capture</span>
                <span className="text-[9px] font-bold text-slate-400 mt-0.5">수강생 사진 촬영 시스템</span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button 
                onClick={() => setIsPhotoFullScreen(!isPhotoFullScreen)} 
                className="p-2 hover:bg-white/10 text-slate-400 hover:text-white rounded-xl transition-all hidden sm:block"
              >
                {isPhotoFullScreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
              </button>
              <button onClick={() => { setIsPhotoWindowOpen(false); setIsPhotoFullScreen(false); }} className="p-2 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 rounded-xl transition-all">
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar bg-slate-900 p-4 flex flex-col">
            {!photoSelectedStudent ? (
              <div className="space-y-4 flex-1 flex flex-col">
                <div className="relative shrink-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <input 
                    type="text" 
                    placeholder="학생 검색 (이름, ID)..." 
                    className="w-full pl-9 pr-4 py-2.5 bg-slate-800 border border-slate-700 rounded-xl text-xs text-white outline-none focus:ring-2 focus:ring-blue-500"
                    value={photoSearchTerm}
                    onChange={(e) => setPhotoSearchTerm(e.target.value)}
                  />
                </div>
                <div className="flex bg-slate-800 p-1 rounded-lg gap-1 shrink-0">
                  {(['unsubmitted', 'submitted', 'all'] as const).map(type => (
                    <button 
                      key={type}
                      onClick={() => setPhotoFilterType(type)}
                      className={`flex-1 py-1.5 rounded-md text-[10px] font-bold transition-all ${photoFilterType === type ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-700'}`}
                    >
                      {type === 'unsubmitted' ? '미제출' : type === 'submitted' ? '제출' : '전체'}
                    </button>
                  ))}
                </div>
                <div className="space-y-2 flex-1 overflow-y-auto custom-scrollbar pr-1 min-h-[200px]">
                  {students.filter(s => {
                    const matchesSearch = s.name.includes(photoSearchTerm) || s.id.includes(photoSearchTerm);
                    const hasPhoto = !!s.photo;
                    if (photoFilterType === 'unsubmitted') return matchesSearch && !hasPhoto;
                    if (photoFilterType === 'submitted') return matchesSearch && hasPhoto;
                    return matchesSearch;
                  }).map(student => (
                    <div 
                      key={student.id}
                      onClick={() => setPhotoSelectedStudent(student)}
                      className="p-3 bg-slate-800 hover:bg-slate-700 rounded-xl cursor-pointer transition-all border border-transparent hover:border-blue-500/30 flex items-center gap-3 shrink-0"
                    >
                      <div className="w-10 h-10 rounded-lg bg-slate-700 flex items-center justify-center overflow-hidden border border-slate-600 shrink-0">
                        {student.photo ? <img src={getDriveImageUrl(student.photo)} referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : <User className="text-slate-500" size={20} />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-white truncate">{student.name}</p>
                        <p className="text-[10px] text-slate-500 font-mono">{student.id}</p>
                      </div>
                      {student.photo && <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col gap-4">
                <div className="flex items-center justify-between bg-slate-800 p-3 rounded-2xl border border-slate-700 shrink-0">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-slate-700 flex items-center justify-center overflow-hidden border border-slate-600 shrink-0">
                      {photoSelectedStudent.photo ? <img src={getDriveImageUrl(photoSelectedStudent.photo)} referrerPolicy="no-referrer" className="w-full h-full object-cover" /> : <User className="text-slate-500" size={20} />}
                    </div>
                    <div 
                      className="cursor-pointer hover:opacity-80 transition-opacity" 
                      onClick={capturePhotoInWindow}
                      title="이름을 클릭하면 사진이 촬영됩니다"
                    >
                      <p className="text-xs font-bold text-white">{photoSelectedStudent.name}</p>
                      <p className="text-[10px] text-slate-500 font-mono">{photoSelectedStudent.id}</p>
                    </div>
                  </div>
                  <button onClick={() => setPhotoSelectedStudent(null)} className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-all shrink-0">
                    <RefreshCw size={16} />
                  </button>
                </div>

                <div className={`relative bg-black rounded-2xl overflow-hidden border-2 border-slate-800 flex-1 min-h-[200px] sm:min-h-[250px] ${isPhotoFullScreen ? '' : 'sm:aspect-[3/4]'}`}>
                  {photoCapturedImage ? (
                    <img src={photoCapturedImage} className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <video ref={photoVideoRef} autoPlay playsInline muted className="w-full h-full object-cover transform scale-x-[-1]" />
                      {photoOverlayMessage && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm">
                          <p className="text-white font-bold text-center px-4">{photoOverlayMessage}</p>
                        </div>
                      )}
                      {photoCountdownNumber !== null && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="text-8xl font-black text-white animate-ping">{photoCountdownNumber}</span>
                        </div>
                      )}
                      {photoCameraLoading && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900 text-slate-400">
                          <Loader2 className="animate-spin mb-2" size={24} />
                          <span className="text-[10px] font-bold">카메라 연결 중...</span>
                        </div>
                      )}
                    </>
                  )}
                  <canvas ref={photoCanvasRef} className="hidden" />
                </div>

                <div className="flex gap-2 shrink-0 mt-auto pt-2">
                  {!photoCapturedImage ? (
                    <button 
                      onClick={capturePhotoInWindow}
                      disabled={photoCameraLoading || photoCountdownNumber !== null}
                      className="w-full py-3 bg-white text-slate-900 rounded-xl font-black text-sm shadow-lg hover:bg-slate-100 disabled:opacity-50"
                    >
                      {photoCountdownNumber !== null ? '촬영 중...' : '수동 촬영'}
                    </button>
                  ) : (
                    <>
                      <button 
                        onClick={() => { setPhotoCapturedImage(null); startPhotoCamera(); }}
                        disabled={photoUploading}
                        className="flex-1 py-3 bg-slate-800 text-white rounded-xl font-bold text-xs hover:bg-slate-700 disabled:opacity-50"
                      >
                        재촬영
                      </button>
                      <button 
                        onClick={handlePhotoDriveUpload}
                        disabled={photoUploading}
                        className="flex-[2] py-3 bg-blue-600 text-white rounded-xl font-bold text-xs shadow-lg hover:bg-blue-500 disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {photoUploading ? <Loader2 className="animate-spin" size={14} /> : <CloudUpload size={14} />}
                        클라우드 업로드
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
          
          {!isPhotoFullScreen && (
            <div className="p-3 bg-slate-800/80 backdrop-blur-md border-t border-slate-700 relative shrink-0 hidden sm:block">
              <p className="text-[9px] text-slate-500 font-bold text-center">
                상단 바를 드래그하여 이동하고, 우측 하단을 드래그하여 크기를 조절하세요.
              </p>
              {/* Resize Handle */}
              <div 
                onMouseDown={handlePhotoResizeDown}
                className="resize-handle absolute bottom-0 right-0 w-6 h-6 cursor-nwse-resize flex items-end justify-end p-1 group"
              >
                <div className="w-2 h-2 border-r-2 border-b-2 border-slate-600 group-hover:border-blue-500 transition-colors"></div>
              </div>
            </div>
          )}
        </div>
      )}

      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-sm:max-w-xs max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 animate-in zoom-in-95 shadow-2xl border border-slate-100">
            <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border-4 border-rose-100 shadow-inner">
              <Trash2 size={40} />
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-800">등록 정보를 삭제하시겠습니까?</h3>
              <p className="text-slate-500 mt-2 text-sm leading-relaxed px-4">선택한 {selectedIds.length}건의 등록 정보는 복구할 수 없습니다.</p>
              <p className="text-rose-500 mt-2 text-xs font-bold bg-rose-50 p-2 rounded-lg">
                ※ 주의: 연동된 수납 내역 삭제 및 수강생 상태가 '취소'로 변경됩니다.
              </p>
            </div>
            <div className="flex gap-3">
              <button onClick={() => setDeleteConfirmOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold transition-all active:scale-95">아니오</button>
              <button onClick={handleDelete} className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-bold transition-all active:scale-95 shadow-lg shadow-rose-100">예, 삭제합니다</button>
            </div>
          </div>
        </div>
      )}

      {/* 알림 모달 */}
      {notification && (
        <div className="fixed inset-0 z-[600] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 animate-in zoom-in-95 shadow-2xl border border-slate-100">
            <div className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto border-4 shadow-inner ${
              notification.type === 'success' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' :
              notification.type === 'error' ? 'bg-rose-50 text-rose-600 border-rose-100' :
              notification.type === 'warning' ? 'bg-amber-50 text-amber-600 border-amber-100' :
              'bg-blue-50 text-blue-600 border-blue-100'
            }`}>
              {notification.type === 'success' ? <CheckCircle2 size={40} /> :
               notification.type === 'error' ? <AlertTriangle size={40} /> :
               notification.type === 'warning' ? <AlertTriangle size={40} /> :
               <Info size={40} />}
            </div>
            <div>
              <h3 className="text-xl font-bold text-slate-800">{notification.title}</h3>
              <p className="text-slate-500 mt-2 text-sm leading-relaxed whitespace-pre-line">{notification.message}</p>
            </div>
            <div className="flex gap-3">
              {notification.onConfirm ? (
                <>
                  <button onClick={() => setNotification(null)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold transition-all active:scale-95">아니오</button>
                  <button onClick={() => { notification.onConfirm?.(); setNotification(null); }} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-bold transition-all active:scale-95 shadow-lg shadow-blue-100">예, 이동합니다</button>
                </>
              ) : (
                <button onClick={() => setNotification(null)} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-bold transition-all active:scale-95 shadow-lg shadow-blue-100">확인</button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Registrations;
