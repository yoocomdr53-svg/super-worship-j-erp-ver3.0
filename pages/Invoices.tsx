
import React, { useState, useEffect, useMemo } from 'react';
import { 
  FileBarChart, 
  Search, 
  Send, 
  Download, 
  Loader2, 
  CheckCircle2, 
  RefreshCw, 
  AlertTriangle,
  Mail,
  Printer,
  Trash2,
  CheckSquare,
  Square,
  X,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import html2pdf from 'html2pdf.js';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { Payment, Student, Registration } from '../types';

const Invoices: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showSendModal, setShowSendModal] = useState(false);
  const [sendResult, setSendResult] = useState<{success: number, failed: number} | null>(null);
  
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  const [payments, setPayments] = useState<Payment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Helper to get value from multiple possible keys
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

  // 데이터 가져오기
  const fetchData = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();

    if (isConnected) {
      try {
        const result = await sheetService.fetchMultiple(['Payments', 'Students', 'Registrations'], force);
        if (result) {
            if (result.Payments) {
                setPayments(result.Payments.map((item: any) => {
                    let status = String(item["상태"] || item.status || "완료").trim();
                    if (status.includes('일부')) status = '일부결제';
                    if (status.includes('완료') || status.includes('완납')) status = '완료';
                    if (status.includes('미납') || status.includes('미수')) status = '미납';

                    let date = String(item["결제일"] || item["날짜"] || item.date || "").trim();
                    if (date) {
                        date = date.replace(/\./g, '-').replace(/\//g, '-');
                        if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(date)) {
                            const parts = date.split('-');
                            date = `${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
                        }
                    }

                    return {
                        id: String(item["결제ID"] || item.id || ""),
                        studentId: String(item["수강생번호"] || item.studentId || ""),
                        studentName: String(item["성명"] || item["학생명"] || item.studentName || ""),
                        courseName: String(item["수강강좌"] || item.courseName || ""),
                        registrationId: String(item["등록ID"] || item.registrationId || ""),
                        amount: Number(String(item["금액"] || item["결제금액"] || item.amount || "0").replace(/[^0-9.-]+/g, "")),
                        date: date,
                        type: (item["구분"] || item.type || "수납") as any,
                        method: (item["결제수단"] || item["수단"] || item.method || "카드") as any,
                        status: status as any,
                    };
                }));
            }
            if (result.Students) {
                setStudents(result.Students.map((item: any, index: number) => ({
                    id: getValue(item, ["수강생번호", "id", "번호"]) || `PENDING-${index}`,
                    name: getValue(item, ["성명", "학생명", "성함", "이름"]),
                    phone: getValue(item, ["전화번호", "연락처", "휴대폰"]),
                    email: getValue(item, ["이메일", "email"]),
                    course: getValue(item, ["수강과목", "과목", "course"]),
                    status: (getValue(item, ["상태", "status"]) || "미등록") as any,
                    tuitionFee: Number(String(getValue(item, ["수강료", "tuitionFee", "금액"]) || "0").replace(/[^0-9.-]+/g, ""))
                } as Student)));
            }
            if (result.Registrations) {
                setRegistrations(result.Registrations.map((item: any) => ({
                    id: String(item["등록ID"] || item.id || ""),
                    studentId: String(item["수강생번호"] || item.studentId || ""),
                    status: (item["상태"] || item.status || "등록") as any,
                    monthlyFee: Number(String(item["월수강료"] || item.monthlyFee || "0").replace(/[^0-9.-]+/g, ""))
                } as Registration)));
            }
        }
      } catch (err) {
        console.error("Fetch Error:", err);
      }
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, ['Payments', 'Students', 'Registrations']);

  const derivedInvoices = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = String(currentMonth.getMonth() + 1).padStart(2, '0');
    const monthStr = `${year}-${month}`;

    // Filter out '완료' records
    const validPayments = payments.filter(p => {
        if (p.status === '미납' || p.status === '결제미완료' || p.status === '예정' || p.status === '일부결제') {
            const pMonth = p.date ? p.date.substring(0, 7) : '';
            if (pMonth) {
                const hasCompleted = payments.some(other => 
                    other.studentId === p.studentId && 
                    (other.status === '완료' || other.status === '결제완료') &&
                    other.date && other.date.startsWith(pMonth) &&
                    (other.courseName === p.courseName || !other.courseName || !p.courseName)
                );
                if (hasCompleted) return false;
            }
        }
        return true;
    });

    const invoiceList: any[] = [];

    // 1. Add actual unpaid/partial payments
    validPayments.forEach(p => {
        if (p.status === '미납' || p.status === '결제미완료' || p.status === '일부결제') {
            const student = students.find(s => s.id === p.studentId);
            const billedAmount = student?.tuitionFee || p.amount;
            const paidAmount = p.status === '일부결제' ? p.amount : 0;
            const balance = billedAmount - paidAmount;

            if (balance > 0) {
                invoiceList.push({
                    id: p.id,
                    studentId: p.studentId,
                    studentName: p.studentName,
                    courseName: p.courseName || '미지정',
                    totalAmount: billedAmount,
                    paidAmount: paidAmount,
                    balance: balance,
                    status: p.status,
                    date: p.date
                });
            }
        }
    });

    // 2. Add virtual unpaid records for students with no payment record this month
    students.forEach(student => {
        if (student.status === '미등록' || (student.status !== '취소' && student.tuitionFee && student.tuitionFee > 0)) {
            const hasPayment = payments.some(p => 
                p.studentId === student.id && 
                p.date && p.date.startsWith(monthStr)
            );

            if (!hasPayment) {
                invoiceList.push({
                    id: `VIRTUAL-${student.id}-${monthStr}`,
                    studentId: student.id,
                    studentName: student.name,
                    courseName: student.course || '미지정',
                    totalAmount: student.tuitionFee || 0,
                    paidAmount: 0,
                    balance: student.tuitionFee || 0,
                    status: '미납',
                    date: `${monthStr}-01`
                });
            }
        }
    });

    return invoiceList;
  }, [payments, students, currentMonth]);

  const filteredInvoices = useMemo(() => {
    return derivedInvoices.filter(item => 
      (item.studentName || '').includes(searchTerm) || 
      (item.courseName || '').includes(searchTerm) ||
      (item.studentId || '').includes(searchTerm)
    );
  }, [derivedInvoices, searchTerm]);

  const stats = useMemo(() => {
    const totalUnpaid = filteredInvoices.reduce((acc, curr) => acc + curr.balance, 0); 
    const totalRequest = filteredInvoices.reduce((acc, curr) => acc + curr.totalAmount, 0);
    const totalCollected = filteredInvoices.reduce((acc, curr) => acc + curr.paidAmount, 0);
    return { totalRequest, totalCollected, totalUnpaid };
  }, [filteredInvoices]);

  const handleDeleteClick = () => {
    if (selectedIds.length === 0) return;
    setDeleteConfirmOpen(true);
  };

  const executeDelete = async () => {
    setDeleteConfirmOpen(false);
    setLoading(true);
    
    if (sheetService.isConnected()) {
        try {
            // Virtual IDs cannot be deleted from sheet, but actual ones can
            const actualIds = selectedIds.filter(id => !id.startsWith('VIRTUAL-'));
            const promises = actualIds.map(id => 
                sheetService.sendAction('Payments', 'delete', { "결제ID": id })
            );
            await Promise.all(promises);
            await fetchData(true);
        } catch (e) {
            console.error(e);
            alert("삭제 중 오류 발생");
        }
    }
    
    setSelectedIds([]);
    setIsDeleteMode(false);
    setLoading(false);
  };

  const handleDownloadPDF = () => {
    const element = document.getElementById('invoice-table-container');
    if (element) {
        const opt = {
            margin: 10,
            filename: `Unpaid_Invoices_List.pdf`,
            image: { type: 'jpeg' as const, quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' as const }
        };
        html2pdf().from(element).set(opt).save();
    }
  };
  
  const handlePrintList = () => {
    const tableContainer = document.getElementById('invoice-table-container');
    if (!tableContainer) return;
    const printWindow = window.open('', '_blank', 'width=1200,height=800');
    if (!printWindow) return;

    printWindow.document.write(`
        <html><head><title>미수관리 리스트</title><script src="https://cdn.tailwindcss.com"></script></head>
        <body class="p-8">
          <h1 class="text-2xl font-bold mb-4">미수 현황 리포트</h1>
          <div class="mb-4 text-right font-bold">총 미수액: ${stats.totalUnpaid.toLocaleString()}원</div>
          ${tableContainer.innerHTML}
          <script>window.onload=function(){setTimeout(function(){window.print();},500);}</script>
        </body></html>
    `);
    printWindow.document.close();
  };

  const handleSendAll = () => {
    if (filteredInvoices.filter(i => i.balance > 0).length === 0) {
      alert("발송할 미납 내역이 없습니다.");
      return;
    }
    setSendResult(null);
    setShowSendModal(true);
  };

  const executeSendEmails = async () => {
    setIsSending(true);
    
    if (sheetService.isConnected()) {
        try {
            const targets = filteredInvoices.filter(inv => inv.balance > 0).map(inv => {
                const student = students.find(s => s.id === inv.studentId);
                return {
                    name: inv.studentName,
                    email: student ? student.email : "",
                    balance: inv.balance,
                    course: inv.courseName
                };
            });

            const validTargets = targets.filter(t => t.email && t.email.includes('@'));
            
            if (validTargets.length === 0) {
                alert("이메일 정보가 있는 미납 대상이 없습니다.\n학생 관리에서 이메일을 먼저 등록해주세요.");
                setIsSending(false);
                return;
            }

            const url = sheetService.getUrl();
            const response = await fetch(url, {
                method: 'POST',
                redirect: 'follow',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ 
                    action: 'sendEmail', 
                    data: { recipients: validTargets } 
                })
            });
            
            const result = await response.json();
            
            if (result && result.result === 'success') {
                setSendResult({ 
                    success: result.success || validTargets.length, 
                    failed: (result.failed || 0) + (targets.length - validTargets.length) 
                });
            } else {
                throw new Error(result?.message || "발송 실패");
            }
            setIsSending(false);

        } catch (e) {
            console.error("Send Error:", e);
            alert("발송 요청 중 오류가 발생했습니다.");
            setIsSending(false);
        }
    } else {
        setTimeout(() => {
            setSendResult({ success: filteredInvoices.length, failed: 0 });
            setIsSending(false);
        }, 1500);
    }
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-right-4 duration-500 pb-20">
      {loading && (
        <div className="fixed inset-0 z-[100] bg-white/60 backdrop-blur-[2px] flex flex-col items-center justify-center">
          <Loader2 className="text-blue-600 animate-spin mb-2" size={48} />
          <p className="font-bold text-slate-600">데이터 로딩 중...</p>
        </div>
      )}

      {/* 헤더 */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 tracking-tight">미수관리</h1>
            <p className="text-slate-500 font-medium mt-1 text-sm sm:text-base break-keep">수납관리에서 발생한 미수금(일부결제 잔액)을 집중 관리합니다.</p>
          </div>
          <div className="bg-white px-4 py-2.5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between sm:justify-center gap-4 w-full sm:w-auto">
            <button onClick={() => setCurrentMonth(new Date(currentMonth.setMonth(currentMonth.getMonth() - 1)))} className="text-slate-400 hover:text-slate-600"><ChevronLeft size={20}/></button>
            <span className="font-black text-slate-800 text-sm w-24 text-center">{currentMonth.getFullYear()}년 {currentMonth.getMonth() + 1}월</span>
            <button onClick={() => setCurrentMonth(new Date(currentMonth.setMonth(currentMonth.getMonth() + 1)))} className="text-slate-400 hover:text-slate-600"><ChevronRight size={20}/></button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <button onClick={() => fetchData(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 transition-all shadow-sm active:scale-95">
            <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
          </button>
          <button 
            onClick={() => { setIsDeleteMode(!isDeleteMode); setSelectedIds([]); }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all shadow-sm active:scale-95 ${isDeleteMode ? 'bg-rose-100 text-rose-600 border border-rose-200' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            <Trash2 size={18} /> {isDeleteMode ? '삭제 종료' : '삭제 모드'}
          </button>
          <div className="flex gap-2">
            <button onClick={handlePrintList} className="flex items-center gap-2 bg-slate-800 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-lg hover:bg-slate-900 transition-all active:scale-95 whitespace-nowrap">
              <Printer size={18} /> 출력
            </button>
            <button onClick={handleSendAll} className="flex items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold shadow-lg shadow-indigo-100 hover:bg-indigo-700 transition-all active:scale-95 whitespace-nowrap">
              <Send size={18} /> 미납 안내 발송
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {/* 요약 카드 */}
        <div className="bg-white p-6 rounded-[2rem] border border-rose-200 bg-rose-50/30 shadow-sm relative overflow-hidden group">
            <div className="absolute top-0 right-0 p-4 text-rose-100 group-hover:scale-110 transition-transform"><AlertTriangle size={80} /></div>
            <div className="text-center">
              <p className="text-sm font-bold text-rose-500 uppercase tracking-widest mb-2 flex items-center gap-2 justify-center"><AlertTriangle size={16} /> 미수금 잔액</p>
              <p className="text-4xl font-black text-rose-600 tracking-tight mb-2">{stats.totalUnpaid.toLocaleString()}원</p>
              <p className="text-xs font-bold text-slate-400">총 청구 {stats.totalRequest.toLocaleString()}원 중 {stats.totalCollected.toLocaleString()}원 납부됨</p>
            </div>
        </div>

        {/* 미수 현황 테이블 */}
        <div className={`bg-white rounded-[2.5rem] border shadow-sm overflow-hidden flex flex-col transition-colors duration-300 ${isDeleteMode ? 'border-rose-200 bg-rose-50/10' : 'border-slate-100'}`}>
          <div className="p-6 border-b border-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
            <div className="relative max-w-md w-full">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
              <input type="text" placeholder="학생명 또는 강좌명 검색..." className="w-full pl-12 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 transition-all" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </div>
            {isDeleteMode && selectedIds.length > 0 && (
                <button onClick={handleDeleteClick} className="flex items-center gap-2 bg-rose-600 text-white px-5 py-2 rounded-xl text-xs font-bold shadow-lg hover:bg-rose-700 transition-all active:scale-95 animate-in fade-in">
                    <Trash2 size={16} /> {selectedIds.length}건 삭제
                </button>
            )}
            <button onClick={handleDownloadPDF} className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-200 transition-all"><Download size={16} /> PDF</button>
          </div>

          <div className="overflow-x-auto" id="invoice-table-container">
            <table className="w-full text-left whitespace-nowrap">
              <thead>
                <tr className={`text-[11px] font-black uppercase tracking-widest border-b border-slate-100 ${isDeleteMode ? 'bg-rose-50/80 text-rose-400' : 'bg-slate-50/80 text-slate-400'}`}>
                  {isDeleteMode && (
                    <th className="px-4 py-5 w-12 text-center">
                        <button onClick={() => { if (selectedIds.length === filteredInvoices.length) setSelectedIds([]); else setSelectedIds(filteredInvoices.map(i => i.id)); }}>
                            {selectedIds.length > 0 && selectedIds.length === filteredInvoices.length ? <CheckSquare size={18} className="text-rose-500" /> : <Square size={18} className="text-slate-300" />}
                        </button>
                    </th>
                  )}
                  <th className="px-8 py-5">학생명 / ID</th>
                  <th className="px-6 py-5">수강 강좌</th>
                  <th className="px-6 py-5 text-right text-blue-600">청구 금액</th>
                  <th className="px-6 py-5 text-right text-emerald-600">납부 금액</th>
                  <th className="px-6 py-5 text-right text-rose-500">미수 잔액</th>
                  <th className="px-6 py-5 text-center">상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredInvoices.length > 0 ? filteredInvoices.map((inv, idx) => {
                  const isSelected = selectedIds.includes(inv.id);
                  return (
                    <tr key={`${inv.id}-${idx}`} className={`hover:bg-slate-50/50 transition-colors group ${isSelected ? 'bg-rose-50/30' : ''}`} onClick={() => { if (isDeleteMode) setSelectedIds(prev => prev.includes(inv.id) ? prev.filter(id => id !== inv.id) : [...prev, inv.id]); }}>
                      {isDeleteMode && (
                        <td className="px-4 py-5 text-center"><button onClick={(e) => { e.stopPropagation(); setSelectedIds(prev => prev.includes(inv.id) ? prev.filter(id => id !== inv.id) : [...prev, inv.id]); }}>{isSelected ? <CheckSquare size={18} className="text-rose-500" /> : <Square size={18} className="text-slate-300" />}</button></td>
                      )}
                      <td className="px-8 py-5"><div><p className="font-bold text-slate-800">{inv.studentName}</p><p className="text-[10px] font-mono font-bold text-slate-400">{inv.studentId}</p></div></td>
                      <td className="px-6 py-5"><span className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold">{inv.courseName}</span></td>
                      <td className="px-6 py-5 text-right font-bold text-slate-600">{inv.totalAmount.toLocaleString()}원</td>
                      <td className="px-6 py-5 text-right font-bold text-emerald-600">{inv.paidAmount.toLocaleString()}원</td>
                      <td className="px-6 py-5 text-right"><span className={`font-black ${inv.balance > 0 ? 'text-rose-500' : 'text-slate-300'}`}>{inv.balance.toLocaleString()}원</span></td>
                      <td className="px-6 py-5 text-center"><span className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wide ${inv.status === '완료' || inv.status === '결제완료' ? 'bg-emerald-100 text-emerald-700' : inv.status === '일부결제' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'}`}>{inv.status}</span></td>
                    </tr>
                  );
                }) : (
                  <tr><td colSpan={isDeleteMode ? 7 : 6} className="px-8 py-20 text-center text-slate-300 font-bold">미수 내역이 없습니다.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 발송 모달 (Email Sending) */}
      {showSendModal && (
        <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200 no-print">
          <div className="bg-white w-full max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 shadow-2xl animate-in zoom-in-95 relative">
            <button onClick={() => !isSending && setShowSendModal(false)} className="absolute top-6 right-6 text-slate-300 hover:text-slate-500"><X size={20} /></button>
            
            {!sendResult ? (
              isSending ? (
                <>
                  <div className="w-20 h-20 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto border-4 border-indigo-100 shadow-inner animate-pulse"><Mail size={40} /></div>
                  <div><h3 className="text-xl font-black text-slate-800 tracking-tight">안내 메일 발송 중...</h3><p className="text-slate-500 mt-2 text-sm font-bold">잠시만 기다려주세요.</p></div>
                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden"><div className="bg-indigo-500 h-full rounded-full animate-[progress_2s_ease-in-out_infinite]" style={{width: '60%'}}></div></div>
                </>
              ) : (
                <>
                  <div className="w-20 h-20 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto border-4 border-indigo-100 shadow-inner"><Send size={40} /></div>
                  <div>
                    <h3 className="text-xl font-black text-slate-800 tracking-tight">안내 메일 발송</h3>
                    <p className="text-slate-500 mt-2 text-sm font-bold">미납 잔액이 있는 {filteredInvoices.filter(i => i.balance > 0).length}명에게<br/>이메일을 전송하시겠습니까?</p>
                    <p className="text-xs text-rose-500 mt-1 font-bold">* 이메일 정보가 없는 학생은 제외됩니다.</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setShowSendModal(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold transition-all active:scale-95">취소</button>
                    <button onClick={executeSendEmails} className="flex-1 py-4 bg-indigo-600 text-white rounded-2xl font-bold shadow-lg hover:bg-indigo-700 transition-all active:scale-95">발송하기</button>
                  </div>
                </>
              )
            ) : (
              <>
                <div className="w-20 h-20 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto border-4 border-emerald-100 shadow-inner"><CheckCircle2 size={40} /></div>
                <div>
                  <h3 className="text-xl font-black text-slate-800 tracking-tight">발송 작업 완료</h3>
                  <p className="text-slate-500 mt-2 text-sm font-bold">성공: {sendResult.success}건 / 실패(이메일없음): {sendResult.failed}건</p>
                </div>
                <button onClick={() => setShowSendModal(false)} className="w-full py-4 bg-slate-900 text-white rounded-2xl font-bold shadow-lg hover:bg-black transition-all active:scale-95">확인</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* 삭제 확인 모달 */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[400] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 animate-in zoom-in-95 shadow-2xl border border-slate-100">
            <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border-4 border-rose-100 shadow-inner"><Trash2 size={40} /></div>
            <div><h3 className="text-xl font-bold text-slate-800">정말 삭제하시겠습니까?</h3><p className="text-slate-500 mt-2 text-sm leading-relaxed px-4">선택한 <span className="font-bold text-rose-600">{selectedIds.length}건</span>의 미수 데이터를 영구 삭제합니다.</p></div>
            <div className="flex gap-3"><button onClick={() => setDeleteConfirmOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold transition-all active:scale-95">아니오</button><button onClick={executeDelete} className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-bold transition-all active:scale-95 shadow-lg shadow-rose-100">예, 삭제합니다</button></div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Invoices;
