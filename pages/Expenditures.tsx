
import React, { useState, useEffect, useMemo } from 'react';
import { io } from '../socketClient';
import { 
  Landmark, 
  CreditCard, 
  Plus, 
  RefreshCw, 
  CheckCircle2, 
  AlertTriangle, 
  ArrowRightLeft, 
  FileText, 
  TrendingUp, 
  Calendar, 
  Link as LinkIcon, 
  PieChart as PieIcon, 
  Activity,
  Edit3,
  X,
  ShieldCheck,
  User,
  RotateCcw,
  ThumbsUp,
  ThumbsDown,
  ArrowUpCircle,
  ArrowDownCircle,
  Wallet,
  PiggyBank,
  Key, 
  Dices, 
  UserCheck,
  Lock,
  Printer, 
  Trash2,  
  CheckSquare,
  Square,
  Upload,
  Eye,
  FileIcon,
  Paperclip,
  ArrowRight,
  Loader2,
  ExternalLink,
  CloudUpload
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, PieChart, Pie, Legend } from 'recharts';
import { sheetService } from '../sheetService';
import { Expenditure, BankTransaction, BankAccount, Invoice } from '../types';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

// 14개 분류 카테고리 정의
const EXPENSE_CATEGORIES = [
  "전달 이월금", "수입", "식비", "교통·차량", "주거·생활", "통신·구독", 
  "의료·건강", "교육·학습", "의류·미용", "가족·아이", "여가·취미", 
  "경조·선물", "금융·보험", "운영비", "기타"
];

// 기본 관리자 코드 및 8자리 PIN 설정 (시트 미연동 시 Fallback)
const DEFAULT_ADMIN_CODES = [
  { code: 'ADM-MASTER', label: '총괄 원장', color: 'bg-indigo-600', sub: '최종 승인권자', pin: '92817364' },
  { code: 'ADM-VP', label: '부원장', color: 'bg-violet-600', sub: '운영 총괄', pin: '10293847' },
  { code: 'ADM-ADMIN', label: '행정 실장', color: 'bg-blue-600', sub: '행정/인사', pin: '56473829' },
  { code: 'ADM-FINANCE', label: '회계 담당', color: 'bg-emerald-600', sub: '자금 집행', pin: '83746512' },
];

const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#14b8a6', '#f97316'];

// Admin Code 타입 정의
interface AdminCode {
  code: string;
  label: string;
  color: string;
  sub: string;
  pin: string;
}

// 확장된 Expenditure 타입 (로컬 상태용)
interface ExtendedExpenditure extends Expenditure {
  reRequestReason?: string;
  attachment?: string; // Base64 string or URL
}

