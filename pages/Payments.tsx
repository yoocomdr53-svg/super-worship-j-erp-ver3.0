
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  CreditCard, 
  Search, 
  RefreshCw, 
  Trash2, 
  CheckSquare, 
  Square, 
  FileText,
  Calendar as CalendarIcon,
  AlertCircle,
  Plus,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Download,
  Building2,
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  MoreVertical,
  X,
  Upload,
  Check,
  Loader2,
  Settings,
  Printer,
  Activity,
  Banknote,
  Edit3
} from 'lucide-react';
import { Payment, Student, Registration, BankAccount } from '../types';
import { sheetService } from '../sheetService';
import LoadingBar from '../components/LoadingBar';
import { MOCK_PAYMENTS, MOCK_BANK_ACCOUNTS } from '../constants';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

// --- Components ---

const BankCard: React.FC<{ 
  account: BankAccount; 
  payments: Payment[]; 
  onEdit: (account: BankAccount) => void;
  onDelete: (id: string) => void;
}> = ({ account, payments, onEdit, onDelete }) => {
  
  const monthlyDeposit = useMemo(() => {
    const now = new Date();
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    
    return payments
      .filter(p => 
        (p.method === '이체' || p.method === '계좌이체') && 
        p.bankAccountId === account.id &&
        p.date && p.date.startsWith(currentMonthPrefix) &&
        p.type === '수납'
      )
      .reduce((sum, p) => sum + p.amount, 0);
  }, [account.id, payments]);

  return (
    <div className="bg-yellow-400 p-6 rounded-[2.5rem] shadow-lg relative overflow-hidden min-w-[300px] flex-1 group transition-all hover:-translate-y-1">
      <div className="absolute top-0 right-0 p-8 opacity-10">
        <Building2 size={120} />
      </div>
      
      <div className="absolute top-4 right-4 flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity z-20">
        <button 
          onClick={(e) => { e.stopPropagation(); onEdit(account); }}
          className="p-2 bg-white/20 hover:bg-white/40 rounded-full backdrop-blur-sm text-slate-800 transition-colors"
        >
          <Edit3 size={16} />
        </button>
        <button 
          onClick={(e) => { e.stopPropagation(); onDelete(account.id); }}
          className="p-2 bg-white/20 hover:bg-rose-500/80 hover:text-white rounded-full backdrop-blur-sm text-slate-800 transition-colors"
        >
          <Trash2 size={16} />
        </button>
      </div>

      <div className="relative z-10 space-y-8">
        <div className="flex items-start gap-3">
          <div className="bg-white/20 p-2 rounded-xl backdrop-blur-sm">
            <Building2 size={24} className="text-slate-800" />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-sm">{account.bank}</h3>
            <p className="text-slate-700 text-lg font-black">{account.owner}</p>
          </div>
        </div>
        
        <div>
          <p className="text-slate-600 text-[10px] font-mono tracking-wider mb-4">{account.accountNumber}</p>
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-2">
            <div>
              <p className="text-[10px] text-slate-600 font-bold uppercase tracking-widest">이번 달 입금 (이체)</p>
              <p className="text-slate-800 font-black text-sm">+{monthlyDeposit.toLocaleString()}원</p>
            </div>
            <div className="sm:text-right">
              <p className="text-[10px] text-slate-600 font-bold uppercase tracking-widest">잔액 (잔고)</p>
              <p className="text-slate-900 font-black text-2xl">{account.balance.toLocaleString()}원</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const Payments: React.FC = () => {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(false);
  const [isFetching, setIsFetching] = useState(false); // 불러오는 중 (저장 중과 구분)
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'unpaid'>('all');
  const [currentMonth, setCurrentMonth] = useState(new Date());
  
  // Modals
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isBankModalOpen, setIsBankModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  
  // Selection
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Form States
  const [paymentForm, setPaymentForm] = useState<Partial<Payment>>({
    date: new Date().toISOString().split('T')[0],
    amount: '' as any,
    method: '카드',
    status: '완료',
    type: '수납',
    bankAccountId: '',
    proofUrl: '',
    cardCompany: ''
  });
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);

  const [bankForm, setBankForm] = useState<Partial<BankAccount>>({
    bank: 'KB국민은행',
    owner: '',
    accountNumber: '',
    balance: 0
  });
  const [editingBankId, setEditingBankId] = useState<string | null>(null);

  const [reportConfig, setReportConfig] = useState({
    title: '수납 및 재무 결과 보고서',
    subtitle: '학원 운영 재무 데이터 정기 리포트',
    showTitle: true,
    showSubtitle: true,
    showStats: true,
    paperSize: 'A4'
  });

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

  const fetchAllData = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) { setLoading(true); setIsFetching(true); }
    if (sheetService.isConnected()) {
      try {
        const data = await sheetService.fetchMultiple(['Payments', 'BankAccounts', 'Students', 'Registrations'], force);
        if (data) {
          if (data.Payments) {
            setPayments(data.Payments.map((item: any) => {
              let status = String(item["상태"] || item.status || "완료").trim();
              if (status.includes('일부')) status = '일부결제';
              if (status.includes('완료') || status.includes('완납')) status = '완료';
              if (status.includes('미납') || status.includes('미수')) status = '미납';
              
              let dateStr = String(item["수납일"] || item["수납날짜"] || item["결제일"] || item["결재일"] || item["결제날짜"] || item["결재날짜"] || item["날짜"] || item.date || "").trim();
              let date = "";
              if (dateStr) {
                // Remove all spaces to prevent double dashes
                dateStr = dateStr.replace(/\s+/g, '');
                // Replace . and / with -
                dateStr = dateStr.replace(/[\.\/]/g, '-');
                
                // If it's just numbers like 20240329
                if (/^\d{8}$/.test(dateStr)) {
                  date = `${dateStr.substring(0, 4)}-${dateStr.substring(4, 6)}-${dateStr.substring(6, 8)}`;
                } else {
                  // Ensure YYYY-MM-DD
                  const match = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
                  if (match) {
                    date = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
                  } else {
                    const d = new Date(dateStr);
                    if (!isNaN(d.getTime())) {
                      date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                    } else {
                      date = dateStr;
                    }
                  }
                }
              }

              return {
                id: String(item["결제ID"] || item["결재ID"] || item.id || ""),
                studentId: String(item["수강생번호"] || item.studentId || ""),
                studentName: String(item["성명"] || item["학생명"] || item.studentName || ""),
                courseName: String(item["수강강좌"] || item.courseName || ""),
                registrationId: String(item["등록ID"] || item.registrationId || ""),
                amount: Number(String(item["금액"] || item["결제금액"] || item.amount || "0").replace(/[^0-9.-]+/g, "")),
                date: date,
                type: (item["구분"] || item.type || "수납") as any,
                method: (item["결제수단"] || item["수단"] || item.method || "카드") as any,
                status: status as any,
                bankAccountId: String(item["입금계좌ID"] || item.bankAccountId || ""),
                proofUrl: String(item["증빙URL"] || item.proofUrl || ""),
                cardCompany: String(item["카드사"] || item.cardCompany || ""),
                transferBank: String(item["이체은행"] || item.transferBank || ""),
              };
            }));
          }
          if (data.BankAccounts) {
            setBankAccounts(data.BankAccounts.map((item: any) => ({
              id: String(item["계좌ID"] || item.id || ""),
              bank: String(item["은행명"] || item.bank || ""),
              accountNumber: String(item["계좌번호"] || item.accountNumber || ""),
              owner: String(item["계좌별칭"] || item.owner || ""),
              balance: Number(String(item["잔액"] || item.balance || "0").replace(/[^0-9.-]+/g, "")),
            })));
          }
          if (data.Students) {
            setStudents(data.Students.map((item: any, index: number) => ({
                id: getValue(item, ["수강생번호", "id", "번호"]) || `PENDING-${index}`,
                name: getValue(item, ["성명", "학생명", "성함", "이름"]),
                phone: getValue(item, ["전화번호", "연락처", "휴대폰"]),
                course: getValue(item, ["수강과목", "과목", "course"]),
                status: (getValue(item, ["상태", "status"]) || "미등록") as any,
                joinDate: getValue(item, ["등록일", "가입일"]),
                tuitionFee: Number(String(getValue(item, ["수강료", "tuitionFee", "금액"]) || "0").replace(/[^0-9.-]+/g, ""))
            } as Student)));
          }
          if (data.Registrations) {
            setRegistrations(data.Registrations.map((item: any) => ({
              id: String(item["등록ID"] || item.id || ""),
              studentId: String(item["수강생번호"] || item.studentId || ""),
              status: (item["상태"] || item.status || "등록") as any,
              monthlyFee: Number(String(item["월수강료"] || item.monthlyFee || "0").replace(/[^0-9.-]+/g, ""))
            } as Registration)));
          }
        }
      } catch (err) {
        console.error("Fetch Data Error:", err);
      }
    } else {
      setPayments(MOCK_PAYMENTS);
      setBankAccounts(MOCK_BANK_ACCOUNTS as any);
      setStudents([]); // Or mock students if needed
    }
    if (!silent) { setLoading(false); setIsFetching(false); }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  useAutoRefresh(fetchAllData, ['Payments', 'BankAccounts', 'Students', 'Registrations']);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setProofFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setProofPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePaymentSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    
    const isEdit = !!editingPaymentId;
    const id = isEdit ? editingPaymentId! : `PAY-${Date.now().toString().slice(-6)}`;
    const student = students.find(s => s.id === paymentForm.studentId);
    const selectedBank = bankAccounts.find(b => b.id === paymentForm.bankAccountId);
    
    let uploadedProofUrl = paymentForm.proofUrl || "";

    // Upload Proof if exists
    if (proofFile && proofPreview) {
      const uploadRes = await sheetService.uploadImage(id, proofFile.name, proofPreview, 'payment');
      if (uploadRes.success && uploadRes.url) {
        uploadedProofUrl = uploadRes.url;
      }
    }

    // Link to active registration if not already linked
    let regId = paymentForm.registrationId;
    if (!regId && paymentForm.studentId) {
        const activeReg = registrations.find(r => r.studentId === paymentForm.studentId && (r.status === '등록' || r.status === '활성'));
        if (activeReg) {
            regId = activeReg.id;
        }
    }

    const data = {
      "결제ID": id,
      "수강생번호": paymentForm.studentId,
      "성명": student?.name || "",
      "금액": paymentForm.amount,
      "결제일": paymentForm.date,
      "결제수단": paymentForm.method,
      "상태": paymentForm.status,
      "구분": paymentForm.type,
      "수강강좌": paymentForm.courseName || "",
      "입금계좌ID": paymentForm.bankAccountId || "",
      "증빙URL": uploadedProofUrl,
      "카드사": paymentForm.cardCompany || "",
      "이체은행": selectedBank?.bank || paymentForm.transferBank || "",
      "등록ID": regId || ""
    };

    if (sheetService.isConnected()) {
      await sheetService.sendAction('Payments', isEdit ? 'update' : 'add', data);
      await fetchAllData(true);
    } else {
      if (isEdit) {
        setPayments(prev => prev.map(p => p.id === id ? { ...p, ...paymentForm, studentName: student?.name || "", proofUrl: uploadedProofUrl } as Payment : p));
      } else {
        setPayments(prev => [...prev, { ...paymentForm, id, studentName: student?.name || "", proofUrl: uploadedProofUrl } as Payment]);
      }
    }
    
    setIsPaymentModalOpen(false);
    setEditingPaymentId(null);
    setProofFile(null);
    setProofPreview(null);
    setLoading(false);
  };

  const handleEditPayment = (payment: Payment) => {
    const isVirtual = payment.id.startsWith('VIRTUAL-');

    // Use the exact date from the payment record. Do not default to today.
    let formattedDate = payment.date || '';

    // Try to format date if it's not in YYYY-MM-DD
    if (formattedDate && !/^\d{4}-\d{2}-\d{2}$/.test(formattedDate)) {
        const d = new Date(formattedDate);
        if (!isNaN(d.getTime())) {
            // Use local date parts to avoid UTC shift
            formattedDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        } else {
            // Manual parsing fallback
            const match = formattedDate.match(/(\d{4})[.-/](\d{1,2})[.-/](\d{1,2})/);
            if (match) {
                formattedDate = `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
            }
        }
    }

    // Normalize method for form select
    let method = payment.method;
    if (method === '계좌이체') method = '이체';

    // Normalize status for form select
    let status = payment.status;
    if (status.includes('완료')) status = '완료';
    if (status.includes('미납')) status = '미납';
    if (status.includes('일부')) status = '일부결제';

    // Try to find student ID if missing but name exists
    let sId = payment.studentId?.trim();
    if (!sId && payment.studentName) {
        const s = students.find(st => st.name === payment.studentName?.trim());
        if (s) sId = s.id;
    }

    setPaymentForm({
      ...payment,
      id: isVirtual ? undefined : payment.id,
      amount: payment.amount || ('' as any),
      date: formattedDate,
      method: method,
      status: status,
      studentId: sId || '',
      studentName: payment.studentName || '',
      bankAccountId: payment.bankAccountId || '',
      proofUrl: payment.proofUrl || '',
      cardCompany: payment.cardCompany || '',
      transferBank: payment.transferBank || ''
    });
    
    if (isVirtual) {
      setEditingPaymentId(null);
    } else {
      setEditingPaymentId(payment.id);
    }
    
    setProofPreview(payment.proofUrl || null);
    setIsPaymentModalOpen(true);
  };

  const handleBankSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    
    const isEdit = !!editingBankId;
    const id = isEdit ? editingBankId : `BANK-${Date.now().toString().slice(-4)}`;
    
    const data = {
      "계좌ID": id,
      "은행명": bankForm.bank,
      "계좌별칭": bankForm.owner,
      "계좌번호": bankForm.accountNumber,
      "잔액": bankForm.balance
    };

    if (sheetService.isConnected()) {
      await sheetService.sendAction('BankAccounts', isEdit ? 'update' : 'add', data);
      await fetchAllData(true);
    } else {
      if (isEdit) {
        setBankAccounts(prev => prev.map(b => b.id === id ? { ...b, ...bankForm } as BankAccount : b));
      } else {
        setBankAccounts(prev => [...prev, { ...bankForm, id } as BankAccount]);
      }
    }
    
    setIsBankModalOpen(false);
    setEditingBankId(null);
    setLoading(false);
  };

  const handleEditBank = (bank: BankAccount) => {
    setBankForm(bank);
    setEditingBankId(bank.id);
    setIsBankModalOpen(true);
  };

  const handlePrint = () => {
    const content = document.getElementById('report-preview');
    if (!content) return;

    // Open a new window for printing
    const printWindow = window.open('', '_blank', 'width=1000,height=800');
    if (!printWindow) {
        alert('팝업 차단을 해제해주세요.');
        return;
    }

    // Gather all styles from the current document
    const styles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .map(node => node.outerHTML)
      .join('');

    printWindow.document.open();
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${reportConfig.title}</title>
          ${styles}
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&display=swap');
            body { 
              background: white; 
              font-family: 'Inter', sans-serif;
              -webkit-print-color-adjust: exact; 
              print-color-adjust: exact;
              margin: 0; 
              padding: 20px; 
            }
            #report-preview { 
              box-shadow: none !important; 
              margin: 0 auto !important; 
              transform: none !important; 
              width: 100% !important; 
              max-width: none !important;
              min-height: auto !important; 
              padding: 0 !important;
            }
            @page { 
              size: ${reportConfig.paperSize}; 
              margin: 10mm; 
            }
            ::-webkit-scrollbar { display: none; }
          </style>
        </head>
        <body>
          ${content.outerHTML}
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

  const handleDeleteBank = async (id: string) => {
    if (!window.confirm("정말 이 통장을 삭제하시겠습니까?")) return;
    setLoading(true);
    
    if (sheetService.isConnected()) {
      await sheetService.sendAction('BankAccounts', 'delete', { "계좌ID": id });
      await fetchAllData(true);
    } else {
      setBankAccounts(prev => prev.filter(b => b.id !== id));
    }
    setLoading(false);
  };


  const allPayments = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = String(currentMonth.getMonth() + 1).padStart(2, '0');
    const monthStr = `${year}-${month}`;

    // Filter out '미납' records if there is a '완료' record for the same student, month, and course
    const validPayments = payments.filter(p => {
        if (p.status === '미납' || p.status === '예정' || p.status === '일부결제') {
            const pMonth = p.date ? p.date.substring(0, 7) : '';
            if (pMonth) {
                const hasCompleted = payments.some(other => 
                    other.studentId === p.studentId && 
                    other.status === '완료' &&
                    other.date && other.date.startsWith(pMonth) &&
                    (other.courseName === p.courseName || !other.courseName || !p.courseName)
                );
                if (hasCompleted) return false;
            }
        }
        return true;
    });

    const virtualUnpaid: Payment[] = [];
    
    // 수납등록이 되지 않으면 전부 미납처리로 수강생관리 수강료를 기준으로 함
    students.forEach(student => {
      // 취소된 학생은 제외. 미등록 상태이거나 수강료가 있는 경우 미납으로 처리
      if (student.status === '미등록' || (student.status !== '취소' && student.tuitionFee && student.tuitionFee > 0)) {
        // Check if they already have a payment for this month
        const hasPayment = validPayments.some(p => 
          p.studentId === student.id && 
          p.date && p.date.startsWith(monthStr)
        );

        if (!hasPayment) {
          virtualUnpaid.push({
            id: `VIRTUAL-STU-${student.id}-${monthStr}`,
            studentId: student.id,
            studentName: student.name,
            courseName: student.course || '미지정',
            registrationId: '',
            amount: student.tuitionFee || 0,
            date: `${monthStr}-01`,
            type: '수납',
            method: '카드',
            status: '미납',
            bankAccountId: '',
            proofUrl: '',
            cardCompany: '',
            transferBank: ''
          });
        }
      }
    });

    return [...validPayments, ...virtualUnpaid];
  }, [payments, registrations, students, currentMonth]);

  const filteredPayments = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = String(currentMonth.getMonth() + 1).padStart(2, '0');
    const monthStr = `${year}-${month}`;

    return allPayments
      .filter(p => {
        const matchesSearch = (p.studentName || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
                             (p.courseName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                             (p.id || '').toLowerCase().includes(searchTerm.toLowerCase());
        
        if (!matchesSearch) return false;

        // Status Filter
        if (statusFilter === 'completed') {
          if (p.status !== '완료' && p.status !== '결제완료') return false;
        } else if (statusFilter === 'unpaid') {
          if (p.status !== '미납' && p.status !== '결제미완료' && p.status !== '일부결제') return false;
        }

        // If status filter is 'all', show all payments
        if (statusFilter === 'all') {
            return true;
        }

        return true;
      })
      .sort((a, b) => {
        // Sort by date descending
        const dateA = new Date(a.date).getTime() || 0;
        const dateB = new Date(b.date).getTime() || 0;
        return dateB - dateA;
      });
  }, [allPayments, searchTerm, currentMonth, statusFilter]);

  const monthlyStats = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = String(currentMonth.getMonth() + 1).padStart(2, '0');
    const monthStr = `${year}-${month}`;
    const monthly = allPayments.filter(p => p.date && p.date.startsWith(monthStr));
    
    // Total unpaid from all time
    const allUnpaid = allPayments.filter(p => p.status === '미납');
    const allPartial = allPayments.filter(p => p.status === '일부결제');
    
    // Total completed from all time
    const allCompleted = payments.filter(p => p.status === '완료');

    // Calculate partial unpaid amount
    const partialUnpaidAmount = allPartial.reduce((sum, p) => {
      const student = students.find(s => s.id === p.studentId);
      const billedAmount = student?.tuitionFee || p.amount; 
      return sum + Math.max(0, billedAmount - p.amount);
    }, 0);

    return {
      completed: monthly.filter(p => p.status === '완료').length,
      unpaid: monthly.filter(p => p.status === '미납').length,
      partial: monthly.filter(p => p.status === '일부결제').length,
      totalAmount: allCompleted.reduce((sum, p) => sum + p.amount, 0),
      totalUnpaidCount: allUnpaid.length + allPartial.length,
      totalUnpaidAmount: allUnpaid.reduce((sum, p) => sum + p.amount, 0) + partialUnpaidAmount,
      totalPartialUnpaidAmount: partialUnpaidAmount
    };
  }, [allPayments, payments, currentMonth, students]);

  // Calendar Logic
  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    
    const days = [];
    for (let i = 0; i < firstDay; i++) days.push(null);
    for (let i = 1; i <= daysInMonth; i++) days.push(i);
    return days;
  }, [currentMonth]);

  return (
    <div className="space-y-8 animate-in fade-in duration-700 pb-20">
      <LoadingBar id="Payments" show={isFetching} variant="inline" detail="수납 최신 데이터를 가져옵니다." />
      {/* Header Section */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight flex items-center gap-3">
            수납관리 <span className="text-slate-400 font-medium text-lg">(재무관리)</span>
          </h1>
          <p className="text-slate-500 font-bold mt-1">통장별 현황 모니터링 및 수납 내역을 일괄 관리합니다.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto">
          <div className="bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-1 shrink-0 w-full sm:w-auto">
            <button onClick={() => setViewMode('list')} className={`flex-1 sm:flex-none p-2 sm:p-2.5 rounded-xl transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:bg-slate-50'}`}><List size={18}/></button>
            <button onClick={() => setViewMode('calendar')} className={`flex-1 sm:flex-none p-2 sm:p-2.5 rounded-xl transition-all ${viewMode === 'calendar' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:bg-slate-50'}`}><LayoutGrid size={18}/></button>
          </div>
          
          <div className="bg-white px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between sm:justify-start gap-2 sm:gap-4 shrink-0 w-full sm:w-auto">
            <button onClick={() => setCurrentMonth(new Date(currentMonth.setMonth(currentMonth.getMonth() - 1)))} className="text-slate-400 hover:text-slate-600"><ChevronLeft size={18}/></button>
            <span className="font-black text-slate-800 text-[11px] sm:text-sm whitespace-nowrap">{currentMonth.getFullYear()}년 {currentMonth.getMonth() + 1}월</span>
            <button onClick={() => setCurrentMonth(new Date(currentMonth.setMonth(currentMonth.getMonth() + 1)))} className="text-slate-400 hover:text-slate-600"><ChevronRight size={18}/></button>
          </div>

          <div className="flex flex-wrap gap-2 w-full sm:w-auto">
            <button onClick={() => fetchAllData(true)} className="flex-1 sm:flex-none p-2.5 sm:p-3 bg-white border border-slate-200 rounded-2xl text-slate-500 hover:bg-slate-50 shadow-sm active:scale-95 transition-all flex justify-center items-center shrink-0">
              <RefreshCw size={18} className={loading ? 'animate-spin' : ''} />
            </button>
            
            <button onClick={() => setIsBankModalOpen(true)} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 sm:py-3 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded-2xl font-black text-[11px] sm:text-sm hover:bg-emerald-100 transition-all active:scale-95 whitespace-nowrap shrink-0">
              <Building2 size={16} /> 통장 관리
            </button>
            
            <button onClick={() => { 
              setIsPaymentModalOpen(true); 
              setEditingPaymentId(null); 
              const now = new Date();
              const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
              setPaymentForm({ date: today, amount: '' as any, method: '카드', status: '완료', type: '수납', bankAccountId: '', proofUrl: '', cardCompany: '' }); 
            }} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 sm:py-3 bg-blue-600 text-white rounded-2xl font-black text-[11px] sm:text-sm shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all active:scale-95 whitespace-nowrap shrink-0">
              <Plus size={16} /> 수납 등록
            </button>
            
            <button onClick={() => setIsReportModalOpen(true)} className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2.5 sm:py-3 bg-slate-900 text-white rounded-2xl font-black text-[11px] sm:text-sm shadow-xl hover:bg-slate-800 transition-all active:scale-95 whitespace-nowrap shrink-0">
              <Printer size={16} /> 리포트
            </button>
          </div>
        </div>
      </div>

      {/* Top Cards Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 flex gap-6 overflow-x-auto pb-2 custom-scrollbar no-scrollbar">
          {bankAccounts.length > 0 ? bankAccounts.map(acc => (
            <BankCard 
              key={acc.id} 
              account={acc} 
              payments={payments}
              onEdit={handleEditBank}
              onDelete={handleDeleteBank}
            />
          )) : (
            <div className="bg-slate-100 p-8 rounded-[2.5rem] flex-1 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200">
              <Wallet size={48} className="mb-2 opacity-20" />
              <p className="font-bold">등록된 통장이 없습니다.</p>
            </div>
          )}
        </div>
        
        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 p-8 opacity-5">
            <Activity size={100} />
          </div>
          <div className="relative z-10 h-full flex flex-col justify-between">
            <div>
              <h3 className="font-black text-slate-800 text-lg">이번 달 현황</h3>
              <p className="text-slate-400 text-xs font-bold">{currentMonth.toISOString().slice(0, 7)}</p>
            </div>
            
            <div className="space-y-3 my-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="text-xs font-bold text-slate-600">이번 달 완료</span>
                </div>
                <span className="font-black text-slate-800 text-sm">{monthlyStats.completed}건</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-amber-500" />
                  <span className="text-xs font-bold text-slate-600">이번 달 일부결제</span>
                </div>
                <span className="font-black text-slate-800 text-sm">{monthlyStats.partial}건</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-rose-500" />
                  <span className="text-xs font-bold text-slate-600">이번 달 미납</span>
                </div>
                <span className="font-black text-slate-800 text-sm">{monthlyStats.unpaid}건</span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-50">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-rose-600 shadow-[0_0_8px_rgba(225,29,72,0.4)]" />
                  <span className="text-xs font-black text-rose-600">누적 미납</span>
                </div>
                <span className="font-black text-rose-600 text-sm">{monthlyStats.totalUnpaidCount}건</span>
              </div>
            </div>
            
            <div className="pt-4 border-t border-slate-50 grid grid-cols-2 gap-4">
              <div>
                <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">총 수납액</p>
                <p className="text-lg font-black text-blue-600">{monthlyStats.totalAmount.toLocaleString()}원</p>
              </div>
              <div>
                <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">총 일부미납액</p>
                <p className="text-lg font-black text-amber-600">{monthlyStats.totalPartialUnpaidAmount.toLocaleString()}원</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content View */}
      {viewMode === 'list' ? (
        <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-8 border-b border-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
            <h2 className="text-lg sm:text-xl font-black text-slate-800 flex items-center gap-2">
              <div className="w-1 h-5 sm:h-6 bg-blue-600 rounded-full" />
              최근 수납 내역 <span className="text-slate-400 text-xs sm:text-sm font-bold">({filteredPayments.length}건)</span>
            </h2>
            
            <div className="flex flex-wrap items-center gap-2 sm:gap-4">
              <div className="flex bg-slate-100 p-1 rounded-xl shrink-0">
                <button 
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-xs font-black transition-all ${statusFilter === 'all' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                >전체</button>
                <button 
                  onClick={() => setStatusFilter('completed')}
                  className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-xs font-black transition-all ${statusFilter === 'completed' ? 'bg-emerald-500 text-white shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                >완료</button>
                <button 
                  onClick={() => setStatusFilter('unpaid')}
                  className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-xs font-black transition-all ${statusFilter === 'unpaid' ? 'bg-rose-500 text-white shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
                >미납</button>
              </div>

              <div className="relative flex-1 min-w-[120px] sm:max-w-xs">
                <Search className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input 
                  type="text" 
                  placeholder="학생명 검색..." 
                  className="w-full pl-9 sm:pl-12 pr-3 sm:pr-4 py-2 sm:py-3 bg-slate-50 border-none rounded-2xl text-xs sm:text-sm font-bold shadow-inner outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              
              {isDeleteMode ? (
                <div className="flex gap-2 animate-in fade-in shrink-0">
                  <button onClick={() => { setIsDeleteMode(false); setSelectedIds([]); }} className="px-3 sm:px-5 py-2 sm:py-2.5 bg-slate-100 text-slate-500 rounded-xl text-xs sm:text-sm font-bold hover:bg-slate-200">취소</button>
                  <button disabled={selectedIds.length === 0} onClick={() => setDeleteConfirmOpen(true)} className="px-3 sm:px-5 py-2 sm:py-2.5 bg-rose-600 text-white rounded-xl text-xs sm:text-sm font-bold shadow-lg hover:bg-rose-700 active:scale-95">삭제 ({selectedIds.length})</button>
                </div>
              ) : (
                <button onClick={() => setIsDeleteMode(true)} className="flex items-center gap-1.5 sm:gap-2 px-3 sm:px-5 py-2 sm:py-2.5 bg-rose-50 text-rose-600 border border-rose-100 rounded-xl text-xs sm:text-sm font-bold hover:bg-rose-100 active:scale-95 transition-all shrink-0">
                  <Trash2 size={14} className="sm:w-4 sm:h-4" /> <span className="hidden sm:inline">선택</span> 삭제
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left whitespace-nowrap">
              <thead>
                <tr className="bg-slate-50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
                  {isDeleteMode && (
                    <th className="px-6 py-6 w-12 text-center">
                      <button onClick={() => {
                        if (selectedIds.length === filteredPayments.length) setSelectedIds([]);
                        else setSelectedIds(filteredPayments.map(p => p.id));
                      }}>
                        {selectedIds.length === filteredPayments.length && filteredPayments.length > 0 ? <CheckSquare className="text-rose-500" size={18}/> : <Square className="text-slate-300" size={18}/>}
                      </button>
                    </th>
                  )}
                  <th className="px-10 py-6">결제일</th>
                  <th className="px-6 py-6">성명 / ID</th>
                  <th className="px-6 py-6">수강강좌</th>
                  <th className="px-6 py-6">금액</th>
                  <th className="px-6 py-6">결제수단</th>
                  <th className="px-6 py-6 text-center">증빙</th>
                  <th className="px-6 py-6 text-center">상태</th>
                  <th className="px-6 py-6 text-center">관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredPayments.length > 0 ? filteredPayments.map((p) => (
                  <tr key={p.id} className={`hover:bg-slate-50/50 transition-colors ${selectedIds.includes(p.id) ? 'bg-rose-50/30' : ''}`}>
                    {isDeleteMode && (
                      <td className="px-6 py-6 text-center">
                        <button onClick={() => setSelectedIds(prev => prev.includes(p.id) ? prev.filter(i => i !== p.id) : [...prev, p.id])}>
                          {selectedIds.includes(p.id) ? <CheckSquare className="text-rose-500" size={18}/> : <Square className="text-slate-300" size={18}/>}
                        </button>
                      </td>
                    )}
                    <td className="px-10 py-6">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-slate-50 text-slate-400 rounded-lg"><CalendarIcon size={16}/></div>
                        <span className="font-bold text-slate-700">{p.date ? p.date.split('T')[0] : ''}</span>
                      </div>
                    </td>
                    <td className="px-6 py-6">
                      <div className="flex flex-col">
                        <span className="font-black text-slate-800">{p.studentName}</span>
                        <span className="text-[10px] font-mono text-slate-400">{p.studentId}</span>
                      </div>
                    </td>
                    <td className="px-6 py-6 text-sm text-slate-500 font-bold">{p.courseName || '-'}</td>
                    <td className="px-6 py-6 font-black text-slate-900">{p.amount.toLocaleString()}원</td>
                    <td className="px-6 py-6">
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2 text-slate-500 font-bold text-xs">
                          {p.method === '카드' ? <CreditCard size={14}/> : <Banknote size={14}/>}
                          {p.method}
                        </div>
                        {(p.method === '이체' || p.method === '계좌이체') && p.bankAccountId && (
                          <span className="text-[9px] text-blue-500 font-bold bg-blue-50 px-1.5 py-0.5 rounded w-fit">
                            {bankAccounts.find(b => b.id === p.bankAccountId)?.owner || '알수없음'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-6 text-center">
                      {p.proofUrl ? (
                        <a href={p.proofUrl} target="_blank" rel="noopener noreferrer" className="inline-flex p-2 bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-600 rounded-lg transition-colors">
                          <FileText size={16} />
                        </a>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                    <td className="px-6 py-6 text-center">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black ${p.status === '완료' || p.status === '결제완료' ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'}`}>
                        {p.status}
                      </span>
                    </td>
                    <td className="px-6 py-6 text-center">
                      {!p.id.startsWith('VIRTUAL-') && (
                        <button onClick={() => handleEditPayment(p)} className="p-2 text-slate-300 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"><Edit3 size={18}/></button>
                      )}
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan={isDeleteMode ? 8 : 7} className="px-8 py-32 text-center text-slate-300 font-black text-lg">수납 내역이 존재하지 않습니다.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-[2.5rem] border border-slate-100 shadow-sm p-8">
          <div className="flex items-center gap-2 mb-8">
            <CalendarIcon className="text-blue-600" size={24} />
            <h2 className="text-xl font-black text-slate-800">{currentMonth.getFullYear()}-{String(currentMonth.getMonth() + 1).padStart(2, '0')} 수납 캘린더</h2>
          </div>
          
          <div className="grid grid-cols-7 gap-px bg-slate-100 border border-slate-100 rounded-3xl overflow-hidden">
            {['일', '월', '화', '수', '목', '금', '토'].map(day => (
              <div key={day} className="bg-slate-50 py-4 text-center text-[10px] font-black text-slate-400 tracking-widest">{day}</div>
            ))}
            {calendarDays.map((day, idx) => {
              const dateStr = day ? `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : '';
              const dayPayments = payments.filter(p => p.date && p.date.startsWith(dateStr));
              
              // Get today's date string in local timezone
              const today = new Date();
              const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
              const isToday = dateStr === todayStr;
              
              return (
                <div key={idx} className={`bg-white min-h-[120px] p-3 relative group transition-colors hover:bg-slate-50/50 ${!day ? 'bg-slate-50/30' : ''}`}>
                  {day && (
                    <>
                      <span className={`text-xs font-black ${isToday ? 'bg-blue-600 text-white w-6 h-6 flex items-center justify-center rounded-full' : 'text-slate-400'}`}>{day}</span>
                      <div className="mt-2 space-y-1">
                        {dayPayments.slice(0, 3).map(p => (
                          <div key={p.id} className={`text-[9px] px-1.5 py-0.5 rounded font-bold truncate ${p.status === '완료' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                            {p.studentName} {p.amount.toLocaleString()}
                          </div>
                        ))}
                        {dayPayments.length > 3 && <div className="text-[9px] text-slate-400 font-bold pl-1">+{dayPayments.length - 3}건 더보기</div>}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* --- Modals --- */}

      {/* Payment Registration Modal */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-lg rounded-[3rem] shadow-2xl overflow-hidden animate-in zoom-in-95 flex flex-col max-h-[95vh]">
            <div className="p-8 border-b border-slate-50 flex justify-between items-center shrink-0">
              <h2 className="text-2xl font-black text-slate-800">{editingPaymentId ? '수납 내역 수정' : '신규 수납 등록'}</h2>
              <button onClick={() => { 
                setIsPaymentModalOpen(false); 
                setEditingPaymentId(null); 
                const now = new Date();
                const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
                setPaymentForm({ date: today, amount: '' as any, method: '카드', status: '완료', type: '수납', bankAccountId: '', proofUrl: '', cardCompany: '' }); 
              }} className="p-2 text-slate-400 hover:text-slate-600"><X size={24}/></button>
            </div>
            
            <form onSubmit={handlePaymentSave} className="p-8 space-y-6 overflow-y-auto custom-scrollbar">
              <div className="space-y-2">
                <label className="text-xs font-black text-slate-500 ml-1">학생 선택 <span className="text-rose-500">*</span></label>
                <div className="relative">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                  <select 
                    required
                    className="w-full pl-12 pr-4 py-4 bg-slate-50 border-none rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500 appearance-none"
                    value={paymentForm.studentId}
                    onChange={(e) => {
                      const s = students.find(st => st.id === e.target.value);
                      const reg = registrations.find(r => r.studentId === e.target.value && (r.status === '등록' || r.status === '활성'));
                      const amount = reg ? reg.monthlyFee : (s?.tuitionFee !== undefined && s?.tuitionFee !== null ? s.tuitionFee : '');
                      setPaymentForm(prev => ({ ...prev, studentId: e.target.value, studentName: s?.name, courseName: s?.course, amount: amount as any }));
                    }}
                  >
                    <option value="">학생명을 검색하여 선택하세요</option>
                    {students
                      .filter(s => {
                        // 수정 중인 학생은 목록에 포함
                        if (s.id === paymentForm.studentId) return true;
                        
                        const monthStr = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`;
                        // 해당 월에 이미 수납 완료된 학생은 제외
                        const hasPaid = allPayments.some(p => 
                          p.studentId === s.id && 
                          (p.status === '완료' || p.status === '결제완료') && 
                          p.date && p.date.startsWith(monthStr)
                        );
                        return !hasPaid;
                      })
                      .map(s => <option key={s.id} value={s.id}>{s.name} ({s.id})</option>)}
                    {paymentForm.studentId && !students.some(s => s.id === paymentForm.studentId) && (
                      <option value={paymentForm.studentId}>{paymentForm.studentName || '알 수 없는 학생'} ({paymentForm.studentId})</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="bg-emerald-50/50 p-6 rounded-[2rem] border border-emerald-100/50 space-y-6">
                <div className="flex items-center gap-2 text-emerald-600 mb-2">
                  <Wallet size={18} />
                  <span className="text-sm font-black">수납 정보</span>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-widest">결제일</label>
                    <input type="date" required className="w-full p-4 bg-white border border-slate-100 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500" value={paymentForm.date} onChange={e => setPaymentForm({...paymentForm, date: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-widest">금액 (원)</label>
                    <div className="relative">
                      <Banknote className="absolute left-4 top-1/2 -translate-y-1/2 text-emerald-400" size={18} />
                      <input type="number" required className="w-full pl-12 pr-4 py-4 bg-white border border-slate-100 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500" value={paymentForm.amount === undefined ? '' : paymentForm.amount} onChange={e => setPaymentForm({...paymentForm, amount: e.target.value ? Number(e.target.value) : '' as any})} />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-widest">결제수단</label>
                    <select className="w-full p-4 bg-white border border-slate-100 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500" value={paymentForm.method} onChange={e => setPaymentForm({...paymentForm, method: e.target.value as any})}>
                      <option value="카드">💳 카드</option>
                      <option value="현금">💵 현금</option>
                      <option value="이체">🏦 이체</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-widest">결제상태</label>
                    <select className="w-full p-4 bg-white border border-slate-100 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500" value={paymentForm.status} onChange={e => setPaymentForm({...paymentForm, status: e.target.value as any})}>
                      <option value="완료">✅ 결제완료</option>
                      <option value="일부결제">⚠️ 일부결제</option>
                      <option value="미납">❌ 미납</option>
                      <option value="예정">⏳ 예정</option>
                      <option value="취소">🚫 취소</option>
                    </select>
                  </div>
                </div>

                {paymentForm.method === '카드' && (
                  <div className="space-y-2 animate-in fade-in">
                    <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-widest">카드사 선택</label>
                    <select 
                      className="w-full p-4 bg-white border border-slate-100 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                      value={paymentForm.cardCompany || ""}
                      onChange={e => setPaymentForm({...paymentForm, cardCompany: e.target.value})}
                    >
                      <option value="">카드사를 선택하세요</option>
                      <option value="KB국민카드">KB국민카드</option>
                      <option value="신한카드">신한카드</option>
                      <option value="삼성카드">삼성카드</option>
                      <option value="현대카드">현대카드</option>
                      <option value="롯데카드">롯데카드</option>
                      <option value="우리카드">우리카드</option>
                      <option value="하나카드">하나카드</option>
                      <option value="비씨카드">비씨카드</option>
                      <option value="NH농협카드">NH농협카드</option>
                      <option value="기타">기타</option>
                    </select>
                  </div>
                )}

                {(paymentForm.method === '이체' || paymentForm.method === '계좌이체') && (
                  <div className="space-y-2 animate-in fade-in">
                    <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-widest">입금 통장 선택</label>
                    <select 
                      className="w-full p-4 bg-white border border-slate-100 rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-emerald-500"
                      value={paymentForm.bankAccountId || ""}
                      onChange={e => setPaymentForm({...paymentForm, bankAccountId: e.target.value})}
                    >
                      <option value="">입금된 통장을 선택하세요</option>
                      {bankAccounts.map(b => (
                        <option key={b.id} value={b.id}>{b.bank} - {b.owner} ({b.accountNumber})</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black text-slate-500 ml-1">증빙 자료 (영수증/이체확인증)</label>
                <div className="border-2 border-dashed border-slate-200 rounded-[2rem] p-8 flex flex-col items-center justify-center gap-3 hover:bg-slate-50 transition-all cursor-pointer group relative overflow-hidden">
                  <input 
                    type="file" 
                    accept="image/*,application/pdf"
                    onChange={handleFileChange}
                    className="absolute inset-0 opacity-0 cursor-pointer z-10"
                  />
                  {proofPreview ? (
                    <div className="relative w-full h-32 flex items-center justify-center">
                      <img src={proofPreview} alt="Preview" className="max-h-full max-w-full object-contain rounded-lg" />
                      <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                        <p className="text-white font-bold text-xs">변경하려면 클릭</p>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="bg-blue-50 p-3 rounded-2xl text-blue-500 group-hover:scale-110 transition-transform"><Upload size={24}/></div>
                      <p className="text-xs font-bold text-slate-400">파일 선택 (이미지)</p>
                    </>
                  )}
                </div>
              </div>

              <div className="flex gap-4 pt-4">
                <button type="button" onClick={() => setIsPaymentModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black text-sm hover:bg-slate-200 transition-all">취소</button>
                <button type="submit" disabled={loading} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-black text-sm shadow-xl shadow-blue-100 hover:bg-blue-700 transition-all flex items-center justify-center gap-2">
                  {loading ? <Loader2 className="animate-spin" size={18}/> : <><Check size={18}/> {editingPaymentId ? '수납 수정' : '수납 등록'}</>}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bank Management Modal */}
      {isBankModalOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-white w-full max-w-md rounded-[3rem] shadow-2xl overflow-hidden animate-in zoom-in-95">
            <div className="p-8 border-b border-slate-50 flex justify-between items-center">
              <h2 className="text-2xl font-black text-slate-800 flex items-center gap-3"><Building2 className="text-blue-600" size={28}/> 통장 및 계좌 관리</h2>
              <button onClick={() => { setIsBankModalOpen(false); setEditingBankId(null); setBankForm({ bank: 'KB국민은행', owner: '', accountNumber: '', balance: 0 }); }} className="p-2 text-slate-400 hover:text-slate-600"><X size={24}/></button>
            </div>
            
            <div className="p-8 space-y-8">
              <form onSubmit={handleBankSave} className="space-y-6">
                <div className="flex items-center gap-2 text-slate-400 mb-2">
                  <Plus size={16} />
                  <span className="text-xs font-black uppercase tracking-widest">{editingBankId ? '통장 정보 수정' : '신규 통장 등록'}</span>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 ml-1">은행명</label>
                    <select className="w-full p-4 bg-slate-50 border-none rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500" value={bankForm.bank} onChange={e => setBankForm({...bankForm, bank: e.target.value})}>
                      <option value="KB국민은행">KB국민은행</option>
                      <option value="카카오뱅크">카카오뱅크</option>
                      <option value="신한은행">신한은행</option>
                      <option value="우리은행">우리은행</option>
                      <option value="NH농협">NH농협</option>
                      <option value="하나은행">하나은행</option>
                      <option value="IBK기업은행">IBK기업은행</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 ml-1">계좌 별칭</label>
                    <input type="text" placeholder="예: 메인 운영 통장" className="w-full p-4 bg-slate-50 border-none rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500" value={bankForm.owner} onChange={e => setBankForm({...bankForm, owner: e.target.value})} />
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 ml-1">계좌번호</label>
                    <input type="text" placeholder="123-456-7890" className="w-full p-4 bg-slate-50 border-none rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500" value={bankForm.accountNumber} onChange={e => setBankForm({...bankForm, accountNumber: e.target.value})} />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-slate-400 ml-1">현재 잔액 (기초금액)</label>
                    <input type="number" className="w-full p-4 bg-slate-50 border-none rounded-2xl text-sm font-bold outline-none focus:ring-2 focus:ring-blue-500" value={bankForm.balance} onChange={e => setBankForm({...bankForm, balance: Number(e.target.value)})} />
                  </div>
                </div>
                
                <button type="submit" className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-sm shadow-xl hover:bg-slate-800 transition-all flex items-center justify-center gap-2">
                  <Check size={18}/> {editingBankId ? '수정 완료' : '통장 추가하기'}
                </button>
              </form>
              
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-400 uppercase tracking-widest">등록된 통장 목록 ({bankAccounts.length})</span>
                </div>
                <div className="space-y-3">
                  {bankAccounts.map(acc => (
                    <div key={acc.id} className="p-4 bg-white border border-slate-100 rounded-2xl flex items-center justify-between shadow-sm hover:shadow-md transition-shadow group">
                      <div className="flex items-center gap-3">
                        <div className="bg-yellow-400 p-2 rounded-xl text-slate-800"><Building2 size={18}/></div>
                        <div>
                          <h4 className="text-sm font-black text-slate-800">{acc.bank} <span className="text-slate-400 font-bold text-[10px]">({acc.owner})</span></h4>
                          <p className="text-[10px] font-mono text-slate-400">{acc.accountNumber}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="font-black text-slate-800">{acc.balance.toLocaleString()}원</span>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => handleEditBank(acc)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"><Edit3 size={14}/></button>
                          <button onClick={() => handleDeleteBank(acc.id)} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"><Trash2 size={14}/></button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Report Settings Modal */}
      {isReportModalOpen && (
        <div className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-300 p-4">
          <div className="bg-white w-full max-w-7xl h-[90vh] rounded-[2rem] shadow-2xl flex overflow-hidden animate-in zoom-in-95">
            {/* Preview Area */}
            <div className="flex-1 bg-slate-100 p-8 overflow-auto flex justify-center relative">
              <div id="report-preview" className={`bg-white shadow-2xl p-16 space-y-8 transition-all duration-300 origin-top ${reportConfig.paperSize === 'A4' ? 'w-[210mm] min-h-[297mm]' : 'w-[297mm] min-h-[420mm]'}`}>
                <div className="text-center space-y-4">
                  {reportConfig.showTitle && <h1 className="text-4xl font-black text-slate-900 tracking-tight">{reportConfig.title}</h1>}
                  {reportConfig.showSubtitle && <p className="text-slate-500 font-bold">{reportConfig.subtitle}</p>}
                  <div className="flex justify-between items-end pt-8 border-b-2 border-slate-900 pb-4">
                    <span className="text-xs font-bold text-slate-400">인쇄일: {new Date().toLocaleDateString()}</span>
                    <span className="text-[10px] font-black text-blue-600 uppercase tracking-[0.2em]">공식 재무 보고서</span>
                  </div>
                </div>
                
                {reportConfig.showStats && (
                  <div className="grid grid-cols-3 gap-6">
                    <div className="bg-slate-900 p-6 rounded-2xl text-white text-center">
                      <p className="text-[10px] font-black uppercase tracking-widest opacity-50 mb-2">총 수납액</p>
                      <p className="text-2xl font-black">{monthlyStats.totalAmount.toLocaleString()}원</p>
                    </div>
                    <div className="bg-rose-50 p-6 rounded-2xl text-rose-600 text-center border border-rose-100">
                      <p className="text-[10px] font-black uppercase tracking-widest opacity-50 mb-2">총 미납액</p>
                      <p className="text-2xl font-black">{monthlyStats.totalUnpaidAmount.toLocaleString()}원</p>
                    </div>
                    <div className="bg-slate-50 p-6 rounded-2xl text-slate-400 text-center border border-slate-100">
                      <p className="text-[10px] font-black uppercase tracking-widest opacity-50 mb-2">총 환불액</p>
                      <p className="text-2xl font-black">0원</p>
                    </div>
                  </div>
                )}
                
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b-2 border-slate-900 text-slate-900 font-black uppercase tracking-widest">
                      <th className="py-4">결제일</th>
                      <th className="py-4">수강생번호</th>
                      <th className="py-4">성명</th>
                      <th className="py-4">수강강좌</th>
                      <th className="py-4 text-right pr-12">금액</th>
                      <th className="py-4 pl-4">수단</th>
                      <th className="py-4 text-center">상태</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredPayments.map(p => (
                      <tr key={p.id} className="text-slate-900 font-bold">
                        <td className="py-4">{p.date ? p.date.split('T')[0] : ''}</td>
                        <td className="py-4 font-mono text-slate-600">{p.studentId}</td>
                        <td className="py-4 font-black">{p.studentName}</td>
                        <td className="py-4 text-slate-600">{p.courseName || '-'}</td>
                        <td className="py-4 text-right font-black pr-12">{p.amount.toLocaleString()}</td>
                        <td className="py-4 pl-4">{p.method}</td>
                        <td className="py-4 text-center">
                          <span className={p.status === '완료' ? 'text-emerald-700' : 'text-rose-700'}>{p.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            
            {/* Settings Sidebar */}
            <div className="w-96 border-l border-slate-100 p-8 space-y-8 bg-white overflow-y-auto">
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-black text-slate-800 flex items-center gap-2"><Settings size={20}/> 리포트 설정</h3>
                <button onClick={() => setIsReportModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-600"><X size={24}/></button>
              </div>
              
              <div className="space-y-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">문서 제목</label>
                  <input 
                    type="text" 
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-xs font-bold focus:ring-2 focus:ring-blue-500 outline-none" 
                    value={reportConfig.title}
                    onChange={(e) => setReportConfig({...reportConfig, title: e.target.value})}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">부제목</label>
                  <input 
                    type="text" 
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-xs font-bold focus:ring-2 focus:ring-blue-500 outline-none" 
                    value={reportConfig.subtitle}
                    onChange={(e) => setReportConfig({...reportConfig, subtitle: e.target.value})}
                  />
                </div>
                
                <div className="space-y-3">
                  <label className="flex items-center gap-3 cursor-pointer group select-none" onClick={() => setReportConfig({...reportConfig, showTitle: !reportConfig.showTitle})}>
                    <div className={`w-5 h-5 rounded flex items-center justify-center text-white transition-colors ${reportConfig.showTitle ? 'bg-blue-600' : 'bg-slate-200'}`}><Check size={14}/></div>
                    <span className="text-xs font-bold text-slate-600">제목 표시</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer group select-none" onClick={() => setReportConfig({...reportConfig, showSubtitle: !reportConfig.showSubtitle})}>
                    <div className={`w-5 h-5 rounded flex items-center justify-center text-white transition-colors ${reportConfig.showSubtitle ? 'bg-blue-600' : 'bg-slate-200'}`}><Check size={14}/></div>
                    <span className="text-xs font-bold text-slate-600">부제목 표시</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer group select-none" onClick={() => setReportConfig({...reportConfig, showStats: !reportConfig.showStats})}>
                    <div className={`w-5 h-5 rounded flex items-center justify-center text-white transition-colors ${reportConfig.showStats ? 'bg-blue-600' : 'bg-slate-200'}`}><Check size={14}/></div>
                    <span className="text-xs font-bold text-slate-600">요약 통계 표시</span>
                  </label>
                </div>
                
                <div className="space-y-2">
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">용지 크기</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button 
                      onClick={() => setReportConfig({...reportConfig, paperSize: 'A4'})}
                      className={`py-2 border-2 rounded-xl text-[10px] font-black transition-colors ${reportConfig.paperSize === 'A4' ? 'bg-white border-blue-600 text-blue-600' : 'bg-slate-50 border-transparent text-slate-400'}`}
                    >
                      A4
                    </button>
                    <button 
                      onClick={() => setReportConfig({...reportConfig, paperSize: 'A3'})}
                      className={`py-2 border-2 rounded-xl text-[10px] font-black transition-colors ${reportConfig.paperSize === 'A3' ? 'bg-white border-blue-600 text-blue-600' : 'bg-slate-50 border-transparent text-slate-400'}`}
                    >
                      A3
                    </button>
                  </div>
                </div>
              </div>
              
              <div className="pt-8 mt-auto">
                <button onClick={handlePrint} className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-sm shadow-xl hover:bg-slate-800 transition-all flex items-center justify-center gap-2">
                  <Printer size={18}/> 윈도우 인쇄
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-[3rem] p-10 text-center space-y-6 animate-in zoom-in-95 shadow-2xl">
            <div className="w-24 h-24 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border-4 border-rose-100 shadow-inner">
              <Trash2 size={48} />
            </div>
            <div>
              <h3 className="text-2xl font-black text-slate-800 tracking-tight">삭제하시겠습니까?</h3>
              <p className="text-slate-500 mt-2 text-sm leading-relaxed font-medium">선택한 {selectedIds.length}건의 수납 내역이 영구적으로 삭제됩니다.</p>
            </div>
            <div className="flex gap-3 pt-4">
              <button onClick={() => setDeleteConfirmOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black text-sm active:scale-95">취소</button>
              <button onClick={async () => {
                setLoading(true);
                if (sheetService.isConnected()) {
                  const paymentsToDelete = allPayments.filter(p => selectedIds.includes(p.id));
                  const realPaymentIds = selectedIds.filter(id => !id.startsWith('VIRTUAL-'));
                  
                  if (realPaymentIds.length > 0) {
                    await Promise.all(realPaymentIds.map(id => sheetService.sendAction('Payments', 'delete', { "결제ID": id })));
                  }
                  
                  // Delete corresponding students and registrations
                  for (const p of paymentsToDelete) {
                    if (p.studentId) {
                      const student = students.find(s => s.id === p.studentId);
                      if (student) {
                         await sheetService.sendAction('Students', 'delete', { "수강생번호": student.id });
                         const regs = registrations.filter(r => r.studentId === student.id);
                         for (const r of regs) {
                            await sheetService.sendAction('Registrations', 'delete', { "등록ID": r.id });
                         }
                      }
                    }
                  }
                  
                  await fetchAllData(true);
                } else {
                  setPayments(prev => prev.filter(p => !selectedIds.includes(p.id)));
                }
                setSelectedIds([]);
                setIsDeleteMode(false);
                setDeleteConfirmOpen(false);
                setLoading(false);
              }} className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-black text-sm hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-100">삭제하기</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Payments;
