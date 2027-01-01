
import React, { useState, useEffect, useRef } from 'react';
import { 
  IdCard, 
  Printer, 
  Search, 
  RefreshCw, 
  Loader2, 
  Image as ImageIcon, 
  Type, 
  CheckSquare, 
  Square, 
  Upload, 
  Trash2, 
  Maximize, 
  Move, 
  Grid3X3, 
  QrCode,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Layout,
  Scaling,
  Building2,
  ChevronDown,
  ArrowUpDown,
  ArrowLeftRight,
  Palette,
  Minimize2,
  Settings
} from 'lucide-react';
import QRCode from 'react-qr-code';
import { sheetService } from '../sheetService';
import LoadingBar from '../components/LoadingBar';
import { MOCK_STUDENTS } from '../constants';
import { Student } from '../types';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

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

// 명찰 규격 정의
interface BadgeSize {
  id: string;
  name: string;
  width: number; // mm
  height: number; // mm
  cols: number; // A4 가로 배치 개수
  rows: number; // A4 세로 배치 개수
}

const BADGE_SIZES: BadgeSize[] = [
  { id: 'standard', name: '표준형 (90x61)', width: 90, height: 61, cols: 2, rows: 4 }, // 8개/장
  { id: 'conference', name: '대형/컨퍼런스 (123x100)', width: 123, height: 100, cols: 1, rows: 2 }, // 2개/장
  { id: 'vertical', name: '세로형/사원증 (95x123)', width: 95, height: 123, cols: 2, rows: 2 }, // 4개/장
];

// 디자인 설정 상태
interface DesignSettings {
  bgImage: string | null;
  logoImage: string | null;
  showName: boolean;
  showOrg: boolean; // 교회/학교
  showRole: boolean; // 과정/직함
  showQr: boolean;
  showPhoto: boolean;
  showStudentId: boolean; // 수강생번호 표시 여부
  photoPosition: 'top' | 'left' | 'right'; // 사진 위치 추가
  photoScale: number; // 사진 크기 비율 (%)
  photoTopMargin: number; // 사진 상단 여백 (mm)
  photoLeftMargin: number; // 사진 좌측 여백 (mm)
  textTopMargin: number; // 텍스트 상하 위치 (mm)
  textHorizontalOffset: number; // 텍스트 좌우 위치 (mm)
  qrScale: number; // QR 크기 비율 (%)
  fontSize: number;
  customHost: string;   // 주최
  customSchool: string; // 학교/타이틀
  schoolColor: string; // 학교/타이틀 색상
  schoolFontSize: number; // 학교/타이틀 폰트 크기
  schoolTopMargin: number; // 학교/타이틀 상단 위치
  schoolHorizontalOffset: number; // 학교/타이틀 좌우 위치
  hostBottomMargin: number; // 주최 하단 위치 (mm)
  hostHorizontalOffset: number; // 주최 좌우 위치 (mm)
  logoScale: number; // 로고 크기 (%)
  logoTopMargin: number; // 로고 상단 여백 (mm)
  logoRightMargin: number; // 로고 우측 여백 (mm)
}