const Expenditures: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false); // [신규] 업로드 상태
  const [uploadProgress, setUploadProgress] = useState(0); // [신규] 진행률 상태
  
  // Role State for UI Simulation
  const storedUser = localStorage.getItem('EDUPRO_USER');
  const currentUser = storedUser ? JSON.parse(storedUser) : null;
  const isSuperAdminOrAdmin = currentUser && (currentUser.role === 'SuperAdmin' || currentUser.role === 'Admin');
  const [userRole, setUserRole] = useState<'STAFF' | 'MANAGER'>(isSuperAdminOrAdmin ? 'MANAGER' : 'STAFF');

  const [activeTab, setActiveTab] = useState<'dashboard' | 'requests' | 'reconciliation'>(isSuperAdminOrAdmin ? 'dashboard' : 'requests');

  // Data States
  const [expenditures, setExpenditures] = useState<ExtendedExpenditure[]>([]);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [adminCodes, setAdminCodes] = useState<AdminCode[]>(DEFAULT_ADMIN_CODES);

  // UI States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null); 
  const [isPreviewOpen, setIsPreviewOpen] = useState(false); // 파일 미리보기 모달
  
  // [일괄 삭제 관련 상태]
  const [selectedExpIds, setSelectedExpIds] = useState<string[]>([]); 
  const [selectedMatchExpIds, setSelectedMatchExpIds] = useState<string[]>([]);
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  
  // Admin Code Approval Modal State
  const [isAdminApprovalModalOpen, setIsAdminApprovalModalOpen] = useState(false);
  const [approvalData, setApprovalData] = useState({ id: '', adminCode: '', targetStatus: '' }); // targetStatus 추가
  const [inputPin, setInputPin] = useState('');
  const [pinError, setPinError] = useState('');
  
  // [신규] 수정 폼에서 승인 시 임시 저장 데이터 (PIN 인증 대기용)
  const [pendingEditSave, setPendingEditSave] = useState<any>(null);
  // [신규] 매칭/상계 작업 대기 상태
  const [pendingAction, setPendingAction] = useState<'match' | 'offset' | null>(null);

  // Month Filter State
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Form State
  const [formData, setFormData] = useState({
    category: '식비',
    vendor: '',
    amount: '',
    dueDate: new Date().toISOString().split('T')[0],
    description: '',
    status: '대기',
    reRequestReason: '', // [신규] 재요청 사유
    attachment: '' as string | null // [신규] 첨부파일 (Base64)
  });

  const safeFormatDate = (val: any) => {
    if (!val) return "";
    const str = String(val);
    if (str.includes('T')) {
      return str.split('T')[0];
    }
    return str;
  };

  const fetchData = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();
    if (isConnected) {
      try {
        const result = await sheetService.fetchMultiple(['Expenditures', 'BankTransactions', 'BankAccounts', 'AdminCodes'], force);
        if (result) {
          if (result.Expenditures) {
            setExpenditures(result.Expenditures.map((e: any) => ({
              id: String(e["지출ID"] || e.id || ""),
              category: String(e["계정과목"] || e.category || ""),
              vendor: String(e["지급처"] || e.vendor || ""),
              amount: Number(String(e["요청금액"] || e.amount || "0").replace(/[^0-9.-]+/g, "")),
              dueDate: safeFormatDate(e["지급예정일"] || e.dueDate),
              status: (e["승인상태"] || e.status || "대기") as any,
              paymentId: String(e["결제ID"] || e.paymentId || ""),
              description: String(e["설명"] || e.description || ""),
              adminCode: String(e["관리자코드"] || e.adminCode || ""),
              reRequestReason: String(e["재요청사유"] || e.reRequestReason || ""),
              attachment: String(e["첨부파일"] || e.attachment || "")
            })));
          }
          if (result.BankTransactions) {
            setTransactions(result.BankTransactions.map((t: any) => ({
              id: String(t["거래ID"] || t.id || ""),
              bankName: String(t["은행명"] || t.bankName || ""),
              date: safeFormatDate(t["거래일"] || t.date),
              type: (t["구분"] || t.type || "출금") as any,
              amount: Number(String(t["거래금액"] || t.amount || "0").replace(/[^0-9.-]+/g, "")),
              balanceAfter: Number(String(t["잔액"] || t.balanceAfter || "0").replace(/[^0-9.-]+/g, "")),
              description: String(t["적요"] || t.description || ""),
              matchStatus: (t["매칭여부"] || t.matchStatus || "미연결") as any
            })));
          }
          if (result.BankAccounts) {
             setBankAccounts(result.BankAccounts.map((a: any) => ({
                id: String(a["계좌ID"] || a.id || ""),
                bank: String(a["은행명"] || a.bank || ""),
                accountNumber: String(a["계좌번호"] || a.accountNumber || ""),
                owner: String(a["예금주"] || a.owner || ""),
                balance: Number(String(a["현재잔액"] || a.balance || "0").replace(/[^0-9.-]+/g, ""))
             })));
          }
          if (result.AdminCodes && Array.isArray(result.AdminCodes) && result.AdminCodes.length > 0) {
             const mappedCodes = result.AdminCodes.map((c: any) => ({
                code: String(c["코드"] || c.code || ""),
                label: String(c["직책명"] || c.label || ""),
                color: String(c["색상"] || c.color || "bg-slate-500"),
                sub: String(c["설명"] || c.sub || ""),
                pin: String(c["PIN"] || c.pin || "0000") 
             })).filter(c => c.code);
             if (mappedCodes.length > 0) setAdminCodes(mappedCodes);
          }
        }
      } catch (err) {
        console.error("Fetch Error:", err);
      }
    } else {
      // Mock Data
      setExpenditures([
        { id: 'EXP-001', category: '주거·생활', vendor: '건물주', amount: 2500000, dueDate: '2024-05-25', status: '승인', adminCode: 'ADM-MASTER' },
        { id: 'EXP-002', category: '식비', vendor: '김밥천국', amount: 45000, dueDate: '2024-05-20', status: '대기' },
        { id: 'EXP-003', category: '수입', vendor: '수강료입금', amount: 5000000, dueDate: '2024-05-01', status: '지급완료' },
        { id: 'EXP-004', category: '전달 이월금', vendor: '-', amount: 1200000, dueDate: '2024-05-01', status: '지급완료' },
        { id: 'EXP-005', category: '통신·구독', vendor: 'KT', amount: 89000, dueDate: '2024-05-22', status: '지급대기' },
        { id: 'EXP-006', category: '기타', vendor: '알파문구', amount: 15000, dueDate: '2024-05-23', status: '반려', description: '영수증 누락', reRequestReason: '' },
      ]);
      setTransactions([
        { id: 'TX-001', bankName: 'KB국민', date: '2024-05-22', type: '출금', amount: 89000, balanceAfter: 1350000, description: 'KT통신비', matchStatus: '미연결' }
      ]);
      setBankAccounts([
        { id: 'ACC-1', bank: 'KB국민', accountNumber: '123-45', owner: '운영', balance: 5000000 }
      ]);
    }
    if (!silent) setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  useAutoRefresh(fetchData, ['Expenditures', 'BankTransactions', 'BankAccounts', 'AdminCodes']);

  // ... (Calculation Logic unchanged) ...
  const currentMonthStr = currentMonth.toISOString().slice(0, 7); 
  const monthlyItems = expenditures.filter(e => e.dueDate.startsWith(currentMonthStr));
  
  const monthlyIncome = monthlyItems
    .filter(e => e.category === '수입' && e.status !== '반려')
    .reduce((sum, e) => sum + e.amount, 0);

  const monthlyCarryover = monthlyItems
    .filter(e => e.category === '전달 이월금')
    .reduce((sum, e) => sum + e.amount, 0);

  const monthlyExpense = monthlyItems
    .filter(e => e.category !== '수입' && e.category !== '전달 이월금' && e.status !== '반려')
    .reduce((sum, e) => sum + e.amount, 0);

  const monthlyBalance = (monthlyIncome + monthlyCarryover) - monthlyExpense;
  const savingsRate = monthlyIncome > 0 ? ((monthlyIncome - monthlyExpense) / monthlyIncome) * 100 : 0;

  const statusCounts = {
    승인: expenditures.filter(e => e.status === '승인').length,
    대기: expenditures.filter(e => e.status === '대기').length,
    보류: expenditures.filter(e => e.status === '보류').length,
    반려: expenditures.filter(e => e.status === '반려').length,
    지급완료: expenditures.filter(e => e.status === '지급완료').length,
  };

  const expensesByCategory = monthlyItems
    .filter(e => e.category !== '수입' && e.category !== '전달 이월금' && e.status !== '반려')
    .reduce((acc, curr) => {
      acc[curr.category] = (acc[curr.category] || 0) + curr.amount;
      return acc;
    }, {} as Record<string, number>);
  
  const chartData = Object.entries(expensesByCategory)
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => Number(b.value) - Number(a.value));

  const totalBalance = bankAccounts.reduce((sum, acc) => sum + acc.balance, 0);
  const pendingPayments = expenditures
    .filter(e => e.status === '지급대기' || e.status === '승인') 
    .reduce((sum, e) => sum + e.amount, 0);
  const isFundsLow = totalBalance < pendingPayments;

  const today = new Date();
  const threeDaysLater = new Date();
  threeDaysLater.setDate(today.getDate() + 3);
  
  const dueSoonItems = expenditures.filter(e => {
    if (e.status === '지급완료' || e.status === '반려') return false;
    const due = new Date(e.dueDate);
    return due >= today && due <= threeDaysLater;
  });

  // --- Actions ---

  // [New] Image Compression Utility
  const compressImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 1024; // Limit width
          const MAX_HEIGHT = 1024; // Limit height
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
          // Compress to JPEG with 0.7 quality
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          resolve(dataUrl);
        };
        img.onerror = (err) => reject(err);
      };
      reader.onerror = (err) => reject(err);
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        setUploading(true);
        const compressedDataUrl = await compressImage(file);
        setFormData(prev => ({ ...prev, attachment: compressedDataUrl }));
        setUploading(false);
      } catch (error) {
        console.error("Image compression failed:", error);
        alert("이미지 처리 중 오류가 발생했습니다.");
        setUploading(false);
      }
    }
  };

  const executeSave = async (data: any, adminCode: string | null = null) => {
    setLoading(true);
    setUploadProgress(0); // Progress init
    
    // Simulate Progress Timer
    const progressTimer = setInterval(() => {
        setUploadProgress(prev => {
            if (prev >= 85) return prev;
            return prev + 5;
        });
    }, 200);

    const isConnected = sheetService.isConnected();
    const isEdit = !!editingId;

    let finalAttachmentUrl = "";
    
    // 1. 이미 URL인 경우 (수정 시 기존 이미지 유지)
    if (data.attachment && data.attachment.startsWith('http')) {
        finalAttachmentUrl = data.attachment;
    } 
    // 2. 새 파일(Base64)인 경우 업로드
    else if (isConnected && data.attachment && data.attachment.startsWith('data:image')) {
        setUploadProgress(30);
        try {
            const safeVendor = data.vendor.replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, "_");
            const fileName = `EXP_${safeVendor}_${data.dueDate}.jpg`;
            
            // [Timeout Safety] 10초 이상 걸리면 실패 처리
            const uploadPromise = sheetService.uploadImage(data.id, fileName, data.attachment, 'expenditure');
            const timeoutPromise = new Promise<{success:boolean, url?:string, message?:string}>((resolve) => {
                setTimeout(() => resolve({ success: false, message: "Timeout" }), 10000);
            });

            const uploadRes = await Promise.race([uploadPromise, timeoutPromise]);
            
            if (uploadRes.success && uploadRes.url) {
                finalAttachmentUrl = uploadRes.url; 
                setUploadProgress(70); 
            } else {
                console.warn("Upload failed response:", uploadRes);
                // [에러 메시지 상세 표시]
                alert(`이미지 업로드 실패: ${(uploadRes as any).message || '시간 초과 또는 권한 없음'}\n\n*해결법: 배포 설정에서 'Execute as: Me'로 설정되었는지 확인하세요.`);
                finalAttachmentUrl = "업로드 실패"; 
            }
        } catch (e) {
            console.error("Proof upload error:", e);
            alert("이미지 업로드 중 오류가 발생했습니다.");
            finalAttachmentUrl = "업로드 오류";
        }
    }

    if (isConnected) {
        const sheetData = {
            "지출ID": data.id,
            "계정과목": data.category,
            "지급처": data.vendor,
            "요청금액": data.amount,
            "지급예정일": data.dueDate,
            "승인상태": data.status,
            "설명": data.description,
            "재요청사유": data.reRequestReason || "",
            "첨부파일": finalAttachmentUrl, 
            "관리자코드": adminCode || ""
        };
        
        await sheetService.sendAction('Expenditures', isEdit ? 'update' : 'add', sheetData);
        
        // 실시간 알림 전송
        const socket = io();
        socket.emit('expenditure-notification', {
            type: isEdit ? 'update' : 'new',
            vendor: data.vendor,
            amount: data.amount,
            status: data.status,
            message: isEdit ? `지출 결의가 수정되었습니다: ${data.vendor} (${data.amount.toLocaleString()}원)` : `새로운 지출 결의가 등록되었습니다: ${data.vendor} (${data.amount.toLocaleString()}원)`
        });

        setUploadProgress(95);
        await fetchData(true);
    } else {
        const localAttachment = finalAttachmentUrl || data.attachment;
        if (isEdit) {
            setExpenditures(prev => prev.map(e => e.id === data.id ? { ...e, ...data, attachment: localAttachment, adminCode: adminCode || e.adminCode } : e));
        } else {
            setExpenditures(prev => [{ ...data, attachment: localAttachment, adminCode: adminCode || undefined } as ExtendedExpenditure, ...prev]);
        }
    }
    
    // Complete Progress
    clearInterval(progressTimer);
    setUploadProgress(100);
    setTimeout(() => {
        setUploadProgress(0);
        setLoading(false);
        setIsModalOpen(false);
        setEditingId(null);
        setPendingEditSave(null);
        setFormData({ category: '식비', vendor: '', amount: '', dueDate: new Date().toISOString().split('T')[0], description: '', status: '대기', reRequestReason: '', attachment: '' });
    }, 500);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const isEdit = !!editingId;
    const id = isEdit ? editingId! : `EXP-${Date.now().toString().slice(-6)}`;
    
    let currentStatus = formData.status;
    if (userRole === 'STAFF' && editingId && expenditures.find(e => e.id === editingId)?.status === '반려') {
        currentStatus = '대기';
    }

    const expData = {
      id,
      category: formData.category,
      vendor: formData.vendor,
      amount: Number(formData.amount.replace(/,/g, '')),
      dueDate: formData.dueDate,
      status: currentStatus as any, 
      description: formData.description,
      reRequestReason: formData.reRequestReason,
      attachment: formData.attachment
    };

    if (userRole === 'MANAGER' && currentStatus === '승인' && isEdit) {
        const original = expenditures.find(e => e.id === id);
        if (original?.status !== '승인') {
            setPendingEditSave(expData); 
            setApprovalData({ id, adminCode: '', targetStatus: '승인' }); 
            setInputPin('');
            setPinError('');
            setIsAdminApprovalModalOpen(true); 
            return; 
        }
    }

    await executeSave(expData);
  };

  // ... (Rest of handlers: handleEdit, handleBulkDelete, handlePrint, updateStatus, modals) ...
  const handleEdit = (exp: ExtendedExpenditure) => {
    setEditingId(exp.id);
    setFormData({
        category: exp.category,
        vendor: exp.vendor,
        amount: String(exp.amount),
        dueDate: exp.dueDate,
        description: exp.description || '',
        status: exp.status,
        reRequestReason: exp.reRequestReason || '',
        attachment: exp.attachment || ''
    });
    setIsModalOpen(true);
  };

  const handleBulkDelete = async () => {
    setDeleteConfirmOpen(false);
    if (selectedExpIds.length === 0) return;
    setLoading(true);

    if (sheetService.isConnected()) {
        const promises = selectedExpIds.map(id => 
            sheetService.sendAction('Expenditures', 'delete', { "지출ID": id })
        );
        await Promise.all(promises);
        await fetchData(true);
    } else {
        setExpenditures(prev => prev.filter(e => !selectedExpIds.includes(e.id)));
    }
    
    setSelectedExpIds([]);
    setIsDeleteMode(false);
    setLoading(false);
  };

  const handlePrint = () => {
    const printContent = document.getElementById('expenditure-table');
    if (!printContent) return;

    const printWindow = window.open('', '_blank', 'width=1000,height=800');
    if (!printWindow) return;

    printWindow.document.write(`
        <html>
        <head>
            <title>지출 내역 리스트</title>
            <script src="https://cdn.tailwindcss.com"></script>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: sans-serif; padding: 20px; }
                table { width: 100%; border-collapse: collapse; font-size: 11px; }
                th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
                th { background-color: #f3f4f6; }
                .text-right { text-align: right; }
                .text-center { text-align: center; }
            </style>
        </head>
        <body>
            <h1 class="text-2xl font-bold mb-4">지출 내역 리스트</h1>
            <p class="text-sm text-gray-500 mb-4">출력일: ${new Date().toLocaleDateString()}</p>
            ${printContent.outerHTML}
        </body>
        </html>
    `);
    printWindow.document.close();
    printWindow.onload = () => {
        printWindow.focus();
        printWindow.print();
    };
  };

  const updateStatus = async (id: string, newStatus: string, additionalData: Record<string, any> = {}) => {
    setLoading(true);
    if (sheetService.isConnected()) {
      const payload = { "지출ID": id, "승인상태": newStatus, ...additionalData };
      await sheetService.sendAction('Expenditures', 'update', payload);
      
      // 실시간 알림 전송
      const socket = io();
      const exp = expenditures.find(e => e.id === id);
      socket.emit('expenditure-notification', {
          type: 'status_change',
          vendor: exp?.vendor || '알 수 없음',
          amount: exp?.amount || 0,
          status: newStatus,
          message: `지출 결의 상태가 변경되었습니다: ${exp?.vendor || '알 수 없음'} -> ${newStatus}`
      });

      await fetchData(true);
    } else {
      const updates: any = { status: newStatus as any };
      if (additionalData["관리자코드"]) updates.adminCode = additionalData["관리자코드"];
      setExpenditures(prev => prev.map(e => e.id === id ? { ...e, ...updates } : e));
    }
    setLoading(false);
  };

  const openSecureActionModal = (id: string, targetStatus: string) => {
    setApprovalData({ id, adminCode: '', targetStatus });
    setPendingEditSave(null); 
    setPendingAction(null); 
    setInputPin('');
    setPinError('');
    setIsAdminApprovalModalOpen(true);
  };

  const confirmSecureAction = () => {
    if (!approvalData.adminCode) {
        alert("권한(직책)을 선택해주세요.");
        return;
    }

    const selectedRole = adminCodes.find(c => c.code === approvalData.adminCode);
    
    if (selectedRole) {
        if (!inputPin) {
            setPinError('보안 PIN 번호를 입력해주세요.');
            return;
        }
        if (inputPin !== selectedRole.pin) {
            setPinError('PIN 번호가 올바르지 않습니다.');
            return;
        }
    }

    if (pendingEditSave) {
        executeSave(pendingEditSave, approvalData.adminCode);
    } else if (pendingAction === 'match') {
        executeMatch(approvalData.adminCode);
    } else if (pendingAction === 'offset') {
        executeOffset(approvalData.adminCode);
    } else {
        const newStatus = approvalData.targetStatus || '승인';
        updateStatus(approvalData.id, newStatus, { "관리자코드": approvalData.adminCode });
    }
    
    setPendingAction(null);
    setIsAdminApprovalModalOpen(false);
  };

  const handleMatchClick = () => {
    if (selectedMatchExpIds.length !== 1 || selectedTxIds.length !== 1) {
      alert("지출 건 1개와 통장 내역 1개를 선택해주세요.");
      return;
    }
    const exp = expenditures.find(e => e.id === selectedMatchExpIds[0]);
    const tx = transactions.find(t => t.id === selectedTxIds[0]);
    
    if (!exp || !tx) return;
    
    if (Math.abs(exp.amount - tx.amount) > 0) {
       if(!confirm(`금액이 다릅니다. (요청: ${exp.amount}, 실지급: ${tx.amount}) 계속하시겠습니까?`)) return;
    }

    setPendingAction('match');
    setApprovalData({ id: '', adminCode: '', targetStatus: '지급완료' }); 
    setInputPin('');
    setPinError('');
    setIsAdminApprovalModalOpen(true);
  };

  const handleOffsetClick = () => {
    if (selectedMatchExpIds.length === 0) return;
    if (!confirm("선택한 지출 건을 '미수금 상계' 처리하여 지급 완료로 변경하시겠습니까?")) return;

    setPendingAction('offset');
    setApprovalData({ id: '', adminCode: '', targetStatus: '지급완료' }); 
    setInputPin('');
    setPinError('');
    setIsAdminApprovalModalOpen(true);
  };

  const executeMatch = async (adminCode: string) => {
    const exp = expenditures.find(e => e.id === selectedMatchExpIds[0]);
    const tx = transactions.find(t => t.id === selectedTxIds[0]);
    if (!exp || !tx) return;

    setLoading(true);
    if (sheetService.isConnected()) {
      await sheetService.sendAction('Expenditures', 'update', { "지출ID": exp.id, "승인상태": "지급완료", "결제ID": tx.id, "관리자코드": adminCode });
      await sheetService.sendAction('BankTransactions', 'update', { "거래ID": tx.id, "매칭여부": "연결완료" });
      await fetchData(true);
    } else {
      setExpenditures(prev => prev.map(e => e.id === exp.id ? { ...e, status: '지급완료', paymentId: tx.id, adminCode } : e));
      setTransactions(prev => prev.map(t => t.id === tx.id ? { ...t, matchStatus: '연결완료' } : t));
    }
    setLoading(false);
    setSelectedMatchExpIds([]);
    setSelectedTxIds([]);
  };

  const executeOffset = async (adminCode: string) => {
    setLoading(true);
    if (sheetService.isConnected()) {
      const promises = selectedMatchExpIds.map(id => 
        sheetService.sendAction('Expenditures', 'update', { "지출ID": id, "승인상태": "지급완료", "설명": "미수금 상계 처리", "관리자코드": adminCode })
      );
      await Promise.all(promises);
      await fetchData(true);
    } else {
      setExpenditures(prev => prev.map(e => selectedMatchExpIds.includes(e.id) ? { ...e, status: '지급완료', description: e.description + ' (상계)', adminCode } : e));
    }
    setLoading(false);
    setSelectedMatchExpIds([]);
  };

  const getStatusColor = (status: string) => {
    switch(status) {
      case '대기': return 'bg-slate-100 text-slate-500';
      case '승인': return 'bg-blue-100 text-blue-700';
      case '지급대기': return 'bg-amber-100 text-amber-700';
      case '지급완료': return 'bg-emerald-100 text-emerald-700';
      case '반려': return 'bg-rose-100 text-rose-700';
      case '보류': return 'bg-orange-100 text-orange-700';
      default: return 'bg-gray-100';
    }
  };

  const toggleSelectAll = () => {
    if (selectedExpIds.length === expenditures.length) setSelectedExpIds([]);
    else setSelectedExpIds(expenditures.map(e => e.id));
  };

  const toggleSelectOne = (id: string) => {
    setSelectedExpIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const matchableItems = expenditures
    .filter(e => ['승인', '지급대기', '지급완료'].includes(e.status))
    .sort((a, b) => {
        const score = (s: string) => {
            if (s === '지급대기') return 3;
            if (s === '승인') return 2;
            return 1;
        };
        return score(b.status) - score(a.status);
    });

  // [New Helper] Google Drive URL 변환 (Viewer -> Thumbnail)
  const getThumbnailUrl = (url: string) => {
    if (!url) return '';
    if (url.startsWith('data:')) return url;
    
    // 구글 드라이브 뷰어/프리뷰 URL에서 ID 추출 시도
    let id = '';
    // Pattern 1: .../file/d/{id}/view...
    const match1 = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (match1 && match1[1]) id = match1[1];
    
    // Pattern 2: ...id={id}...
    if (!id) {
        const match2 = url.match(/id=([a-zA-Z0-9_-]+)/);
        if (match2 && match2[1]) id = match2[1];
    }

    if (id) {
        return `https://drive.google.com/thumbnail?sz=w1000&id=${id}`;
    }
    
    return url;
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20 relative">
      
      {/* Progress Bar Modal Overlay */}
      {loading && (
        <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-[2px] flex flex-col items-center justify-center animate-in fade-in duration-200">
          <div className="bg-white p-8 rounded-[2rem] shadow-2xl border border-slate-100 w-full max-w-sm flex flex-col items-center gap-6">
            <div className="relative">
                <div className="w-20 h-20 rounded-full border-4 border-slate-100 flex items-center justify-center">
                    <CloudUpload size={32} className={`text-blue-500 ${uploadProgress < 100 ? 'animate-bounce' : ''}`} />
                </div>
                <svg className="absolute top-0 left-0 w-20 h-20 transform -rotate-90">
                    <circle 
                        cx="40" cy="40" r="36" 
                        fill="transparent" 
                        stroke="#3b82f6" 
                        strokeWidth="4" 
                        strokeDasharray="226.2" 
                        strokeDashoffset={226.2 - (226.2 * uploadProgress) / 100}
                        className="transition-all duration-300 ease-out"
                    />
                </svg>
            </div>
            
            <div className="w-full space-y-2 text-center">
                <h3 className="text-xl font-black text-slate-800 tracking-tight">
                    {uploadProgress < 100 ? '데이터 저장 및 업로드 중...' : '완료되었습니다!'}
                </h3>
                <p className="text-sm font-bold text-slate-400">
                    잠시만 기다려 주세요. ({Math.round(uploadProgress)}%)
                </p>
            </div>

            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div 
                    className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 transition-all duration-300 ease-out"
                    style={{ width: `${uploadProgress}%` }}
                ></div>
            </div>
          </div>
        </div>
      )}

      {/* ... (Top Alerts, Header, Tabs code remains unchanged) ... */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {isFundsLow && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center gap-4 shadow-sm animate-pulse">
            <div className="bg-rose-100 p-2 rounded-full text-rose-600"><AlertTriangle size={24} /></div>
            <div>
              <h3 className="font-bold text-rose-700">자금 부족 경고</h3>
              <p className="text-xs text-rose-600 font-medium">
                현재 잔액({totalBalance.toLocaleString()}원)이 지급 대기 금액({pendingPayments.toLocaleString()}원)보다 부족합니다.
              </p>
            </div>
          </div>
        )}
        {dueSoonItems.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center gap-4 shadow-sm">
            <div className="bg-amber-100 p-2 rounded-full text-amber-600"><Calendar size={24} /></div>
            <div>
              <h3 className="font-bold text-amber-700">지급 기일 임박 ({dueSoonItems.length}건)</h3>
              <p className="text-xs text-amber-600 font-medium">3일 내 지급해야 할 항목이 있습니다.</p>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
              <Landmark className="text-blue-600" /> 지출자금관리
            </h1>
            <p className="text-slate-500 font-medium mt-1">지출 요청부터 승인, 이체 매칭까지 통합 관리합니다.</p>
          </div>
          
          <div className="flex items-center gap-3">
             <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-xl border border-slate-200 shadow-sm">
                <Calendar size={16} className="text-slate-400" />
                <input 
                    type="month" 
                    value={currentMonthStr}
                    onChange={(e) => setCurrentMonth(new Date(e.target.value))}
                    className="text-sm font-bold text-slate-700 outline-none bg-transparent cursor-pointer"
                />
             </div>
             <button onClick={() => fetchData(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-sm transition-all active:scale-95">
                <RefreshCw size={20} className={loading && uploadProgress === 0 ? 'animate-spin text-blue-500' : 'text-slate-500'} />
             </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row p-1 bg-white border border-slate-200 rounded-2xl w-full md:w-fit shadow-sm gap-1">
          {[
            { id: 'dashboard', label: '대시보드', icon: Activity, roles: ['MANAGER'] },
            { id: 'requests', label: '지출 결의/승인', icon: FileText, roles: ['MANAGER', 'STAFF'] },
            { id: 'reconciliation', label: '자금 매칭', icon: ArrowRightLeft, roles: ['MANAGER'] },
          ].filter(tab => tab.roles.includes(userRole)).map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                activeTab === tab.id ? 'bg-slate-900 text-white shadow-md' : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              <tab.icon size={16} /> {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Dashboard Tab */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
            {/* ... Dashboard Content ... */}
            <div className="bg-gradient-to-r from-indigo-600 to-blue-600 rounded-[2rem] p-8 text-white shadow-xl relative overflow-hidden">
                <div className="relative z-10 flex flex-col md:flex-row justify-between items-center gap-6">
                    <div>
                        <div className="flex items-center gap-2 mb-2">
                            <span className="bg-white/20 px-3 py-1 rounded-full text-xs font-bold backdrop-blur-sm">Monthly Overview</span>
                            <span className="text-blue-200 text-sm font-bold">{currentMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}</span>
                        </div>
                        <h2 className="text-3xl font-black mb-1">Expenditure Automation</h2>
                        <p className="text-blue-100 text-sm font-medium opacity-90">월별 수입/지출을 자동으로 집계하고 시각화합니다.</p>
                    </div>
                    <button 
                        onClick={() => {
                            setCurrentMonth(new Date()); 
                            fetchData(true);
                        }}
                        className="bg-white text-blue-600 px-8 py-4 rounded-2xl font-bold shadow-lg hover:bg-blue-50 transition-all active:scale-95 flex items-center gap-2"
                    >
                        <RefreshCw size={20} /> 새로고침 (Refresh)
                    </button>
                </div>
                <div className="absolute right-0 bottom-0 opacity-10">
                    <TrendingUp size={200} />
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl group-hover:scale-110 transition-transform"><ArrowUpCircle size={24} /></div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">수입 (Income)</span>
                    </div>
                    <div>
                        <p className="text-3xl font-black text-slate-800">{monthlyIncome.toLocaleString()}<span className="text-sm font-medium text-slate-400 ml-1">원</span></p>
                        <p className="text-xs font-bold text-emerald-500 mt-1 flex items-center gap-1">+ This Month</p>
                    </div>
                </div>

                <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl group-hover:scale-110 transition-transform"><ArrowDownCircle size={24} /></div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">지출 (Expenditure)</span>
                    </div>
                    <div>
                        <p className="text-3xl font-black text-slate-800">{monthlyExpense.toLocaleString()}<span className="text-sm font-medium text-slate-400 ml-1">원</span></p>
                        <p className="text-xs font-bold text-rose-500 mt-1 flex items-center gap-1">- This Month</p>
                    </div>
                </div>

                <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-blue-50 text-blue-600 rounded-2xl group-hover:scale-110 transition-transform"><Wallet size={24} /></div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">잔액 (Balance)</span>
                    </div>
                    <div>
                        <p className={`text-3xl font-black ${monthlyBalance >= 0 ? 'text-blue-600' : 'text-rose-600'}`}>{monthlyBalance.toLocaleString()}<span className="text-sm font-medium text-slate-400 ml-1">원</span></p>
                        <p className="text-xs font-bold text-slate-400 mt-1">Income - Expense</p>
                    </div>
                </div>

                <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col justify-between group hover:shadow-md transition-all">
                    <div className="flex justify-between items-start mb-4">
                        <div className="p-3 bg-amber-50 text-amber-600 rounded-2xl group-hover:scale-110 transition-transform"><PiggyBank size={24} /></div>
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">저축률 (Savings Rate)</span>
                    </div>
                    <div>
                        <p className="text-3xl font-black text-slate-800">{savingsRate.toFixed(1)}<span className="text-sm font-medium text-slate-400 ml-1">%</span></p>
                        <p className="text-xs font-bold text-amber-500 mt-1">Of Income</p>
                    </div>
                </div>
            </div>

            {/* Charts Section */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm min-h-[400px]">
                    <h3 className="font-bold text-slate-800 mb-6 flex items-center gap-2"><TrendingUp size={18} className="text-blue-500"/> 월별 지출 카테고리 분석</h3>
                    <ResponsiveContainer width="100%" height={300}>
                        <BarChart data={chartData} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize: 11, fontWeight: 'bold', fill: '#64748b'}} interval={0} />
                            <YAxis axisLine={false} tickLine={false} tick={{fontSize: 11, fill: '#94a3b8'}} />
                            <Tooltip 
                                cursor={{fill: '#f8fafc'}}
                                contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', padding: '12px' }}
                            />
                            <Bar dataKey="value" radius={[8, 8, 0, 0]} barSize={40}>
                                {chartData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </div>

                <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm min-h-[400px] flex flex-col">
                    <h3 className="font-bold text-slate-800 mb-6 flex items-center gap-2"><PieIcon size={18} className="text-purple-500"/> 지출 비중</h3>
                    <div className="flex-1">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={chartData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={60}
                                    outerRadius={80}
                                    paddingAngle={5}
                                    dataKey="value"
                                >
                                    {chartData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} strokeWidth={0} />
                                    ))}
                                </Pie>
                                <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }} />
                                <Legend layout="vertical" align="center" verticalAlign="bottom" wrapperStyle={{ fontSize: '11px', fontWeight: 'bold' }} />
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

            <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm">
                <h3 className="font-bold text-slate-800 mb-4">빠른 실행 (Quick Actions)</h3>
                <div className="flex gap-4">
                    <button onClick={() => { setActiveTab('requests'); setEditingId(null); setFormData({ category: '식비', vendor: '', amount: '', dueDate: new Date().toISOString().split('T')[0], description: '', status: '대기', reRequestReason: '', attachment: '' }); setIsModalOpen(true); }} className="flex-1 p-4 bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-600 rounded-2xl font-bold flex items-center justify-between transition-all group border border-transparent hover:border-blue-200">
                        <span>지출 결의 등록</span> <Plus size={18} className="group-hover:scale-110 transition-transform"/>
                    </button>
                    {userRole === 'MANAGER' && (
                        <button onClick={() => setActiveTab('reconciliation')} className="flex-1 p-4 bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 rounded-2xl font-bold flex items-center justify-between transition-all group border border-transparent hover:border-emerald-200">
                            <span>통장 내역 매칭</span> <LinkIcon size={18} className="group-hover:scale-110 transition-transform"/>
                        </button>
                    )}
                </div>
            </div>
        </div>
      )}

      {/* 2. Requests Tab (Manager/Staff View) */}
      {activeTab === 'requests' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row justify-between items-center bg-white p-5 rounded-[2rem] border border-slate-100 shadow-sm gap-4">
            <div>
              <h2 className="font-bold text-xl text-slate-800">지출 요청 및 승인</h2>
              <p className="text-xs text-slate-500 font-medium mt-1">
                {userRole === 'MANAGER' ? '관리자 권한으로 승인 대기 건을 검토하고 지급을 처리합니다.' : '지출 건을 상신하고 진행 상황을 확인합니다.'}
              </p>
            </div>
            
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto mt-4 md:mt-0">
              <button onClick={() => { setEditingId(null); setFormData({ category: '식비', vendor: '', amount: '', dueDate: new Date().toISOString().split('T')[0], description: '', status: '대기', reRequestReason: '', attachment: '' }); setIsModalOpen(true); }} className="bg-blue-600 text-white px-5 py-3 rounded-2xl font-bold text-sm shadow-lg hover:bg-blue-700 transition-all flex items-center justify-center gap-2 active:scale-95 w-full sm:w-auto">
                <Plus size={18} /> 신규 지출 상신
              </button>
            </div>
          </div>

          {/* Status Counts */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 sm:gap-4">
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between group hover:border-slate-300 transition-all">
                  <div className="flex items-center gap-2 sm:gap-3">
                      <div className="p-2 sm:p-2.5 bg-slate-100 text-slate-500 rounded-xl group-hover:scale-110 transition-transform"><Activity size={20} /></div>
                      <span className="text-sm font-bold text-slate-600 whitespace-nowrap">대기</span>
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-slate-800">{statusCounts.대기}</span>
              </div>
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between group hover:border-blue-300 transition-all">
                  <div className="flex items-center gap-2 sm:gap-3">
                      <div className="p-2 sm:p-2.5 bg-blue-50 text-blue-600 rounded-xl group-hover:scale-110 transition-transform"><CheckCircle2 size={20} /></div>
                      <span className="text-sm font-bold text-slate-600 whitespace-nowrap">승인</span>
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-slate-800">{statusCounts.승인}</span>
              </div>
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between group hover:border-orange-300 transition-all">
                  <div className="flex items-center gap-2 sm:gap-3">
                      <div className="p-2 sm:p-2.5 bg-orange-50 text-orange-600 rounded-xl group-hover:scale-110 transition-transform"><AlertTriangle size={20} /></div>
                      <span className="text-sm font-bold text-slate-600 whitespace-nowrap">보류</span>
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-slate-800">{statusCounts.보류}</span>
              </div>
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between group hover:border-rose-300 transition-all">
                  <div className="flex items-center gap-2 sm:gap-3">
                      <div className="p-2 sm:p-2.5 bg-rose-50 text-rose-600 rounded-xl group-hover:scale-110 transition-transform"><X size={20} /></div>
                      <span className="text-sm font-bold text-slate-600 whitespace-nowrap">반려</span>
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-slate-800">{statusCounts.반려}</span>
              </div>
              <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center justify-between group hover:border-emerald-300 transition-all">
                  <div className="flex items-center gap-2 sm:gap-3">
                      <div className="p-2 sm:p-2.5 bg-emerald-50 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform"><Wallet size={20} /></div>
                      <span className="text-sm font-bold text-slate-600 whitespace-nowrap">지급</span>
                  </div>
                  <span className="text-xl sm:text-2xl font-black text-slate-800">{statusCounts.지급완료}</span>
              </div>
          </div>

          {/* MANAGER VIEW: Pending Approval Cards */}
          {userRole === 'MANAGER' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-2">
                <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></div>
                <h3 className="text-sm font-black text-slate-600 uppercase tracking-widest">승인 대기 목록 (Approval Queue)</h3>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {expenditures.filter(e => e.status === '대기').length > 0 ? (
                  expenditures.filter(e => e.status === '대기').map(exp => (
                    <div key={exp.id} className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm hover:shadow-xl hover:border-blue-200 transition-all group relative overflow-hidden">
                      <div className="flex justify-between items-start mb-4">
                        <span className="bg-slate-100 text-slate-600 px-3 py-1 rounded-lg text-[10px] font-black">{exp.category}</span>
                        <span className="text-[10px] font-mono font-bold text-slate-300">{exp.id}</span>
                      </div>
                      
                      <div className="mb-6">
                        <h4 className="text-2xl font-black text-slate-800 tracking-tight">{exp.amount.toLocaleString()}원</h4>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="font-bold text-sm text-slate-600">{exp.vendor}</span>
                          <span className="text-xs text-slate-400">| {exp.dueDate}</span>
                        </div>
                        {exp.description && <p className="text-xs text-slate-500 mt-2 bg-slate-50 p-2 rounded-lg">{exp.description}</p>}
                        
                        {exp.reRequestReason && (
                            <div className="mt-2 p-2 bg-indigo-50 rounded-lg border border-indigo-100">
                                <p className="text-[10px] font-bold text-indigo-500 mb-0.5 flex items-center gap-1"><RotateCcw size={10}/> 재요청 사유</p>
                                <p className="text-xs text-indigo-700">{exp.reRequestReason}</p>
                            </div>
                        )}
                        {exp.attachment && (
                            <div className="mt-2 flex">
                                <button onClick={() => { setFormData({...formData, attachment: exp.attachment || ''}); setIsPreviewOpen(true); }} className="flex items-center gap-1 bg-slate-100 px-2 py-1 rounded text-[10px] font-bold text-slate-600 hover:bg-slate-200">
                                    <Paperclip size={10} /> 첨부파일 있음 (미리보기)
                                </button>
                            </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <button onClick={() => openSecureActionModal(exp.id, '승인')} className="flex items-center justify-center gap-2 py-3 bg-emerald-50 text-emerald-600 rounded-xl font-bold hover:bg-emerald-100 transition-colors"><ThumbsUp size={16} /> 승인</button>
                        <button onClick={() => updateStatus(exp.id, '반려')} className="flex items-center justify-center gap-2 py-3 bg-rose-50 text-rose-600 rounded-xl font-bold hover:bg-rose-100 transition-colors"><ThumbsDown size={16} /> 반려</button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="col-span-full py-12 bg-slate-50 rounded-[2rem] border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-slate-400">
                    <CheckCircle2 size={32} className="mb-2 opacity-20" />
                    <p className="font-bold text-sm">현재 승인 대기 중인 건이 없습니다.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* All Requests List */}
          <div className="space-y-4">
             {/* ... (List View Implementation) ... */}
             <div className="flex flex-col sm:flex-row justify-between items-center px-2 mt-4 gap-4">
                <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black text-slate-600 uppercase tracking-widest">{userRole === 'MANAGER' ? '전체 지출 내역 및 지급 처리 (All History)' : '내 지출 요청 현황 (My Requests)'}</h3>
                </div>
                <div className="flex items-center gap-2">
                    <button onClick={() => setIsDeleteMode(!isDeleteMode)} className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${isDeleteMode ? 'bg-rose-100 text-rose-600' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                        <Trash2 size={14} /> {isDeleteMode ? '삭제 모드 해제' : '삭제 모드'}
                    </button>
                    {isDeleteMode && selectedExpIds.length > 0 && (
                        <button onClick={() => setDeleteConfirmOpen(true)} className="flex items-center gap-2 px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold shadow-lg hover:bg-rose-700 animate-in fade-in">
                            선택 항목 삭제 ({selectedExpIds.length})
                        </button>
                    )}
                    <button onClick={handlePrint} className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold shadow-lg hover:bg-slate-900 transition-all">
                        <Printer size={14} /> 리스트 인쇄
                    </button>
                </div>
              </div>

            <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
              <table className="w-full text-left whitespace-nowrap" id="expenditure-table">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-xs font-bold uppercase tracking-wider border-b border-slate-100">
                    {isDeleteMode && (
                        <th className="px-6 py-4 w-12 text-center no-print">
                            <button onClick={toggleSelectAll}>
                                {selectedExpIds.length === expenditures.length && expenditures.length > 0 ? <CheckSquare className="text-rose-500" size={18}/> : <Square className="text-slate-300" size={18}/>}
                            </button>
                        </th>
                    )}
                    <th className="px-6 py-4">계정과목/ID</th>
                    <th className="px-6 py-4">지급처</th>
                    <th className="px-6 py-4 text-right">요청금액</th>
                    <th className="px-6 py-4">지급예정일</th>
                    <th className="px-6 py-4 text-center">승인코드</th> 
                    <th className="px-6 py-4 text-center">상태</th>
                    <th className="px-6 py-4 text-center no-print">관리</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {expenditures.map((exp) => (
                    <tr key={exp.id} className={`hover:bg-slate-50 transition-colors ${selectedExpIds.includes(exp.id) ? 'bg-rose-50/30' : ''}`}>
                      {isDeleteMode && (
                        <td className="px-6 py-4 text-center no-print">
                            <button onClick={() => toggleSelectOne(exp.id)}>
                                {selectedExpIds.includes(exp.id) ? <CheckSquare className="text-rose-500" size={18}/> : <Square className="text-slate-300" size={18}/>}
                            </button>
                        </td>
                      )}
                      <td className="px-6 py-4">
                        <p className="font-bold text-slate-800">{exp.category}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{exp.id}</p>
                        {exp.attachment && (
                            <div className="flex items-center gap-1 mt-1 text-[10px] text-blue-500 font-bold bg-blue-50 w-fit px-1.5 py-0.5 rounded cursor-pointer" onClick={() => { setFormData({...formData, attachment: exp.attachment || ''}); setIsPreviewOpen(true); }}>
                                {exp.attachment.startsWith('http') ? <Paperclip size={10} /> : <AlertTriangle size={10} className="text-amber-500"/>}
                                {exp.attachment.startsWith('http') ? '파일' : '오류'}
                            </div>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm font-medium text-slate-600">{exp.vendor}</td>
                      <td className="px-6 py-4 text-right font-black text-slate-800">{exp.amount.toLocaleString()}원</td>
                      <td className="px-6 py-4 text-sm font-bold text-slate-500">
                        <span className={new Date(exp.dueDate) <= threeDaysLater && exp.status !== '지급완료' ? 'text-amber-600' : ''}>{exp.dueDate}</span>
                      </td>
                      <td className="px-6 py-4 text-center">
                        {exp.adminCode ? (
                            <span className="text-[10px] font-mono font-bold bg-slate-100 text-slate-600 px-2 py-1 rounded">{exp.adminCode}</span>
                        ) : <span className="text-[10px] text-slate-300">-</span>}
                      </td>
                      <td className="px-6 py-4 text-center">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${getStatusColor(exp.status)}`}>{exp.status}</span>
                      </td>
                      <td className="px-6 py-4 text-center no-print">
                        <div className="flex justify-center gap-2 items-center">
                          {userRole === 'MANAGER' && (
                            <>
                              {exp.status === '승인' && (
                                <button 
                                    onClick={() => openSecureActionModal(exp.id, '지급대기')} 
                                    className="px-3 py-1.5 bg-amber-50 text-amber-600 rounded-lg text-xs font-bold hover:bg-amber-100 flex items-center gap-1 transition-colors"
                                >
                                    <CheckCircle2 size={12} /> 지급대기 처리
                                </button>
                              )}
                              
                              {exp.status === '지급대기' && (
                                <button 
                                    onClick={() => openSecureActionModal(exp.id, '지급완료')} 
                                    className="px-3 py-1.5 bg-emerald-50 text-emerald-600 rounded-lg text-xs font-bold hover:bg-emerald-100 flex items-center gap-1 transition-colors"
                                >
                                    <ArrowRight size={12} /> 지급완료 처리
                                </button>
                              )}

                              {exp.status === '반려' && <button onClick={() => { if(confirm('재심사 하시겠습니까?')) updateStatus(exp.id, '대기'); }} className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 flex items-center gap-1"><RotateCcw size={12} /> 재심사</button>}
                            </>
                          )}
                          
                          <button onClick={() => handleEdit(exp)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors ml-1" title="수정/재요청">
                             {userRole === 'STAFF' && exp.status === '반려' ? <RotateCcw size={14} className="text-rose-500" /> : <Edit3 size={14} />}
                          </button>
                          
                          {exp.status === '지급완료' && <span className="text-xs text-emerald-500 font-bold flex items-center justify-center gap-1"><CheckCircle2 size={12}/> 처리완료</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Reconciliation Tab */}
      {activeTab === 'reconciliation' && (
        <div className="flex flex-col gap-4 h-[calc(100vh-250px)] min-h-[600px]">
          <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shrink-0">
            <h2 className="font-bold text-lg text-slate-800 leading-tight">
              뱅킹 내역 매칭 <span className="text-sm text-slate-500 font-medium sm:ml-1 block sm:inline">(Reconciliation)</span>
            </h2>
            <div className="flex gap-2 w-full sm:w-auto">
              <button 
                onClick={handleMatchClick}
                disabled={selectedMatchExpIds.length !== 1 || selectedTxIds.length !== 1}
                className="flex-1 sm:flex-none bg-indigo-600 text-white px-4 py-2.5 rounded-xl font-bold shadow-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-95 flex items-center justify-center gap-2 whitespace-nowrap text-sm"
              >
                <LinkIcon size={16} /> 매칭 실행
              </button>
              <button 
                onClick={handleOffsetClick}
                disabled={selectedMatchExpIds.length === 0}
                className="flex-1 sm:flex-none bg-slate-100 text-slate-600 px-4 py-2.5 rounded-xl font-bold hover:bg-slate-200 transition-all active:scale-95 whitespace-nowrap text-sm"
              >
                미수 상계 처리
              </button>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-2 gap-3 sm:gap-6 min-h-0">
            {/* Left: Pending Expenditures */}
            <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm flex flex-col overflow-hidden">
              <div className="p-3 sm:p-4 bg-amber-50 border-b border-amber-100 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-2">
                <h3 className="font-bold text-amber-800 flex items-start sm:items-center gap-1.5 text-sm sm:text-base leading-tight">
                  <CreditCard size={16} className="shrink-0 mt-0.5 sm:mt-0"/> 
                  <span className="break-keep">지급 대상 목록 <span className="text-xs opacity-70 block sm:inline">(전체)</span></span>
                </h3>
                <span className="text-xs font-bold bg-white/60 px-2 py-1 rounded-md text-amber-700 shrink-0">{matchableItems.length}건</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {matchableItems.map(exp => (
                  <div 
                    key={exp.id} 
                    onClick={() => setSelectedMatchExpIds(prev => prev.includes(exp.id) ? [] : [exp.id])}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                        selectedMatchExpIds.includes(exp.id) ? 'bg-indigo-50 border-indigo-300 ring-1 ring-indigo-200' : 
                        exp.status === '지급완료' ? 'bg-slate-50 border-slate-200 opacity-80' : 'bg-white border-slate-100 hover:border-blue-200'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                            <span className={`text-[9px] px-1.5 py-0.5 rounded font-black ${
                                exp.status === '승인' ? 'bg-blue-100 text-blue-600' : 
                                exp.status === '지급대기' ? 'bg-amber-100 text-amber-600' :
                                'bg-emerald-100 text-emerald-600'
                            }`}>
                                {exp.status}
                            </span>
                            <p className={`font-bold ${exp.status === '지급완료' ? 'text-slate-500' : 'text-slate-800'}`}>{exp.vendor}</p>
                        </div>
                        <p className="text-xs text-slate-500">{exp.category} | {exp.dueDate}</p>
                      </div>
                      <p className={`font-black ${exp.status === '지급완료' ? 'text-slate-400' : 'text-slate-800'}`}>{exp.amount.toLocaleString()}원</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Unmatched Bank Transactions */}
            <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm flex flex-col overflow-hidden">
              <div className="p-3 sm:p-4 bg-blue-50 border-b border-blue-100 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-2">
                <h3 className="font-bold text-blue-800 flex items-start sm:items-center gap-1.5 text-sm sm:text-base leading-tight">
                  <Landmark size={16} className="shrink-0 mt-0.5 sm:mt-0"/> 
                  <span className="break-keep">통장 출금 내역 <span className="text-xs opacity-70 block sm:inline">(미연결)</span></span>
                </h3>
                <span className="text-xs font-bold bg-white/60 px-2 py-1 rounded-md text-blue-700 shrink-0">{transactions.filter(t => t.type === '출금' && t.matchStatus === '미연결').length}건</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {transactions.filter(t => t.type === '출금' && t.matchStatus === '미연결').map(tx => (
                  <div 
                    key={tx.id} 
                    onClick={() => setSelectedTxIds(prev => prev.includes(tx.id) ? [] : [tx.id])}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${selectedTxIds.includes(tx.id) ? 'bg-indigo-50 border-indigo-300 ring-1 ring-indigo-200' : 'bg-white border-slate-100 hover:border-blue-200'}`}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-bold text-slate-800">{tx.description}</p>
                        <p className="text-xs text-slate-500">{tx.bankName} | {tx.date}</p>
                      </div>
                      <p className="font-black text-slate-800">{tx.amount.toLocaleString()}원</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: New/Edit Expenditure */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl p-8 relative flex flex-col max-h-[90vh]">
            <button onClick={() => setIsModalOpen(false)} className="absolute top-6 right-6 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h2 className="text-xl font-bold text-slate-800 mb-6 shrink-0">
                {userRole === 'STAFF' && expenditures.find(e => e.id === editingId)?.status === '반려' 
                    ? '승인 재요청 (Re-request)' 
                    : editingId ? '지출 결의 수정' : '신규 지출 결의'}
            </h2>
            
            <form onSubmit={handleSave} className="space-y-4 overflow-y-auto custom-scrollbar flex-1 pr-2">
              {/* 기본 정보 */}
              <div>
                <label className="text-xs font-bold text-slate-500 ml-1">계정과목 (Category)</label>
                <select 
                  className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500" 
                  value={formData.category} 
                  onChange={e => setFormData({...formData, category: e.target.value})}
                >
                  {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 ml-1">지급처 (Vendor)</label>
                <input required type="text" className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" value={formData.vendor} onChange={e => setFormData({...formData, vendor: e.target.value})} placeholder="예: 쿠팡, 건물주" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 ml-1">금액</label>
                <input required type="number" className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" value={formData.amount} onChange={e => setFormData({...formData, amount: e.target.value})} placeholder="0" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-500 ml-1">지급예정일</label>
                <input required type="date" className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" value={formData.dueDate} onChange={e => setFormData({...formData, dueDate: e.target.value})} />
              </div>
              
              {/* [조건부 렌더링] 직원/반려 상태가 아닐 때만 일반 상태 변경 드롭다운 표시 */}
              {!(userRole === 'STAFF' && expenditures.find(e => e.id === editingId)?.status === '반려') && editingId && (
                <div>
                  <label className="text-xs font-bold text-slate-500 ml-1">상태 (Status)</label>
                  <select 
                    className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm outline-none focus:ring-2 focus:ring-blue-500" 
                    value={formData.status} 
                    onChange={e => setFormData({...formData, status: e.target.value})}
                  >
                    <option value="대기">대기</option>
                    {userRole === 'MANAGER' && <option value="승인">승인</option>}
                    {userRole === 'MANAGER' && <option value="반려">반려</option>}
                    <option value="보류">보류</option>
                    {userRole === 'MANAGER' && <option value="지급대기">지급대기</option>}
                    {userRole === 'MANAGER' && <option value="지급완료">지급완료</option>}
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-bold text-slate-500 ml-1">설명 (선택)</label>
                <input type="text" className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" value={formData.description} onChange={e => setFormData({...formData, description: e.target.value})} />
              </div>

              {userRole === 'STAFF' && expenditures.find(e => e.id === editingId)?.status === '반려' && (
                  <div className="animate-in fade-in slide-in-from-top-2 bg-rose-50 p-4 rounded-xl border border-rose-100">
                      <label className="text-xs font-bold text-rose-600 ml-1 mb-1 block">승인 재요청 사유 (필수)</label>
                      <textarea 
                        required 
                        rows={3} 
                        className="w-full p-3 bg-white rounded-lg border border-rose-200 text-sm font-medium focus:ring-2 focus:ring-rose-500 outline-none" 
                        placeholder="반려 사유에 대한 소명이나 수정 사항을 입력하세요."
                        value={formData.reRequestReason}
                        onChange={e => setFormData({...formData, reRequestReason: e.target.value})}
                      />
                  </div>
              )}

              {userRole === 'MANAGER' && formData.reRequestReason && (
                  <div className="bg-indigo-50 p-4 rounded-xl border border-indigo-100">
                      <p className="text-xs font-bold text-indigo-600 mb-1 flex items-center gap-1"><RotateCcw size={12}/> 직원의 재요청 사유</p>
                      <p className="text-sm text-indigo-800 bg-white p-2 rounded-lg border border-indigo-100">{formData.reRequestReason}</p>
                  </div>
              )}

              <div>
                  <label className="text-xs font-bold text-slate-500 ml-1 mb-1 block">증빙 자료 첨부 (영수증 등)</label>
                  <div className="flex gap-2">
                      <label className="flex-1 cursor-pointer bg-slate-50 border border-dashed border-slate-300 rounded-xl p-3 flex items-center justify-center gap-2 hover:bg-slate-100 transition-colors">
                          <Upload size={16} className="text-slate-400" />
                          <span className="text-xs font-bold text-slate-500">파일 업로드 (Drive 저장)</span>
                          <input type="file" accept="image/*,.pdf" className="hidden" onChange={handleFileUpload} />
                      </label>
                      {formData.attachment && (
                          <button type="button" onClick={() => setIsPreviewOpen(true)} className="px-4 bg-blue-50 text-blue-600 rounded-xl border border-blue-100 font-bold text-xs hover:bg-blue-100 flex items-center gap-1">
                              <Eye size={14} /> 미리보기
                          </button>
                      )}
                  </div>
                  {formData.attachment && (
                      formData.attachment.startsWith('data:') 
                      ? <p className="text-[10px] text-amber-500 font-bold mt-1 ml-1 flex items-center gap-1"><AlertTriangle size={10}/> 저장 시 구글 드라이브에 업로드됩니다.</p>
                      : formData.attachment.startsWith('http') 
                        ? <p className="text-[10px] text-emerald-500 font-bold mt-1 ml-1 flex items-center gap-1"><CheckCircle2 size={10}/> 파일이 등록되었습니다.</p>
                        : <p className="text-[10px] text-rose-500 font-bold mt-1 ml-1 flex items-center gap-1"><AlertTriangle size={10}/> 파일 로드 오류</p>
                  )}
              </div>

              <div className="flex gap-3 pt-4 sticky bottom-0 bg-white pb-2">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold">취소</button>
                <button type="submit" disabled={loading || uploading} className={`flex-1 py-3 text-white rounded-xl font-bold shadow-lg transition-all active:scale-95 ${
                    userRole === 'STAFF' && expenditures.find(e => e.id === editingId)?.status === '반려' 
                    ? 'bg-indigo-600 hover:bg-indigo-700' 
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}>
                    {uploading ? (
                        <span className="flex items-center justify-center gap-2"><Loader2 className="animate-spin" size={18}/> 파일 업로드 중...</span>
                    ) : (
                        userRole === 'STAFF' && expenditures.find(e => e.id === editingId)?.status === '반려' 
                        ? '승인 재요청' 
                        : editingId ? '수정 완료' : '등록'
                    )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 파일 미리보기 모달 (Fixed Access Denied Issue with Thumbnail URL Logic) */}
      {isPreviewOpen && formData.attachment && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
              <div className="bg-white rounded-2xl overflow-hidden max-w-4xl max-h-[90vh] flex flex-col relative w-full h-[800px]">
                  <div className="p-4 bg-slate-100 flex justify-between items-center border-b border-slate-200 shrink-0">
                      <h3 className="font-bold text-slate-800 flex items-center gap-2"><FileIcon size={16}/> 증빙 자료 미리보기</h3>
                      <div className="flex gap-2">
                          {formData.attachment.startsWith('http') && (
                              <a href={formData.attachment} target="_blank" rel="noopener noreferrer" className="p-2 hover:bg-white rounded-lg text-slate-500" title="새 창에서 원본 열기">
                                  <ExternalLink size={18} />
                              </a>
                          )}
                          <button onClick={() => setIsPreviewOpen(false)} className="p-2 hover:bg-white rounded-lg"><X size={18}/></button>
                      </div>
                  </div>
                  <div className="overflow-auto p-4 flex justify-center items-center bg-slate-50 h-full">
                      {/* [Fix] Convert Drive View URL to Thumbnail URL to bypass Access Denied in iframe */}
                      {(() => {
                          const url = formData.attachment || '';
                          let thumbnailUrl = url;
                          
                          // Check if it's a Drive file and try to extract ID
                          let driveId = '';
                          const viewMatch = url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
                          if (viewMatch) driveId = viewMatch[1];
                          else {
                              const idMatch = url.match(/id=([a-zA-Z0-9_-]+)/);
                              if (idMatch) driveId = idMatch[1];
                          }

                          if (driveId) {
                              thumbnailUrl = `https://drive.google.com/thumbnail?sz=w1000&id=${driveId}`;
                          }

                          // If it's an image or we converted it to a thumbnail, use IMG tag
                          if (url.startsWith('data:image') || 
                              url.match(/\.(jpeg|jpg|gif|png)$/i) || 
                              thumbnailUrl.includes('drive.google.com/thumbnail') || 
                              url.includes('googleusercontent')) {
                              
                              return (
                                <img 
                                    src={thumbnailUrl} 
                                    referrerPolicy="no-referrer"
                                    alt="Attachment" 
                                    className="max-w-full h-auto max-h-full rounded-lg shadow-sm object-contain"
                                    onError={(e) => {
                                        // If thumbnail fails, fallback to error message with link
                                        e.currentTarget.style.display = 'none';
                                        e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                    }}
                                />
                              );
                          } else {
                              // If not an image (e.g. PDF), try iframe or show link
                              return (
                                  <iframe src={url} className="w-full h-full bg-white rounded-lg border border-slate-200" title="Document Preview"></iframe>
                              );
                          }
                      })()}
                      
                      {/* Fallback for failed images */}
                      <div className="hidden flex flex-col items-center justify-center text-slate-400">
                          <AlertTriangle size={48} className="mb-2 opacity-50"/>
                          <p className="font-bold text-sm">미리보기를 불러올 수 없습니다.</p>
                          <a href={formData.attachment || '#'} target="_blank" rel="noreferrer" className="mt-4 px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700">
                              새 창에서 열기
                          </a>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {/* Admin Approval Modal - Select from List with PIN Security */}
      {isAdminApprovalModalOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-sm rounded-[2rem] shadow-2xl p-6 relative">
            <button onClick={() => setIsAdminApprovalModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <div className="flex flex-col items-center mb-6">
                <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mb-3">
                    <ShieldCheck size={24} />
                </div>
                <h2 className="text-lg font-black text-slate-800">
                    {approvalData.targetStatus === '지급대기' || approvalData.targetStatus === '지급완료' 
                        ? '지급 처리 권한 확인' 
                        : '지출 승인 권한 확인'}
                </h2>
                <p className="text-xs text-slate-500 mt-1 font-medium text-center">
                    {pendingEditSave 
                        ? '수정 내용을 반영하고 승인 처리합니다.' 
                        : approvalData.targetStatus === '지급대기' || approvalData.targetStatus === '지급완료' 
                            ? `항목을 '${approvalData.targetStatus}' 상태로 변경합니다.` 
                            : '선택한 항목을 승인 처리합니다.'}<br/>
                    {approvalData.targetStatus && (approvalData.targetStatus === '지급대기' || approvalData.targetStatus === '지급완료') 
                        ? '회계/자금 담당자 PIN을 입력하세요.' 
                        : '승인 권한자를 선택하고 PIN을 입력하세요.'}
                </p>
            </div>
            
            <div className="space-y-3">
                {/* Admin Codes Selection */}
                <div className="grid grid-cols-1 gap-2 max-h-[200px] overflow-y-auto custom-scrollbar">
                  {adminCodes.map((admin) => (
                    <button
                      key={admin.code}
                      onClick={() => {
                          setApprovalData({ ...approvalData, adminCode: admin.code });
                          setInputPin(''); // Reset PIN on role change
                          setPinError('');
                      }}
                      className={`flex items-center justify-between p-3 rounded-xl border transition-all ${
                        approvalData.adminCode === admin.code 
                          ? `border-${admin.color.split('-')[1]}-500 bg-slate-50 ring-2 ring-${admin.color.split('-')[1]}-100` 
                          : 'border-slate-100 hover:border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className={`w-8 h-8 rounded-lg ${admin.color} flex items-center justify-center text-white`}>
                          <UserCheck size={16} />
                        </div>
                        <div className="text-left">
                          <p className="text-xs font-bold text-slate-800">{admin.label}</p>
                          <p className="text-[10px] text-slate-400">{admin.sub}</p>
                        </div>
                      </div>
                      {approvalData.adminCode === admin.code && <CheckCircle2 size={18} className="text-emerald-500" />}
                    </button>
                  ))}
                </div>

                {/* PIN Input Section (Only visible when role selected) */}
                {approvalData.adminCode && !approvalData.adminCode.startsWith('RND') && (
                    <div className="mt-4 pt-4 border-t border-slate-100 animate-in fade-in slide-in-from-top-2">
                        <label className="text-[10px] font-bold text-slate-500 uppercase ml-1 flex items-center gap-1 mb-1.5">
                            <Lock size={12}/> 보안 PIN 입력 (8자리)
                        </label>
                        <div className="relative">
                            <input 
                                type="password" 
                                maxLength={8}
                                placeholder="●●●●●●●●" 
                                className={`w-full px-4 py-3 bg-slate-50 border rounded-xl text-center font-mono text-lg font-black tracking-widest outline-none focus:ring-2 transition-all ${
                                    pinError ? 'border-rose-300 ring-rose-100 text-rose-500 placeholder-rose-200' : 'border-slate-200 focus:ring-indigo-500 text-slate-800'
                                }`}
                                value={inputPin}
                                onChange={(e) => {
                                    setInputPin(e.target.value);
                                    setPinError('');
                                }}
                            />
                        </div>
                        {pinError && <p className="text-[10px] text-rose-500 font-bold mt-1 ml-1 flex items-center gap-1"><AlertTriangle size={10}/> {pinError}</p>}
                    </div>
                )}

                <div className="relative my-2">
                  <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-100"></div></div>
                  <div className="relative flex justify-center text-xs"><span className="px-2 bg-white text-slate-400">or</span></div>
                </div>

                {/* Manual/Random Input */}
                <div className="flex gap-2">
                   <div className="relative flex-1">
                      <Key size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-300" />
                      <input 
                          type="text" 
                          placeholder="직접 입력 또는 선택" 
                          className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border-none rounded-xl text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                          value={approvalData.adminCode}
                          onChange={(e) => {
                              setApprovalData({...approvalData, adminCode: e.target.value});
                              setInputPin(''); // Reset PIN if manually typing
                          }}
                      />
                   </div>
                   <button 
                      onClick={() => {
                        const random = Math.random().toString(36).substring(2, 8).toUpperCase();
                        setApprovalData({ ...approvalData, adminCode: `RND-${random}` });
                        setInputPin(''); // Reset PIN
                      }}
                      className="p-2.5 bg-slate-100 text-slate-500 rounded-xl hover:bg-slate-200 transition-colors"
                      title="랜덤 코드 생성"
                   >
                      <Dices size={16} />
                   </button>
                </div>
                
                <button 
                  onClick={confirmSecureAction} 
                  disabled={!approvalData.adminCode}
                  className="w-full py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-all active:scale-95 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
                >
                    <CheckCircle2 size={18} /> 
                    {approvalData.targetStatus === '지급대기' || approvalData.targetStatus === '지급완료' 
                        ? '처리 확정' 
                        : '승인 확정'}
                </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-sm:max-w-xs max-w-sm rounded-[2.5rem] p-8 text-center space-y-6 animate-in zoom-in-95 shadow-2xl border border-slate-100">
            <div className="w-20 h-20 bg-rose-50 text-rose-600 rounded-full flex items-center justify-center mx-auto border-4 border-rose-100 shadow-inner">
              <Trash2 size={40} />
            </div>
            <div>
              <h3 className="text-xl font-black text-slate-800 tracking-tight">정말 삭제하시겠습니까?</h3>
              <p className="text-slate-500 mt-2 text-sm leading-relaxed px-4 font-medium">
                선택한 {selectedExpIds.length}건의 지출 내역이 영구적으로 삭제됩니다.
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button onClick={() => setDeleteConfirmOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-black active:scale-95 text-sm uppercase tracking-widest">
                아니오
              </button>
              <button onClick={handleBulkDelete} className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-black hover:bg-rose-700 transition-all active:scale-95 shadow-lg shadow-rose-100 text-sm uppercase tracking-widest">
                예, 삭제합니다
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Expenditures;
