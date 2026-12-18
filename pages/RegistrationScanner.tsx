import React, { useState, useEffect, useRef } from 'react';
import { Scan, Maximize2, Minimize2, X, Info } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import jsQR from 'jsqr';
import { io } from '../socketClient';
import { sheetService } from '../sheetService';
import { Student, Registration, Payment } from '../types';

const RegistrationScanner: React.FC = () => {
  const navigate = useNavigate();
  const [isCameraOpen, setIsCameraOpen] = useState(true);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [scanMessage, setScanMessage] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lastScannedDataRef = useRef<string | null>(null);
  const socketRef = useRef<any>(null);

  const [students, setStudents] = useState<Student[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [availableCourses, setAvailableCourses] = useState<string[]>([]);

  const studentsRef = useRef<Student[]>([]);
  const registrationsRef = useRef<Registration[]>([]);
  const paymentsRef = useRef<Payment[]>([]);
  const availableCoursesRef = useRef<string[]>([]);

  useEffect(() => { studentsRef.current = students; }, [students]);
  useEffect(() => { registrationsRef.current = registrations; }, [registrations]);
  useEffect(() => { paymentsRef.current = payments; }, [payments]);
  useEffect(() => { availableCoursesRef.current = availableCourses; }, [availableCourses]);

  const getValue = (item: any, keys: string[]) => {
    for (const key of keys) {
      const cleanKey = key.toLowerCase().replace(/\s+/g, '');
      const foundKey = Object.keys(item).find(k => k.toLowerCase().replace(/\s+/g, '') === cleanKey);
      if (foundKey && item[foundKey] !== undefined && item[foundKey] !== '') {
        return item[foundKey];
      }
    }
    return '';
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    const cleanStr = dateStr.replace(/[^0-9]/g, '');
    if (cleanStr.length === 8) {
      return `${cleanStr.substring(0, 4)}-${cleanStr.substring(4, 6)}-${cleanStr.substring(6, 8)}`;
    }
    return dateStr;
  };

  const fetchData = async () => {
    if (!sheetService.isConnected()) return;
    try {
      const result = await sheetService.fetchMultiple(['Registrations', 'Students', 'Classes', 'Payments'], true);
      if (result) {
        if (result.Students) {
          const mapped = result.Students.map((item: any) => ({
            id: String(getValue(item, ["수강생번호", "id"]) || ""),
            name: String(getValue(item, ["성명", "학생명", "name"]) || ""),
            phone: String(getValue(item, ["연락처", "전화번호", "phone"]) || ""),
            school: String(getValue(item, ["학교", "school"]) || ""),
            grade: String(getValue(item, ["학년", "grade"]) || ""),
            parentPhone: String(getValue(item, ["부모님연락처", "parentPhone"]) || ""),
            status: String(getValue(item, ["상태", "status"]) || "재원") as any,
            registrationDate: formatDate(String(getValue(item, ["등록일", "registrationDate"]) || "")),
            joinDate: formatDate(String(getValue(item, ["등록일", "registrationDate", "joinDate"]) || "")),
            photo: String(getValue(item, ["사진", "photo"]) || ""),
            course: String(getValue(item, ["수강과목", "course"]) || ""),
            category: String(getValue(item, ["구분", "분류", "카테고리", "유형", "구 분", "category"]) || "").trim(),
            tuitionFee: Number(String(getValue(item, ["수강료", "월수강료", "금액", "수 강 료", "tuitionFee"]) || "0").replace(/[^0-9.-]+/g, ""))
          }));
          setStudents(mapped);
        }
        if (result.Registrations) {
          const mapped = result.Registrations.map((item: any) => ({
            id: String(getValue(item, ["등록ID", "id"]) || ""),
            studentId: String(getValue(item, ["수강생번호", "studentId"]) || ""),
            studentName: String(getValue(item, ["성명", "학생명", "studentName"]) || ""),
            courseName: String(getValue(item, ["수강강좌", "courseName"]) || ""),
            startDate: formatDate(String(getValue(item, ["시작일", "startDate"]) || "")),
            endDate: formatDate(String(getValue(item, ["종료일", "endDate"]) || "")),
            monthlyFee: Number(String(getValue(item, ["월수강료", "monthlyFee"]) || "0").replace(/[^0-9.-]+/g, "")),
            discount: Number(String(getValue(item, ["할인", "discount"]) || "0").replace(/[^0-9.-]+/g, "")),
            status: String(getValue(item, ["상태", "status"]) || "등록") as any
          }));
          setRegistrations(mapped);
        }
        if (result.Payments) {
          const mapped = result.Payments.map((item: any) => ({
            id: String(getValue(item, ["결제ID", "id"]) || ""),
            studentId: String(getValue(item, ["수강생번호", "studentId"]) || ""),
            studentName: String(getValue(item, ["성명", "학생명", "studentName"]) || ""),
            registrationId: String(getValue(item, ["등록ID", "registrationId"]) || ""),
            amount: Number(String(getValue(item, ["금액", "amount"]) || "0").replace(/[^0-9.-]+/g, "")),
            date: formatDate(String(getValue(item, ["결제일", "date"]) || "")),
            type: String(getValue(item, ["구분", "type"]) || "수납") as any,
            method: String(getValue(item, ["결제수단", "method"]) || "카드") as any,
            status: String(getValue(item, ["상태", "status"]) || "") as any
          }));
          setPayments(mapped);
        }
        if (result.Classes) {
          const classes = result.Classes.map((item: any) => String(getValue(item, ["강좌명", "className", "name"]) || "")).filter(Boolean);
          setAvailableCourses(classes.length > 0 ? classes : ["예배인도", "보컬", "어쿠스틱", "드럼", "일렉", "음향", "베이스"]);
        }
      }
    } catch (error) {
      console.error("Failed to fetch data:", error);
    }
  };

  useEffect(() => {
    fetchData();
    // Refresh data every 60 seconds to keep it up to date
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, []);

  const [scannerPos, setScannerPos] = useState({ x: 20, y: 80 });
  const [scannerSize, setScannerSize] = useState({ width: 420, height: 560 });
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const dragOffset = useRef({ x: 0, y: 0 });
  const resizeStart = useRef({ width: 0, height: 0, x: 0, y: 0 });

  useEffect(() => {
    socketRef.current = io();
    return () => {
      if (socketRef.current) socketRef.current.disconnect();
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      
      setScannerPos(prev => ({
        x: Math.max(0, Math.min(prev.x, width - 320)),
        y: Math.max(0, Math.min(prev.y, height - 100))
      }));
    };

    const width = window.innerWidth;
    const height = window.innerHeight;
    
    if (width < 768) {
      setScannerPos({ x: (width - 320) / 2, y: (height - 450) / 2 });
      setScannerSize({ width: 320, height: 450 });
    } else {
      setScannerPos({ x: (width - 420) / 2, y: (height - 560) / 2 });
      setScannerSize({ width: 420, height: 560 });
    }

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging) {
        const newX = e.clientX - dragOffset.current.x;
        const newY = e.clientY - dragOffset.current.y;
        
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
    };

    const handleMouseUp = () => {
      setIsDragging(false);
      setIsResizing(false);
    };

    if (isDragging || isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, isResizing, isFullScreen, scannerSize.width, scannerSize.height, scannerPos.x, scannerPos.y]);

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

  const speak = (text: string) => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'ko-KR';
      window.speechSynthesis.speak(utterance);
    }
  };

  const processQrScan = (scannedData: string) => {
    let studentId = String(scannedData).trim();
    
    try {
        if (studentId.startsWith('http')) {
            const url = new URL(studentId);
            const idParam = url.searchParams.get('id');
            if (idParam) studentId = idParam.trim();
            else {
                const parts = url.pathname.split('/').filter(Boolean);
                if (parts.length > 0) studentId = parts[parts.length - 1].trim();
            }
        }
    } catch(e) {}

    try { 
        const parsed = JSON.parse(scannedData); 
        if (parsed.id) studentId = String(parsed.id).trim(); 
        else if (parsed.studentId) studentId = String(parsed.studentId).trim();
        else if (parsed.수강생번호) studentId = String(parsed.수강생번호).trim();
    } catch(e) {}
    
    const targetId = studentId.toLowerCase().replace(/\s+/g, '');
    const targetPhone = studentId.replace(/[^0-9]/g, '');

    const matchedStudents = studentsRef.current.filter(s => {
        const sId = String(s.id).trim().toLowerCase();
        const sName = String(s.name).trim().toLowerCase();
        if (sId === targetId || sName === targetId) return true;
        return false;
    });

    if (matchedStudents.length === 0) {
        console.warn(`QR Scan failed. No match for: "${studentId}"`);
        speak("등록불가"); 
        setScanMessage("등록불가 (학생정보 없음)");
        setTimeout(() => { setScanMessage(''); lastScannedDataRef.current = null; }, 3000);
        return;
    }

    let student = matchedStudents[0];
    if (matchedStudents.length > 1) {
        const exactIdMatch = matchedStudents.find(s => String(s.id).trim().toLowerCase() === targetId);
        if (exactIdMatch) student = exactIdMatch;
    }

    if (student.status === '재원') {
        const existingReg = registrationsRef.current.find(r => r.studentId === student.id && r.status === '등록');
        if (existingReg) {
            speak("등록완료했습니다");
            setScanMessage("등록완료된 학생입니다");
            setTimeout(() => { setScanMessage(''); lastScannedDataRef.current = null; }, 3000);
            return;
        }
    }

    const hasCompletedPayment = paymentsRef.current.some(p => 
        (p.studentId === student.id && p.studentName === student.name) && 
        (p.status === '완료' || p.status === '결제완료')
    );
    const isPaid = hasCompletedPayment;
    const hasPhoto = !!student.photo && student.photo.trim() !== '';

    if (!isPaid || !hasPhoto) {
        if (!isPaid && !hasPhoto) speak("등록 불가. 수납 및 사진 제출이 안되었습니다.");
        else if (!isPaid) speak("등록 불가. 수납이 안되었습니다.");
        else if (!hasPhoto) speak("등록 불가. 사진 촬영해 주세요.");

        let detailMsg = [];
        if (!isPaid) detailMsg.push("수납안됨");
        if (!hasPhoto) detailMsg.push("사진제출안됨");
        
        setScanMessage(`등록불가 (${detailMsg.join(', ')})`);
        setTimeout(() => { setScanMessage(''); lastScannedDataRef.current = null; }, 3000);
        return;
    }

    // [Modified] Just show success message, do not emit socket event to open form
    setScanMessage(`확인 완료: ${student.name}`);
    speak(`${student.name}님 수납 및 사진 확인 완료되었습니다.`);
    setTimeout(() => { setScanMessage(''); lastScannedDataRef.current = null; }, 3000);
  };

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
          const scale = Math.min(1, 640 / video.videoWidth);
          canvas.width = video.videoWidth * scale;
          canvas.height = video.videoHeight * scale;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          
          try {
            const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: "dontInvert" });
            
            if (code && code.data && code.data !== lastScannedDataRef.current) {
                lastScannedDataRef.current = code.data;
                processQrScan(code.data);
                setTimeout(() => { lastScannedDataRef.current = null; }, 3000);
            }
          } catch (e) {
            console.error("QR Scan Error", e);
          }
        }
      }
      animationFrameId = requestAnimationFrame(scanQRCode);
    };

    let isMounted = true;

    if (isCameraOpen) {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } } })
        .then(s => {
          if (!isMounted) {
            s.getTracks().forEach(track => track.stop());
            return;
          }
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            const playPromise = videoRef.current.play();
            if (playPromise !== undefined) {
              playPromise.catch(e => {
                if (e.name !== 'AbortError') {
                  console.error("Video play error", e);
                }
              });
            }
            requestAnimationFrame(scanQRCode);
          }
        })
        .catch(e => {
          if (isMounted) {
            console.error("Camera access error", e);
            setScanMessage("카메라 접근 권한이 필요합니다.");
          }
        });
    }

    return () => {
      isMounted = false;
      if (stream) stream.getTracks().forEach(track => track.stop());
      cancelAnimationFrame(animationFrameId);
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [isCameraOpen]);

  if (!isCameraOpen) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-slate-50/50 p-4">
        <div className="text-center">
          <p className="text-slate-500 mb-4">스캐너가 종료되었습니다.</p>
          <button onClick={() => navigate('/registrations')} className="px-4 py-2 bg-blue-600 text-white rounded-xl font-bold">
            등록관리로 돌아가기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full bg-slate-50/50 relative overflow-hidden">
      <div 
        style={{ 
          left: isFullScreen ? 0 : `${scannerPos.x}px`, 
          top: isFullScreen ? 0 : `${scannerPos.y}px`,
          width: isFullScreen ? '100vw' : `${scannerSize.width}px`,
          height: isFullScreen ? '100vh' : `${scannerSize.height}px`,
          maxHeight: isFullScreen ? '100vh' : '95vh'
        }}
        className={`fixed z-[500] bg-[#1e2433] ${isFullScreen ? '' : 'rounded-2xl border border-slate-700/50 shadow-2xl'} overflow-hidden animate-in zoom-in-95 duration-200 select-none flex flex-col`}
      >
        
        {/* Header */}
        <div 
          onMouseDown={isFullScreen ? undefined : handleMouseDown}
          className={`flex items-center justify-between p-4 border-b border-slate-700/50 ${isFullScreen ? '' : 'cursor-move'}`}
        >
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl">
              <Scan size={20} />
            </div>
            <div>
              <h1 className="text-white font-black text-sm tracking-wide">QR SCANNER</h1>
              <p className="text-blue-300 text-[10px] font-medium">실시간 QR 인증 시스템</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-slate-400">
            <button 
              onClick={() => setIsFullScreen(!isFullScreen)}
              className="p-1.5 hover:bg-white/10 rounded-lg transition-colors"
              title={isFullScreen ? "창 모드로 전환" : "전체 화면으로 전환"}
            >
              {isFullScreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
            <button 
              onClick={() => { setIsCameraOpen(false); navigate(-1); }}
              className="p-1.5 hover:bg-rose-500/20 hover:text-rose-400 rounded-lg transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Camera Area */}
        <div className="relative bg-black flex-1 w-full overflow-hidden">
          <video ref={videoRef} className="w-full h-full object-cover transform scale-x-[-1]" playsInline muted />
          <canvas ref={canvasRef} className="hidden" />
          
          {/* Scanning Overlay */}
          <div className="absolute inset-0 flex items-center justify-center p-8 pointer-events-none">
            <div className="relative w-full max-w-[240px] aspect-square">
              {/* Corners */}
              <div className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-emerald-400 rounded-tl-xl"></div>
              <div className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-emerald-400 rounded-tr-xl"></div>
              <div className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-emerald-400 rounded-bl-xl"></div>
              <div className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-emerald-400 rounded-br-xl"></div>
              
              {/* Scanning Line */}
              <div className="absolute top-0 left-0 right-0 h-0.5 bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.5)] animate-[scan_2s_ease-in-out_infinite]"></div>
            </div>
          </div>

          {scanMessage && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 bg-emerald-500/90 text-white rounded-full text-sm font-bold shadow-lg animate-in fade-in slide-in-from-bottom-2 whitespace-nowrap z-10">
              {scanMessage}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#1a1f2e] flex items-center justify-center gap-2 text-center">
          <Info size={14} className="text-blue-400 shrink-0" />
          <p className="text-slate-400 text-[11px] leading-relaxed break-keep">
            상단 바를 드래그하여 이동하고, 우측 하단을 드래그하여 크기를 조절하세요.
          </p>
        </div>

        {/* Resize Handle */}
        {!isFullScreen && (
          <div 
            onMouseDown={handleResizeDown}
            className="resize-handle absolute bottom-0 right-0 w-6 h-6 cursor-se-resize flex items-end justify-end p-1.5"
          >
            <div className="w-2.5 h-2.5 border-b-2 border-r-2 border-slate-500 rounded-br-sm"></div>
          </div>
        )}
      </div>

      <style>{`
        @keyframes scan {
            0% { top: 0; opacity: 0; }
            10% { opacity: 1; }
            90% { opacity: 1; }
            100% { top: 100%; opacity: 0; }
        }
      `}</style>
    </div>
  );
};

export default RegistrationScanner;