const BadgeManagement: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(false); // 불러오는 중 (저장 중과 구분)
  const [students, setStudents] = useState<Student[]>([]);
  const [instructors, setInstructors] = useState<Student[]>([]);
  const [filteredStudents, setFilteredStudents] = useState<Student[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [targetGroup, setTargetGroup] = useState<'student' | 'instructor'>('student');
  
  const [activeTab, setActiveTab] = useState<'design' | 'layout' | 'text'>('design');

  // 드롭다운 데이터
  const [availableHosts, setAvailableHosts] = useState<string[]>([]);
  const [availableTitles, setAvailableTitles] = useState<string[]>([]);

  // 선택 상태
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  
  // 설정 상태
  const [selectedSize, setSelectedSize] = useState<BadgeSize>(BADGE_SIZES[0]);
  const [design, setDesign] = useState<DesignSettings>({
    bgImage: null,
    logoImage: null,
    showName: true,
    showOrg: true,
    showRole: true,
    showQr: true,
    showPhoto: false,
    showStudentId: false,
    photoPosition: 'top', // 기본값 상단
    photoScale: 100, // 기본값 100%
    photoTopMargin: 0, // 기본값 0mm
    photoLeftMargin: 0, // 기본값 0mm
    textTopMargin: 0, // 기본값 0mm
    textHorizontalOffset: 0, // 기본값 0mm
    qrScale: 100, // 기본값 100%
    fontSize: 16,
    customHost: '',
    customSchool: '',
    schoolColor: '#1e293b', // 기본값 Slate-800
    schoolFontSize: 14, // 기본값 14pt
    schoolTopMargin: 3, // 기본값 3mm
    schoolHorizontalOffset: 0, // 기본값 0mm (중앙)
    hostBottomMargin: 3, // 기본값 3mm
    hostHorizontalOffset: 0, // 기본값 0mm (중앙)
    logoScale: 100, // 로고 크기 100%
    logoTopMargin: 3, // 로고 상단 3mm
    logoRightMargin: 3 // 로고 우측 3mm
  });

  // 미리보기용 더미 데이터
  const PREVIEW_DATA: Student = targetGroup === 'student' ? {
    id: 'SAMPLE-001',
    name: '홍길동',
    course: '예배인도자 과정',
    church: '사랑의교회',
    phone: '010-1234-5678',
    status: '재원',
    joinDate: '2024-01-01',
    photo: '' // 실제 구현시 더미 이미지
  } : {
    id: 'SAMPLE-INST-001',
    name: '김강사',
    course: '보컬 과정 강사',
    church: '교육원 소속',
    phone: '010-9876-5432',
    status: '재원',
    joinDate: '2024-01-01',
    photo: ''
  };

  const fetchStudents = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) { setLoading(true); setIsFetching(true); }
    const isConnected = sheetService.isConnected();
    try {
      if (isConnected) {
        const result = await sheetService.fetchMultiple(['Students', 'Fees', 'Classes'], force);
        
        if (result) {
          if (result.Students && Array.isArray(result.Students)) {
             const mapped: Student[] = result.Students.map((item: any) => ({
                id: String(item["수강생번호"] || item.id || "").trim(),
                name: String(item["성명"] || item["학생명"] || item.name || "").trim(),
                phone: String(item["전화번호"] || item.phone || "").trim(),
                course: String(item["수강과목"] || item.course || "").trim(),
                church: String(item["교회"] || item.church || "").trim(),
                photo: String(item["사진"] || item.photo || "").trim(),
                status: (item["상태"] || item.status || "미등록") as any,
                joinDate: String(item["등록일"] || item.joinDate || "")
              })).filter((s: any) => s.id && s.name);
            setStudents(mapped);
          }

          if (result.Classes && Array.isArray(result.Classes)) {
             const instMapped: Student[] = result.Classes.map((item: any) => ({
                id: String(item["강좌ID"] || item.id || "").trim(),
                name: String(item["강사명"] || item.teacher || "").trim(),
                phone: "",
                course: String(item["수강과목"] || item.name || "").trim() + " 강사",
                church: "강사",
                photo: "",
                status: "재원" as any,
                joinDate: ""
             })).filter((s: any) => s.id && s.name);
             setInstructors(instMapped);
          }

          if (result.Fees && Array.isArray(result.Fees)) {
            const hosts = new Set<string>();
            const titles = new Set<string>();
            result.Fees.forEach((fee: any) => {
                const host = String(fee["주최"] || fee.host || "").trim();
                const title = String(fee["수강명칭"] || fee.name || "").trim();
                if (host) hosts.add(host);
                if (title) titles.add(title);
            });
            setAvailableHosts(Array.from(hosts));
            setAvailableTitles(Array.from(titles));
          }
        }
      } else {
        setStudents(MOCK_STUDENTS as any);
        setAvailableHosts(['CBN Korea', '슈퍼북 아카데미', '다음세대 교육원']);
        setAvailableTitles(['2024 여름 수련회', '예배인도자 학교', '교사 강습회']);
      }
    } catch (e) {
      console.error(e);
    } finally {
      if (!silent) { setLoading(false); setIsFetching(false); }
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  useAutoRefresh(fetchStudents, ['Students', 'Fees', 'Classes']);

  useEffect(() => {
    const list = targetGroup === 'student' ? students : instructors;
    setFilteredStudents(
      list.filter(s => 
        s.name.includes(searchTerm) || 
        s.church?.includes(searchTerm) ||
        s.course?.includes(searchTerm)
      )
    );
  }, [searchTerm, students, instructors, targetGroup]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, type: 'bg' | 'logo') => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setDesign(prev => ({
          ...prev,
          [type === 'bg' ? 'bgImage' : 'logoImage']: reader.result as string
        }));
      };
      reader.readAsDataURL(file);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredStudents.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredStudents.map(s => s.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  // 인쇄 로직 (window.open 방식)
  const handlePrint = () => {
    if (selectedIds.length === 0) {
      alert("출력할 명찰 대상을 선택해주세요.");
      return;
    }

    const dataSource = targetGroup === 'student' ? students : instructors;
    const targets = dataSource.filter(s => selectedIds.includes(s.id));
    const printWindow = window.open('', '_blank', 'width=1000,height=900');
    if (!printWindow) return;

    // 사진 크기 계산
    const scale = design.photoScale / 100;
    const baseW = 25; // mm (기본 증명사진 너비)
    const baseH = 32; // mm (기본 증명사진 높이)
    const scaledW = baseW * scale;
    const scaledH = baseH * scale;

    const padding = (selectedSize.id === 'conference' || selectedSize.id === 'vertical') ? '8mm' : '3mm';

    // 로고 크기 및 위치 계산 (기준 높이 12mm)
    const logoHeightMM = 12 * (design.logoScale / 100);

    // 레이아웃 방향 결정
    let flexDirection = 'column';
    
    // 사진 스타일 (border 제거)
    let photoStyle = `width: ${scaledW}mm; height: ${scaledH}mm; overflow: hidden; border: none; object-fit: cover; position: relative; left: ${design.photoLeftMargin}mm;`;
    
    if (design.photoPosition === 'left') {
      flexDirection = 'row';
      photoStyle += ` margin-right: 5mm; flex-shrink: 0; margin-top: ${design.photoTopMargin}mm;`;
    } else if (design.photoPosition === 'right') {
      flexDirection = 'row-reverse';
      photoStyle += ` margin-left: 5mm; flex-shrink: 0; margin-top: ${design.photoTopMargin}mm;`;
    } else {
      photoStyle += ` margin: ${design.photoTopMargin}mm auto 2mm auto;`;
    }

    printWindow.document.write(`
      <html>
      <head>
        <title>명찰 인쇄 - ${selectedSize.name}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700;900&display=swap');
          @page { size: A4; margin: 10mm; }
          * { box-sizing: border-box; }
          body { 
            font-family: 'Noto Sans KR', sans-serif; 
            margin: 0; 
            padding: 0; 
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .page-grid {
            display: grid;
            grid-template-columns: repeat(${selectedSize.cols}, ${selectedSize.width}mm);
            grid-auto-rows: ${selectedSize.height}mm;
            gap: 0;
            justify-content: center;
            align-content: start;
            page-break-after: always;
            height: 277mm; 
          }
          .badge-wrapper {
            width: ${selectedSize.width}mm;
            height: ${selectedSize.height}mm;
            display: flex;
            align-items: center;
            justify-content: center;
            border: 1px solid #ddd;
            box-sizing: border-box;
            position: relative;
          }
        </style>
      </head>
      <body>
        <div id="print-content"></div>
        <script>
          const badges = ${JSON.stringify(targets)};
          const size = ${JSON.stringify(selectedSize)};
          const design = ${JSON.stringify(design)};
          
          const container = document.getElementById('print-content');
          const badgesPerPage = size.cols * size.rows;
          
          let currentPageDiv = null;
          
          badges.forEach((student, index) => {
            if (index % badgesPerPage === 0) {
              currentPageDiv = document.createElement('div');
              currentPageDiv.className = 'page-grid';
              container.appendChild(currentPageDiv);
            }
            
            const badgeDiv = document.createElement('div');
            badgeDiv.className = 'badge-wrapper';
            const qrSizeMM = 15 * (design.qrScale / 100);

            badgeDiv.innerHTML = \`
              <div style="
                width: 100%; height: 100%; position: relative; overflow: hidden;
                display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;
              ">
                \${design.bgImage ? '<img src="' + design.bgImage + '" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; z-index: 0;" />' : ''}
                
                \${design.logoImage ? '<img src="' + design.logoImage + '" style="position: absolute; top: ' + design.logoTopMargin + 'mm; right: ' + design.logoRightMargin + 'mm; height: ' + (${logoHeightMM}) + 'mm; object-fit: contain; z-index: 20;" />' : ''}
                
                <div style="z-index: 10; padding: ${padding}; display: flex; flex-direction: ${flexDirection}; align-items: center; justify-content: center; width: 100%; height: 100%; box-sizing: border-box;">
                   <div style="width: 100%; text-align: center; position: absolute; top: \${design.schoolTopMargin}mm; transform: translateX(\${design.schoolHorizontalOffset}mm); left: 0; z-index: 20;">
                      \${design.customSchool ? '<div style="font-size: ' + design.schoolFontSize + 'pt; font-weight: 900; color: ' + design.schoolColor + '; margin-bottom: 5px; letter-spacing: -1px;">' + design.customSchool + '</div>' : ''}
                   </div>

                   \${design.showPhoto && student.photo ? '<div style="${photoStyle}"><img src="' + getDriveImageUrl(student.photo) + '" referrerpolicy="no-referrer" style="width: 100%; height: 100%; object-fit: cover;" /></div>' : ''}
                   
                   <div style="flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100%; position: relative; top: \${design.textTopMargin}mm; transform: translateX(\${design.textHorizontalOffset}mm);">
                     \${design.showStudentId ? '<div style="font-size: ' + (design.fontSize * 0.4) + 'pt; font-weight: bold; color: #64748b; margin-bottom: 0.5mm; line-height: 1.1;">' + student.id + '</div>' : ''}
                     \${design.showOrg ? '<div style="font-size: ' + (design.fontSize * 0.6) + 'pt; font-weight: bold; color: #555; margin-bottom: 1mm; line-height: 1.1;">' + (student.church || '소속 없음') + '</div>' : ''}
                     
                     \${design.showName ? '<div style="font-size: ' + design.fontSize + 'pt; font-weight: 900; color: #000; letter-spacing: -1px; line-height: 1.1; margin-bottom: 1mm;">' + student.name + '</div>' : ''}
                     
                     \${design.showRole ? '<div style="font-size: ' + (design.fontSize * 0.5) + 'pt; font-weight: bold; color: #3b82f6; margin-bottom: 1mm; line-height: 1.1;">' + (student.course || '') + '</div>' : ''}

                     \${design.showQr ? '<div style="margin-top: 1mm;"><img src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=' + student.id + '" style="width: ' + qrSizeMM + 'mm; height: ' + qrSizeMM + 'mm;" /></div>' : ''}
                   </div>

                   <div style="width: 100%; text-align: center; position: absolute; bottom: \${design.hostBottomMargin}mm; transform: translateX(\${design.hostHorizontalOffset}mm); left: 0; z-index: 20;">
                      \${design.customHost ? '<div style="font-size: 10pt; font-weight: bold; color: #4b5563; letter-spacing: -0.5px;">' + design.customHost + '</div>' : ''}
                   </div>
                </div>
              </div>
            \`;
            currentPageDiv.appendChild(badgeDiv);
          });
          
          window.onload = () => { setTimeout(() => window.print(), 1000); };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // 편집용 단일 배지 렌더러
  const renderSingleBadge = (student: Student, scale = 1) => {
    // 레이아웃 클래스 결정
    const isHorizontal = design.photoPosition === 'left' || design.photoPosition === 'right';
    const flexClass = design.photoPosition === 'left' ? 'flex-row' : design.photoPosition === 'right' ? 'flex-row-reverse' : 'flex-col';
    const isLargeSize = selectedSize.id === 'conference' || selectedSize.id === 'vertical';
    
    const paddingClass = (isLargeSize) ? 'px-8 py-6' : 'px-4 py-2';

    // 사진 크기 계산 (미리보기용)
    const photoScale = design.photoScale / 100;
    const photoW = `${25 * photoScale}mm`;
    const photoH = `${32 * photoScale}mm`;

    // 로고 크기 (기준 12mm)
    const logoHeight = `${12 * (design.logoScale / 100)}mm`;

    // QR 크기 계산
    const qrSize = 50 * (design.qrScale / 100);

    return (
      <div 
        className="relative bg-white shadow-lg overflow-hidden flex flex-col items-center justify-center text-center select-none"
        style={{
          width: `${selectedSize.width}mm`,
          height: `${selectedSize.height}mm`,
          // 배경 이미지는 일반 div background로 유지 (미리보기는 문제 없음)
          backgroundImage: design.bgImage ? `url(${design.bgImage})` : 'none',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          transform: `scale(${scale})`,
          transformOrigin: 'top center',
          border: '1px solid #e2e8f0'
        }}
      >
        {design.logoImage && (
          <img 
            src={design.logoImage} 
            alt="Logo" 
            className="absolute object-contain opacity-90" 
            style={{
                top: `${design.logoTopMargin}mm`,
                right: `${design.logoRightMargin}mm`,
                height: logoHeight,
                zIndex: 20
            }}
          />
        )}

        <div className={`z-10 w-full h-full flex ${flexClass} items-center justify-center relative box-border ${paddingClass}`}>
          
          {/* Custom Host/School Header Display - Absolute Top for consistent placement */}
          <div 
            className="absolute left-0 w-full flex flex-col items-center justify-center pointer-events-none"
            style={{ 
                top: `${design.schoolTopMargin}mm`,
                transform: `translateX(${design.schoolHorizontalOffset}mm)`
            }}
          >
             {design.customSchool && (
                <h3 
                    className="font-black leading-tight tracking-tighter"
                    style={{ 
                        color: design.schoolColor,
                        fontSize: `${design.schoolFontSize}pt`
                    }} 
                >
                    {design.customSchool}
                </h3>
             )}
          </div>

          {design.showPhoto && (
            <div 
              className={`bg-slate-100 overflow-hidden shrink-0 relative`} // border 제거
              style={{
                width: photoW,
                height: photoH,
                marginTop: `${design.photoTopMargin}mm`, 
                marginBottom: !isHorizontal ? '3px' : '0',
                marginRight: design.photoPosition === 'left' ? '5mm' : '0',
                marginLeft: design.photoPosition === 'right' ? '5mm' : '0',
                left: `${design.photoLeftMargin}mm`
              }}
            >
              {student.photo ? (
                <img src={getDriveImageUrl(student.photo)} referrerPolicy="no-referrer" alt={student.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-300"><ImageIcon /></div>
              )}
            </div>
          )}

          {/* 텍스트 및 QR 코드 영역 (위치 조절 가능) */}
          <div 
            className="flex-1 flex flex-col items-center justify-center w-full relative"
            style={{ top: `${design.textTopMargin}mm`, transform: `translateX(${design.textHorizontalOffset}mm)` }} // 텍스트 위치 조절
          >
            {design.showStudentId && (
              <p className="font-bold text-slate-500 mb-0.5 leading-tight" style={{ fontSize: `${design.fontSize * 0.4}pt` }}>
                {student.id}
              </p>
            )}
            
            {design.showOrg && (
              <p className="font-bold text-slate-600 mb-0.5 leading-tight" style={{ fontSize: `${design.fontSize * 0.6}pt` }}>
                {student.church || '소속 정보'}
              </p>
            )}
            
            {design.showName && (
              <h2 className="font-black text-slate-900 leading-none tracking-tight mb-0.5" style={{ fontSize: `${design.fontSize}pt` }}>
                {student.name}
              </h2>
            )}

            {design.showRole && (
              <p className="font-bold text-blue-600 mb-1 leading-tight" style={{ fontSize: `${design.fontSize * 0.5}pt` }}>
                {student.course || '수강 과목'}
              </p>
            )}

            {design.showQr && (
              <div className="mt-0.5 opacity-90">
                 <div className="bg-white p-0.5">
                   <QRCode value={student.id} size={qrSize} />
                 </div>
              </div>
            )}
          </div>

          {/* Custom Host - Bottom with Dynamic Margin & Horizontal Offset */}
          <div 
            className="absolute left-0 w-full flex flex-col items-center justify-center pointer-events-none"
            style={{ 
                bottom: `${design.hostBottomMargin}mm`,
                transform: `translateX(${design.hostHorizontalOffset}mm)`
            }}
          >
             {design.customHost && <p className="text-[10px] font-bold text-slate-600 mb-0.5 tracking-tight">{design.customHost}</p>}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="h-[calc(100vh-120px)] flex flex-col gap-6 animate-in fade-in duration-500">
      <LoadingBar id="BadgeManagement" show={isFetching} variant="inline" detail="수강생 최신 데이터를 가져옵니다." />
      <div className="flex justify-between items-center shrink-0">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-3">
            <IdCard className="text-blue-600" /> ID 제작
          </h1>
          <p className="text-slate-500 font-medium mt-1">
            원하는 규격과 디자인을 선택하고 수강생 명단을 일괄 출력하세요.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => fetchStudents(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 transition-all shadow-sm">
            <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={handlePrint} className="flex items-center gap-2 bg-slate-900 text-white px-6 py-2.5 rounded-xl font-bold hover:bg-black transition-all shadow-lg active:scale-95">
            <Printer size={20} />
            {selectedIds.length > 0 ? `${selectedIds.length}명 일괄 출력` : '출력하기'}
          </button>
        </div>
      </div>

      <div className="flex flex-1 gap-6 min-h-0">
        {/* 왼쪽: 설정 패널 */}
        <div className="w-[600px] bg-white rounded-[2rem] border border-slate-100 shadow-sm flex flex-col overflow-hidden shrink-0">
          <div className="p-6 border-b border-slate-50 flex flex-col gap-5">
            <div>
              <h3 className="font-bold text-slate-800 flex items-center gap-2"><Grid3X3 size={18} className="text-blue-500"/> 규격 선택</h3>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {BADGE_SIZES.map(size => (
                  <button
                    key={size.id}
                    onClick={() => setSelectedSize(size)}
                    className={`w-full p-3 rounded-xl text-left border transition-all ${
                      selectedSize.id === size.id 
                        ? 'bg-blue-50 border-blue-200 text-blue-700 ring-1 ring-blue-100' 
                        : 'bg-slate-50 border-transparent text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <div className="font-bold text-sm block truncate">{size.name}</div>
                    <div className="text-[10px] opacity-70 mt-0.5">{size.width} x {size.height} mm</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 탭 뷰 메뉴 추가 */}
            <div className="flex bg-slate-100 p-1 rounded-xl">
              <button 
                onClick={() => setActiveTab('design')} 
                className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all ${activeTab === 'design' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:bg-slate-200'}`}
              >
                디자인요소
              </button>
              <button 
                onClick={() => setActiveTab('layout')} 
                className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all ${activeTab === 'layout' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:bg-slate-200'}`}
              >
                레이아웃
              </button>
              <button 
                onClick={() => setActiveTab('text')} 
                className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all ${activeTab === 'text' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:bg-slate-200'}`}
              >
                텍스트설정
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar p-6">
            <div className="grid grid-cols-2 gap-6">
            
            {/* 행사 정보 입력 */}
            {activeTab === 'text' && (
            <div>
              <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-3"><Building2 size={18} className="text-rose-500"/> 행사 정보 입력</h3>
              <div className="space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400">주최 (Host - 하단)</label>
                  <div className="relative">
                    <input 
                      list="host-options"
                      type="text" 
                      placeholder="주최 선택 또는 입력" 
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none"
                      value={design.customHost}
                      onChange={(e) => setDesign({...design, customHost: e.target.value})}
                    />
                    <datalist id="host-options">
                        {availableHosts.map(h => <option key={h} value={h} />)}
                    </datalist>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400">학교/타이틀 (Title - 상단)</label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                        <input 
                        list="title-options"
                        type="text" 
                        placeholder="타이틀 선택 또는 입력" 
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 focus:ring-2 focus:ring-blue-500 outline-none"
                        value={design.customSchool}
                        onChange={(e) => setDesign({...design, customSchool: e.target.value})}
                        />
                        <datalist id="title-options">
                            {availableTitles.map(t => <option key={t} value={t} />)}
                        </datalist>
                    </div>
                    {/* Color Picker for School Title */}
                    <div className="relative w-9 shrink-0">
                        <input 
                            type="color" 
                            className="w-full h-full p-0 border-none bg-transparent cursor-pointer rounded-lg overflow-hidden"
                            value={design.schoolColor}
                            onChange={(e) => setDesign({...design, schoolColor: e.target.value})}
                            title="타이틀 글꼴 색상"
                        />
                    </div>
                  </div>
                  {/* [New] Title Size & Position Sliders */}
                  <div className="pt-2 space-y-2 border-t border-slate-100 mt-2">
                    {/* Title Font Size */}
                    <div>
                        <div className="flex items-center justify-between mb-1">
                           <span className="text-[9px] text-slate-400 font-bold">타이틀 크기</span>
                           <span className="text-[9px] text-blue-600 font-bold">{design.schoolFontSize}pt</span>
                        </div>
                        <input 
                          type="range" 
                          min="10" 
                          max="40" 
                          step="1" 
                          value={design.schoolFontSize} 
                          onChange={e => setDesign({...design, schoolFontSize: Number(e.target.value)})} 
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                    </div>
                    {/* Title Vertical Position */}
                    <div>
                        <div className="flex items-center justify-between mb-1">
                           <span className="text-[9px] text-slate-400 font-bold flex items-center gap-1"><ArrowUpDown size={8}/> 타이틀 위치 (Top)</span>
                           <span className="text-[9px] text-blue-600 font-bold">{design.schoolTopMargin}mm</span>
                        </div>
                        <input 
                          type="range" 
                          min="0" 
                          max="200" 
                          step="1" 
                          value={design.schoolTopMargin} 
                          onChange={e => setDesign({...design, schoolTopMargin: Number(e.target.value)})} 
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                    </div>
                    {/* [New] Title Horizontal Position */}
                    <div>
                        <div className="flex items-center justify-between mb-1">
                           <span className="text-[9px] text-slate-400 font-bold flex items-center gap-1"><ArrowLeftRight size={8}/> 타이틀 위치 (Left/Right)</span>
                           <span className="text-[9px] text-blue-600 font-bold">{design.schoolHorizontalOffset}mm</span>
                        </div>
                        <input 
                          type="range" 
                          min="-40" 
                          max="40" 
                          step="1" 
                          value={design.schoolHorizontalOffset} 
                          onChange={e => setDesign({...design, schoolHorizontalOffset: Number(e.target.value)})} 
                          className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                        />
                    </div>
                  </div>
                </div>
              </div>
            </div>
            )}

            {/* 디자인 레이아웃 설정 */}
            
            {activeTab === 'layout' && (
            <div className="col-span-2">
              <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-3"><Layout size={18} className="text-indigo-500"/> 레이아웃</h3>
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <span className="text-xs font-bold text-slate-500 mb-2 block">사진 위치</span>
                  <div className="flex bg-slate-50 p-1 rounded-xl">
                    <button 
                      onClick={() => setDesign({...design, photoPosition: 'left'})}
                      className={`flex-1 py-2 rounded-lg flex items-center justify-center transition-all ${design.photoPosition === 'left' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:bg-white/50'}`}
                      title="좌측 배치"
                    >
                      <AlignLeft size={16} />
                    </button>
                    <button 
                      onClick={() => setDesign({...design, photoPosition: 'top'})}
                      className={`flex-1 py-2 rounded-lg flex items-center justify-center transition-all ${design.photoPosition === 'top' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:bg-white/50'}`}
                      title="상단 배치"
                    >
                      <AlignCenter size={16} />
                    </button>
                    <button 
                      onClick={() => setDesign({...design, photoPosition: 'right'})}
                      className={`flex-1 py-2 rounded-lg flex items-center justify-center transition-all ${design.photoPosition === 'right' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:bg-white/50'}`}
                      title="우측 배치"
                    >
                      <AlignRight size={16} />
                    </button>
                  </div>
                </div>

                {/* 텍스트 상하 위치 조절 슬라이더 */}
                <div>
                  <span className="text-xs font-bold text-slate-500 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1"><ArrowUpDown size={10}/> 텍스트 위치 (상하)</span>
                    <span className="text-blue-600">{design.textTopMargin}mm</span>
                  </span>
                  <input 
                    type="range" 
                    min="-20" 
                    max="20" 
                    step="1" 
                    value={design.textTopMargin} 
                    onChange={e => setDesign({...design, textTopMargin: Number(e.target.value)})} 
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>

                {/* 텍스트 좌우 위치 조절 슬라이더 */}
                <div>
                  <span className="text-xs font-bold text-slate-500 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1"><ArrowLeftRight size={10}/> 텍스트 위치 (좌우)</span>
                    <span className="text-blue-600">{design.textHorizontalOffset}mm</span>
                  </span>
                  <input 
                    type="range" 
                    min="-40" 
                    max="40" 
                    step="1" 
                    value={design.textHorizontalOffset} 
                    onChange={e => setDesign({...design, textHorizontalOffset: Number(e.target.value)})} 
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>

                {/* 주최 위치 조절 (상하) */}
                <div>
                  <span className="text-xs font-bold text-slate-500 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1"><ArrowUpDown size={10}/> 주최 위치 (Bottom)</span>
                    <span className="text-blue-600">{design.hostBottomMargin}mm</span>
                  </span>
                  <input 
                    type="range" 
                    min="0" 
                    max="30" 
                    step="1" 
                    value={design.hostBottomMargin} 
                    onChange={e => setDesign({...design, hostBottomMargin: Number(e.target.value)})} 
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>

                {/* 주최 위치 조절 (좌우) */}
                <div>
                  <span className="text-xs font-bold text-slate-500 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1"><ArrowLeftRight size={10}/> 주최 위치 (Left/Right)</span>
                    <span className="text-blue-600">{design.hostHorizontalOffset}mm</span>
                  </span>
                  <input 
                    type="range" 
                    min="-40" 
                    max="40" 
                    step="1" 
                    value={design.hostHorizontalOffset} 
                    onChange={e => setDesign({...design, hostHorizontalOffset: Number(e.target.value)})} 
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>

                {/* 사진 수직 위치 조절 슬라이더 */}
                <div>
                  <span className="text-xs font-bold text-slate-500 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1"><ArrowUpDown size={10}/> 사진 위치 (Top)</span>
                    <span className="text-blue-600">{design.photoTopMargin}mm</span>
                  </span>
                  <input 
                    type="range" 
                    min="0" 
                    max="60" 
                    step="1" 
                    value={design.photoTopMargin} 
                    onChange={e => setDesign({...design, photoTopMargin: Number(e.target.value)})} 
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>

                {/* 사진 수평 위치 조절 슬라이더 */}
                <div>
                  <span className="text-xs font-bold text-slate-500 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1"><ArrowLeftRight size={10}/> 사진 위치 (Left)</span>
                    <span className="text-blue-600">{design.photoLeftMargin}mm</span>
                  </span>
                  <input 
                    type="range" 
                    min="-20" 
                    max="20" 
                    step="1" 
                    value={design.photoLeftMargin} 
                    onChange={e => setDesign({...design, photoLeftMargin: Number(e.target.value)})} 
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>

                {/* 사진 크기 조절 슬라이더 */}
                <div>
                  <span className="text-xs font-bold text-slate-500 mb-1 flex items-center justify-between">
                    <span>사진 크기 비율</span>
                    <span className="text-blue-600">{design.photoScale}%</span>
                  </span>
                  <input 
                    type="range" 
                    min="50" 
                    max="150" 
                    step="5" 
                    value={design.photoScale} 
                    onChange={e => setDesign({...design, photoScale: Number(e.target.value)})} 
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>
              </div>
            </div>
            )}

            {activeTab === 'design' && (
            <div className="col-span-2">
              <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-3"><ImageIcon size={18} className="text-amber-500"/> 디자인 요소</h3>
              <div className="grid grid-cols-2 gap-6">
                <label className="block">
                  <span className="text-xs font-bold text-slate-500 mb-1 block">배경 이미지</span>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 cursor-pointer bg-slate-50 border border-dashed border-slate-300 rounded-xl p-3 flex flex-col items-center justify-center hover:bg-slate-100 transition-colors">
                      <Upload size={16} className="text-slate-400 mb-1"/>
                      <span className="text-[10px] font-bold text-slate-500">Upload BG</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, 'bg')} />
                    </label>
                    {design.bgImage && <button onClick={() => setDesign(p => ({...p, bgImage: null}))} className="p-3 bg-rose-50 text-rose-500 rounded-xl hover:bg-rose-100"><Trash2 size={16}/></button>}
                  </div>
                </label>
                <label className="block">
                  <span className="text-xs font-bold text-slate-500 mb-1 block">로고 이미지</span>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 cursor-pointer bg-slate-50 border border-dashed border-slate-300 rounded-xl p-3 flex flex-col items-center justify-center hover:bg-slate-100 transition-colors">
                      <Upload size={16} className="text-slate-400 mb-1"/>
                      <span className="text-[10px] font-bold text-slate-500">Upload Logo</span>
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, 'logo')} />
                    </label>
                    {design.logoImage && <button onClick={() => setDesign(p => ({...p, logoImage: null}))} className="p-3 bg-rose-50 text-rose-500 rounded-xl hover:bg-rose-100"><Trash2 size={16}/></button>}
                  </div>
                </label>

                {/* [New] 로고 상세 설정 (로고 있을 때만 표시) */}
                {design.logoImage && (
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-3 animate-in fade-in slide-in-from-top-2">
                        <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500 pb-1 border-b border-slate-200">
                            <Settings size={10} /> 로고 상세 설정
                        </div>
                        {/* 로고 크기 */}
                        <div>
                            <div className="flex justify-between text-[9px] font-bold text-slate-400 mb-1">
                                <span>크기 (Scale)</span>
                                <span className="text-blue-600">{design.logoScale}%</span>
                            </div>
                            <input type="range" min="10" max="200" step="5" value={design.logoScale} onChange={e => setDesign({...design, logoScale: Number(e.target.value)})} className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"/>
                        </div>
                        {/* 로고 상하 */}
                        <div>
                            <div className="flex justify-between text-[9px] font-bold text-slate-400 mb-1">
                                <span>상하 위치 (Top)</span>
                                <span className="text-blue-600">{design.logoTopMargin}mm</span>
                            </div>
                            <input type="range" min="0" max="50" step="1" value={design.logoTopMargin} onChange={e => setDesign({...design, logoTopMargin: Number(e.target.value)})} className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"/>
                        </div>
                        {/* 로고 좌우 */}
                        <div>
                            <div className="flex justify-between text-[9px] font-bold text-slate-400 mb-1">
                                <span>좌우 위치 (Right)</span>
                                <span className="text-blue-600">{design.logoRightMargin}mm</span>
                            </div>
                            <input type="range" min="0" max="50" step="1" value={design.logoRightMargin} onChange={e => setDesign({...design, logoRightMargin: Number(e.target.value)})} className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"/>
                        </div>
                    </div>
                )}
              </div>
            </div>
            )}

            {activeTab === 'text' && (
            <div>
              <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-3"><Type size={18} className="text-emerald-500"/> 텍스트 설정</h3>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-2 bg-slate-50 rounded-lg">
                  <span className="text-xs font-bold text-slate-600">이름 표시</span>
                  <input type="checkbox" checked={design.showName} onChange={e => setDesign({...design, showName: e.target.checked})} className="w-4 h-4 accent-blue-600"/>
                </div>
                <div className="flex items-center justify-between p-2 bg-slate-50 rounded-lg">
                  <span className="text-xs font-bold text-slate-600">수강생번호 표시</span>
                  <input type="checkbox" checked={design.showStudentId} onChange={e => setDesign({...design, showStudentId: e.target.checked})} className="w-4 h-4 accent-blue-600"/>
                </div>
                <div className="flex items-center justify-between p-2 bg-slate-50 rounded-lg">
                  <span className="text-xs font-bold text-slate-600">소속(교회) 표시</span>
                  <input type="checkbox" checked={design.showOrg} onChange={e => setDesign({...design, showOrg: e.target.checked})} className="w-4 h-4 accent-blue-600"/>
                </div>
                <div className="flex items-center justify-between p-2 bg-slate-50 rounded-lg">
                  <span className="text-xs font-bold text-slate-600">과목/직함 표시</span>
                  <input type="checkbox" checked={design.showRole} onChange={e => setDesign({...design, showRole: e.target.checked})} className="w-4 h-4 accent-blue-600"/>
                </div>
                <div className="flex items-center justify-between p-2 bg-slate-50 rounded-lg">
                  <span className="text-xs font-bold text-slate-600">사진 표시</span>
                  <input type="checkbox" checked={design.showPhoto} onChange={e => setDesign({...design, showPhoto: e.target.checked})} className="w-4 h-4 accent-blue-600"/>
                </div>
                <div className="flex items-center justify-between p-2 bg-slate-50 rounded-lg">
                  <span className="text-xs font-bold text-slate-600">QR코드 표시</span>
                  <input type="checkbox" checked={design.showQr} onChange={e => setDesign({...design, showQr: e.target.checked})} className="w-4 h-4 accent-blue-600"/>
                </div>
                
                {/* QR 크기 조절 슬라이더 (최대 200%로 변경) */}
                {design.showQr && (
                  <div className="px-2 pt-1 pb-2">
                    <span className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                      <span>QR 크기</span>
                      <span className="text-blue-600">{design.qrScale}%</span>
                    </span>
                    <input 
                      type="range" 
                      min="50" 
                      max="200" 
                      step="5" 
                      value={design.qrScale} 
                      onChange={e => setDesign({...design, qrScale: Number(e.target.value)})} 
                      className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                    />
                  </div>
                )}
                
                <div className="pt-2">
                  <span className="text-xs font-bold text-slate-500 mb-1 block">이름 폰트 크기 ({design.fontSize}pt)</span>
                  <input 
                    type="range" 
                    min="10" 
                    max="40" 
                    step="1" 
                    value={design.fontSize} 
                    onChange={e => setDesign({...design, fontSize: Number(e.target.value)})} 
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                  />
                </div>
              </div>
            </div>
            )}
            </div>
          </div>
        </div>

        {/* 중앙: 미리보기 */}
        <div className="flex-1 bg-slate-200/50 rounded-[2rem] border-2 border-dashed border-slate-300 flex flex-col items-center justify-center p-8 relative overflow-hidden">
          <div className="absolute top-4 left-4 bg-white/80 backdrop-blur px-3 py-1.5 rounded-full text-xs font-bold text-slate-500 shadow-sm border border-white">
            실시간 미리보기 (100% Scale)
          </div>
          <div className="shadow-2xl ring-4 ring-white/50 rounded-lg">
            {renderSingleBadge(PREVIEW_DATA)}
          </div>
          <div className="mt-8 text-center text-slate-400 text-xs font-medium">
            * 실제 출력 시 A4 용지에 맞춰 자동 배치됩니다.<br/>
            * {selectedSize.name} 기준 A4 1장당 {selectedSize.cols * selectedSize.rows}개 출력
          </div>
        </div>

        {/* 오른쪽: 대상 선택 */}
        <div className="w-80 bg-white rounded-[2rem] border border-slate-100 shadow-sm flex flex-col overflow-hidden shrink-0">
          <div className="p-5 border-b border-slate-50">
            <h3 className="font-bold text-slate-800 mb-3 flex items-center gap-2"><CheckSquare size={18} className="text-indigo-500"/> 대상 선택 ({selectedIds.length})</h3>
            
            <div className="flex bg-slate-100 p-1 rounded-xl mb-3">
              <button onClick={() => { setTargetGroup('student'); setSelectedIds([]); }} className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${targetGroup === 'student' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:bg-slate-200'}`}>수강생명찰</button>
              <button onClick={() => { setTargetGroup('instructor'); setSelectedIds([]); }} className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all ${targetGroup === 'instructor' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-500 hover:bg-slate-200'}`}>강사명찰</button>
            </div>

            <div className="relative mb-3">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input 
                type="text" 
                placeholder="이름 검색..." 
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border-none rounded-xl text-xs font-bold shadow-inner outline-none focus:ring-2 focus:ring-indigo-500"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button 
              onClick={toggleSelectAll}
              className="w-full py-2 bg-indigo-50 text-indigo-600 rounded-xl text-xs font-bold hover:bg-indigo-100 transition-colors"
            >
              {selectedIds.length === filteredStudents.length ? '전체 해제' : '전체 선택'}
            </button>
          </div>
          
          <div className="flex-1 overflow-y-auto custom-scrollbar p-2">
            {filteredStudents.length > 0 ? (
              filteredStudents.map(student => (
                <div 
                  key={student.id}
                  onClick={() => toggleSelectOne(student.id)}
                  className={`flex items-center gap-3 p-3 mb-1 rounded-xl cursor-pointer transition-all border ${selectedIds.includes(student.id) ? 'bg-indigo-50 border-indigo-200' : 'bg-white border-transparent hover:bg-slate-50'}`}
                >
                  <div className={`w-4 h-4 rounded border flex items-center justify-center ${selectedIds.includes(student.id) ? 'bg-indigo-600 border-indigo-600' : 'border-slate-300'}`}>
                    {selectedIds.includes(student.id) && <CheckSquare size={12} className="text-white" />}
                  </div>
                  <div>
                    <div className="font-bold text-xs text-slate-800">{student.name}</div>
                    <div className="text-[10px] text-slate-400">{student.church || '-'}</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-10 text-slate-400 text-xs">검색 결과 없음</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BadgeManagement;
