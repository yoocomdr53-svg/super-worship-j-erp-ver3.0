import React, { useState, useEffect } from 'react';
import { 
  ScanBarcode, 
  Search, 
  RefreshCw, 
  Loader2, 
  Download,
  Mail,
  Smartphone,
  CheckCircle2
} from 'lucide-react';
import QRCode from 'react-qr-code';
import { sheetService } from '../sheetService';
import { MOCK_STUDENTS } from '../constants';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

interface StudentBarcode {
  id: string;
  name: string;
  course: string;
  email: string;
  phone: string;
  qrValue: string;
}

const BarcodeManagement: React.FC = () => {
  const [students, setStudents] = useState<StudentBarcode[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const showToast = (message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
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

  const fetchStudents = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();
    
    try {
      if (isConnected) {
        const result = await sheetService.fetchTable<any>('Students', force);
        if (result && Array.isArray(result)) {
          const mapped = result.map((item: any, index: number) => {
            const id = String(getValue(item, ["수강생번호", "id", "번호"]) || `PENDING-${index}`).trim();
            const name = String(getValue(item, ["성명", "학생명", "성함", "이름"]) || "").trim();
            const course = String(getValue(item, ["수강과목", "과목", "course"]) || "미지정").trim();
            const email = String(getValue(item, ["이메일", "email"]) || "").trim();
            const phone = String(getValue(item, ["전화번호", "연락처", "휴대폰"]) || "").trim();
            
            // [중요 수정] QR 인식률 향상을 위해 데이터 단순화
            // 복잡한 JSON 대신 ID만 담아서 QR 패턴을 단순하게 만듦 (웹캠 인식률 대폭 상승)
            const qrData = id;

            return {
              id,
              name,
              course,
              email,
              phone,
              qrValue: qrData
            };
          }).filter(s => s.id && s.name);
          setStudents(mapped);
        }
      } else {
        // Mock 데이터 사용 시
        const mapped = MOCK_STUDENTS.map(s => ({
          id: s.id,
          name: s.name,
          course: s.course || '미지정',
          email: s.email || '',
          phone: s.phone || '',
          qrValue: s.id // 단순 ID만 사용
        }));
        setStudents(mapped);
      }
    } catch (error) {
      console.error("Barcode data fetch error:", error);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    fetchStudents();
  }, []);

  useAutoRefresh(fetchStudents, ['Students']);

  // QR 코드 이미지 다운로드 핸들러 (여백 추가 및 고해상도 적용)
  const handleDownloadQR = (student: StudentBarcode) => {
    const svg = document.getElementById(`qr-${student.id}`);
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const img = new Image();
    
    // 다운로드할 이미지 전체 크기 (300px)
    const exportSize = 300;
    // QR 코드가 그려질 내부 크기 (여백 확보를 위해 줄임)
    const qrSize = 250; 
    // 여백 크기 계산 ( (300 - 250) / 2 = 25px )
    const padding = (exportSize - qrSize) / 2;

    img.onload = () => {
      canvas.width = exportSize;
      canvas.height = exportSize;
      
      if (ctx) {
        // 1. 전체 배경을 흰색으로 채움 (여백 확보 - 인식률 핵심)
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        // 2. 이미지를 중앙에 그림 (여백 안쪽으로)
        ctx.drawImage(img, padding, padding, qrSize, qrSize);
        
        const pngFile = canvas.toDataURL("image/png");
        const downloadLink = document.createElement("a");
        downloadLink.download = `${student.name}_${student.id}_QR.png`;
        downloadLink.href = pngFile;
        downloadLink.click();
      }
    };
    
    // SVG 데이터를 Base64로 변환하여 이미지 소스로 설정
    img.src = "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(svgData)));
  };

  const handleSendSMS = (student: StudentBarcode) => {
    if (!student.phone) {
      showToast(`${student.name}님의 연락처 정보가 없습니다.`);
      return;
    }
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(student.id)}`;
    const message = `[Super j Worship ERP]\n${student.name}님의 출결용 QR코드 안내\n\n아래 링크를 눌러 QR코드를 확인하세요:\n${qrUrl}`;
    window.location.href = `sms:${student.phone}?body=${encodeURIComponent(message)}`;
    showToast(`${student.name}님(${student.phone})에게 SMS 앱을 실행합니다.`);
  };

  const handleSendEmail = async (student: StudentBarcode) => {
    if (!student.email) {
      showToast(`${student.name}님의 이메일 정보가 없습니다.`);
      return;
    }
    setLoading(true);
    try {
      const subject = `[Super j Worship ERP] {{name}}님의 출결용 QR코드 안내`;
      const body = `안녕하세요 {{name}}님,\n\n귀하의 출결용 QR코드 번호는 [{{id}}] 입니다.\n\n찬양예배자학교에 오셔서 스캐너에 이 번호의 QR코드를 인식해주세요.\n\n감사합니다.`;
      
      const success = await sheetService.sendAction('Students', 'sendEmail', {
        recipients: [{ email: student.email, name: student.name, id: student.id }],
        subject,
        body,
        isQRCode: true
      });

      if (success) {
        showToast(`${student.name}님(${student.email})에게 이메일을 발송했습니다.`);
      } else {
        showToast(`이메일 발송에 실패했습니다. 구글 앱스 스크립트 설정을 확인해주세요.`);
      }
    } catch (error) {
      showToast(`이메일 발송 중 오류가 발생했습니다.`);
    } finally {
      setLoading(false);
    }
  };

  const filteredStudents = students.filter(s => 
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    s.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.course.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const toggleSelectAll = () => {
    const allFilteredSelected = filteredStudents.length > 0 && filteredStudents.every(s => selectedIds.has(s.id));
    const newSelected = new Set(selectedIds);
    if (allFilteredSelected) {
      filteredStudents.forEach(s => newSelected.delete(s.id));
    } else {
      filteredStudents.forEach(s => newSelected.add(s.id));
    }
    setSelectedIds(newSelected);
  };

  const toggleSelect = (id: string) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedIds(newSelected);
  };

  const handleBatchSendSMS = (all: boolean) => {
    const targetStudents = all ? filteredStudents : filteredStudents.filter(s => selectedIds.has(s.id));
    if (targetStudents.length === 0) {
      showToast('발송할 대상을 선택해주세요.');
      return;
    }
    const validStudents = targetStudents.filter(s => s.phone);
    if (validStudents.length === 0) {
      showToast('선택된 대상 중 연락처 정보가 있는 수강생이 없습니다.');
      return;
    }
    const phones = validStudents.map(s => s.phone).join(',');
    const message = `[Super j Worship ERP] 찬양예배자학교 출결용 QR코드 안내입니다.\n(단체 문자는 개별 QR코드 링크 전송이 불가하므로, 개별 발송 기능을 이용하시거나 찬양예배자학교에서 직접 확인해주세요.)`;
    window.location.href = `sms:${phones}?body=${encodeURIComponent(message)}`;
    showToast(`총 ${validStudents.length}명에게 SMS 앱을 실행합니다.`);
  };

  const handleBatchSendEmail = async (all: boolean) => {
    const targetStudents = all ? filteredStudents : filteredStudents.filter(s => selectedIds.has(s.id));
    if (targetStudents.length === 0) {
      showToast('발송할 대상을 선택해주세요.');
      return;
    }
    const validStudents = targetStudents.filter(s => s.email);
    if (validStudents.length === 0) {
      showToast('선택된 대상 중 이메일 정보가 있는 수강생이 없습니다.');
      return;
    }
    
    setLoading(true);
    try {
      const subject = `[Super j Worship ERP] {{name}}님의 출결용 QR코드 안내`;
      const body = `안녕하세요 {{name}}님,\n\n귀하의 출결용 QR코드 번호는 [{{id}}] 입니다.\n\n찬양예배자학교에 오셔서 스캐너에 이 번호의 QR코드를 인식해주세요.\n\n감사합니다.`;
      
      const recipients = validStudents.map(s => ({ email: s.email, name: s.name, id: s.id }));
      
      const success = await sheetService.sendAction('Students', 'sendEmail', {
        recipients,
        subject,
        body,
        isQRCode: true
      });

      if (success) {
        showToast(`총 ${validStudents.length}명에게 이메일을 발송했습니다.`);
      } else {
        showToast(`이메일 발송에 실패했습니다. 구글 앱스 스크립트 설정을 확인해주세요.`);
      }
    } catch (error) {
      showToast(`이메일 발송 중 오류가 발생했습니다.`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500 pb-20 relative">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[200] animate-in slide-in-from-bottom-10 fade-in duration-300">
          <div className="bg-slate-800 text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 font-medium">
            <CheckCircle2 size={20} className="text-green-400" />
            {toastMessage}
          </div>
        </div>
      )}

      {loading && (
        <div className="fixed inset-0 z-[100] bg-white/60 backdrop-blur-[2px] flex flex-col items-center justify-center">
          <div className="bg-white p-8 rounded-3xl shadow-2xl border border-slate-100 flex flex-col items-center gap-4 animate-in zoom-in-95">
            <Loader2 className="text-blue-600 animate-spin" size={48} />
            <p className="text-lg font-bold text-slate-800 tracking-tight">데이터 생성 중...</p>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-3">
            <ScanBarcode className="text-slate-800" /> QR코드
          </h1>
          <p className="text-slate-500 font-medium mt-1">수강생별 고유 QR코드를 생성하고 다운로드하거나 발송합니다.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => handleBatchSendSMS(false)} className="px-4 py-2 bg-blue-50 text-blue-600 font-bold rounded-xl hover:bg-blue-100 transition-all text-sm flex items-center gap-2">
            <Smartphone size={16} /> 선택 SMS 발송
          </button>
          <button onClick={() => handleBatchSendEmail(false)} className="px-4 py-2 bg-indigo-50 text-indigo-600 font-bold rounded-xl hover:bg-indigo-100 transition-all text-sm flex items-center gap-2">
            <Mail size={16} /> 선택 이메일 발송
          </button>
          <button onClick={() => handleBatchSendEmail(true)} className="px-4 py-2 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 transition-all shadow-sm shadow-indigo-200 text-sm flex items-center gap-2">
            <Mail size={16} /> 전체 이메일 발송
          </button>
          <button onClick={() => fetchStudents(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 transition-all shadow-sm active:scale-95">
            <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* 검색 바 */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
        <input 
          type="text" 
          placeholder="이름, 수강생번호, 수강과목 검색..." 
          className="w-full pl-12 pr-4 py-4 bg-white border border-slate-100 rounded-2xl text-sm font-medium shadow-sm outline-none focus:ring-2 focus:ring-blue-500 transition-all [ime-mode:active]"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      {/* QR 코드 리스트 (테이블 형태) */}
      <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
                <th className="px-6 py-5 w-12 text-center">
                  <input 
                    type="checkbox" 
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    checked={filteredStudents.length > 0 && filteredStudents.every(s => selectedIds.has(s.id))}
                    onChange={toggleSelectAll}
                  />
                </th>
                <th className="px-8 py-5">수강생번호</th>
                <th className="px-6 py-5">이름/연락처</th>
                <th className="px-6 py-5">수강과목</th>
                <th className="px-8 py-5 text-center">QR 코드</th>
                <th className="px-8 py-5 text-center">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filteredStudents.length > 0 ? (
                filteredStudents.map((student) => (
                  <tr key={student.id} className={`hover:bg-slate-50/50 transition-colors ${selectedIds.has(student.id) ? 'bg-blue-50/30' : ''}`}>
                    <td className="px-6 py-6 text-center">
                      <input 
                        type="checkbox" 
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        checked={selectedIds.has(student.id)}
                        onChange={() => toggleSelect(student.id)}
                      />
                    </td>
                    <td className="px-8 py-6">
                      <span className="font-mono font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded text-xs">
                        {student.id}
                      </span>
                    </td>
                    <td className="px-6 py-6">
                      <div className="flex flex-col">
                        <span className="font-bold text-slate-800 text-base">{student.name}</span>
                        <div className="flex flex-col text-[10px] text-slate-400 mt-1 space-y-0.5">
                           <span>{student.phone || '연락처 없음'}</span>
                           <span>{student.email || '이메일 없음'}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-6">
                      <span className="px-3 py-1.5 bg-blue-50 text-blue-700 rounded-lg text-xs font-black uppercase tracking-wide">
                        {student.course}
                      </span>
                    </td>
                    <td className="px-8 py-6 text-center">
                      <div className="flex flex-col items-center">
                        <div className="bg-white p-2 rounded-xl border border-slate-200 shadow-sm">
                          {/* QR 코드 컴포넌트: 화면 표시용 */}
                          <QRCode 
                            id={`qr-${student.id}`}
                            value={student.qrValue}
                            size={80}
                            style={{ height: "auto", maxWidth: "100%", width: "80px" }}
                            viewBox={`0 0 256 256`}
                            level="M" // 오류 복원 레벨 설정 (L, M, Q, H) - 단순 ID이므로 M이면 충분
                          />
                        </div>
                        <p className="text-[10px] text-slate-400 mt-2 font-mono">Scan for Info</p>
                      </div>
                    </td>
                    <td className="px-8 py-6 text-center">
                      <div className="flex justify-center items-center gap-2">
                        <button 
                          onClick={() => handleDownloadQR(student)}
                          className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 text-slate-700 rounded-xl hover:bg-slate-200 transition-all active:scale-95 text-xs font-bold"
                          title="QR 이미지 다운로드"
                        >
                          <Download size={14} /> 다운로드
                        </button>
                        <button 
                          onClick={() => handleSendSMS(student)}
                          className="flex items-center gap-1.5 px-3 py-2 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-100 transition-all active:scale-95 text-xs font-bold"
                          title="SMS로 QR코드 발송"
                        >
                          <Smartphone size={14} /> SMS
                        </button>
                        <button 
                          onClick={() => handleSendEmail(student)}
                          className="flex items-center gap-1.5 px-3 py-2 bg-indigo-50 text-indigo-600 rounded-xl hover:bg-indigo-100 transition-all active:scale-95 text-xs font-bold"
                          title="이메일로 QR코드 발송"
                        >
                          <Mail size={14} /> 이메일
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-8 py-20 text-center text-slate-400 font-bold">
                    데이터가 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default BarcodeManagement;