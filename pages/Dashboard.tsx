
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Users, 
  TrendingUp, 
  ArrowUpRight, 
  ArrowDownRight, 
  MessageSquare, 
  CreditCard, 
  Sparkles,
  Calendar,
  Loader2,
  RefreshCw,
  PlusCircle,
  Wallet,
  ClipboardCheck,
  UserPlus,
  RotateCcw,
  UserX,
  PieChart as PieChartIcon,
  AlertCircle,
  FileBarChart,
  UserMinus, 
  ClipboardList,
  Coins,
  Camera,
  Landmark,
  Shield,
  FileSignature,
  Scan,
  BookOpen,
  Bell,
  ChevronDown,
  ChevronUp,
  Megaphone,
  Settings,
  ExternalLink,
  Keyboard
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LabelList, PieChart, Pie, Legend } from 'recharts';
import { MOCK_STUDENTS, MOCK_REGISTRATIONS, MOCK_LEADS, MOCK_PAYMENTS } from '../constants';
import { getAcademyInsights } from '../geminiService';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { User, MenuPermission } from '../types';

interface DashboardProps {
  user: User;
  permissions: MenuPermission[];
  menuItems: any[];
}

const StatCard = ({ title, value, change, trend, icon: Icon, color, isDark }: any) => (
  <div className={`${isDark ? 'bg-slate-900 text-white' : 'bg-white text-slate-800'} p-3 rounded-[1.5rem] border border-slate-100 shadow-sm transition-all hover:shadow-md relative overflow-hidden group`}>
    <div className="flex justify-between items-start mb-1 relative z-10">
      <div className={`p-1.5 rounded-lg ${isDark ? 'bg-white/10 text-white' : `bg-${color}-50 text-${color}-600`}`}>
        <Icon size={18} />
      </div>
      <div className={`flex items-center gap-0.5 text-[9px] font-bold ${trend === 'up' ? 'text-emerald-500' : 'text-rose-500'}`}>
        {trend === 'up' ? <ArrowUpRight size={10} /> : <ArrowDownRight size={10} />}
        {change}%
      </div>
    </div>
    <div className="relative z-10">
      <h3 className={`${isDark ? 'text-slate-400' : 'text-slate-500'} text-[9px] font-bold mb-0 uppercase tracking-widest`}>{title}</h3>
      <p className="text-xl font-black tracking-tight">{value}</p>
    </div>
    {/* Decorative Background Icon - Even smaller */}
    <Icon className={`absolute -right-2 -bottom-2 opacity-[0.015] ${isDark ? 'text-white' : 'text-slate-900'}`} size={60} />
  </div>
);

const QuickAction = ({ icon: Icon, label, onClick, color, badge }: any) => (
  <button 
    onClick={onClick}
    className="flex flex-col items-center justify-center gap-2 p-3.5 bg-transparent rounded-[1.2rem] hover:bg-slate-50 transition-all active:scale-95 group w-full relative cursor-pointer"
  >
    {badge > 0 && (
      <span className="absolute top-2 right-4 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[8px] font-black text-white shadow-sm z-10 animate-pulse">
        {badge}
      </span>
    )}
    <div className={`p-2.5 rounded-full text-${color}-600 group-hover:scale-115 transition-all flex items-center justify-center`}>
      <Icon size={22} strokeWidth={2.2} />
    </div>
    <span className="text-[11px] sm:text-xs font-bold text-slate-700 group-hover:text-slate-900 transition-colors text-center leading-tight whitespace-normal break-all px-0.5">
      {label}
    </span>
  </button>
);

const Dashboard: React.FC<DashboardProps> = ({ user, permissions, menuItems }) => {
  const navigate = useNavigate();
  const [insights, setInsights] = useState<string>("학원 지표를 분석하고 있습니다...");
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const dataFetchedRef = useRef(false);

  const [stats, setStats] = useState({
    totalRegistrations: 0, 
    refundedCount: 0,      
    totalDepositAmount: 0, // 총 입금액 (실제 수납 - Payments)
    totalTuitionFee: 0,    // 총 수강료 (예상 매출 - Students)
    leadsCount: 0,
    refundAmount: 0,
    paidStudentCount: 0,   
    unpaidStudentCount: 0,
    pendingApprovalsCount: 0
  });
  const [courseStats, setCourseStats] = useState<{name: string, students: number}[]>([]);
  const [unregisteredStats, setUnregisteredStats] = useState<{name: string, count: number}[]>([]); 
  const [attendanceStats, setAttendanceStats] = useState<{name: string, present: number, total: number, status: string}[]>([]);
  const [notices, setNotices] = useState<any[]>([]);
  const [showNotices, setShowNotices] = useState(true);

  const normalizeDate = (dateStr: string) => {
    if (!dateStr) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const fetchDashboardData = async (force: boolean | string[] = false, silent = false) => {
    if (force) setIsRefreshing(true);
    else if (!silent) setLoading(true);

    const isConnected = sheetService.isConnected();
    
    let studentData: any[] = MOCK_STUDENTS;
    let regData: any[] = MOCK_REGISTRATIONS;
    let leadData: any[] = MOCK_LEADS;
    let paymentData: any[] = MOCK_PAYMENTS;
    let approvalData: any[] = [];
    let attendanceData: any[] = [];
    let noticeData: any[] = [];

    if (isConnected) {
      try {
        const result = await sheetService.fetchMultiple(['Students', 'Registrations', 'Leads', 'Payments', 'User_Master', 'Approvals', 'Functional_Attendance', 'Notices'], force);
        if (result) {
          if (result.Students) studentData = result.Students;
          if (result.Registrations) {
             regData = result.Registrations.map((r: any) => ({
                ...r,
                monthlyFee: Number(String(r["월수강료"] || r.monthlyFee || "0").replace(/[^0-9.-]+/g, "")),
                status: String(r["상태"] || r.status || "")
             }));
          }
          if (result.Leads) leadData = result.Leads;
          if (result.Payments) {
             paymentData = result.Payments.map((p: any) => ({
              studentId: String(p["수강생번호"] || p.studentId || "").trim(),
              amount: Number(String(p["금액"] || p.amount || "0").replace(/[^0-9.-]+/g, "")),
              status: String(p["상태"] || p.status || "").trim(),
              type: String(p["구분"] || p.type || "").trim() 
            }));
          }
          if (result.Approvals) {
            approvalData = result.Approvals.map((a: any) => ({
              ...a,
              approvalLine: typeof a.approvalLine === 'string' ? JSON.parse(a.approvalLine) : a.approvalLine
            }));
          }
          if (result.Functional_Attendance) {
            attendanceData = result.Functional_Attendance;
          }
          if (result.Notices) {
            noticeData = result.Notices;
          }
        }
      } catch (e) {
        console.warn("Sheet fetch failed, using local/cached data");
      }
    }

    // Attendance Stats Calculation
    const today = new Date().toISOString().split('T')[0];
    const todayAttendance = attendanceData.filter((a: any) => {
      const aDate = normalizeDate(String(a["날짜"] || a.date || ""));
      return aDate === today;
    });

    const activeStudents = studentData.filter((s: any) => {
      const status = String(s["상태"] || s.status || "").trim();
      return status === '재원';
    });
    
    const attGroups: Record<string, {present: number, total: number}> = {};
    
    activeStudents.forEach((s: any) => {
      const course = String(s["수강과목"] || s.course || "기타").trim() || "기타";
      if (!attGroups[course]) attGroups[course] = { present: 0, total: 0 };
      attGroups[course].total++;
      
      const sId = String(s["수강생번호"] || s.id || "").trim();
      const hasAttended = todayAttendance.some((a: any) => {
        const aId = String(a["수강생번호"] || a.studentId || "").trim();
        const aStatus = String(a["상태"] || a.status || "").trim();
        return sId === aId && (aStatus === '출석' || aStatus === '지각' || aStatus === '공결' || aStatus === 'PRESENT' || aStatus === 'LATE');
      });
      
      if (hasAttended) attGroups[course].present++;
    });

    const attStats = Object.entries(attGroups).map(([name, data]) => ({
      name,
      present: data.present,
      total: data.total,
      status: data.present === data.total ? '완료' : '대기'
    })).sort((a, b) => b.total - a.total);
    
    setAttendanceStats(attStats);

    // Calculate pending approvals for the current user
    const pendingApprovalsCount = approvalData.filter((app: any) => {
      if (app.status !== '진행중') return false;
      const myLine = app.approvalLine?.find((line: any) => line.userId === user.email && line.role !== '기안자');
      if (!myLine || myLine.status !== '대기') return false;
      const previousStepsApproved = app.approvalLine
        .filter((line: any) => line.step < myLine.step)
        .every((line: any) => line.status === '승인');
      return previousStepsApproved;
    }).length;

    // 1. 전체 접수 인원 (수강생 목록 전체)
    const totalRegistrations = studentData.length;

    // 2. 결제완료(재원) 인원 계산
    const uniquePaidStudents = new Set();
    paymentData.forEach((p: any) => {
        const status = p.status;
        const type = p.type;
        if ((status === '완료' || status === '결제완료') && type !== '환불') {
            if (p.studentId) uniquePaidStudents.add(p.studentId);
        }
    });
    const paidCount = uniquePaidStudents.size;

    // 3. 취소 인원 (수납관리에서 결제상태가 '취소'인 학생 수)
    const uniqueCancelledStudents = new Set();
    paymentData.forEach((p: any) => {
        const status = String(p["상태"] || p.status || "").trim();
        if (status === '취소') {
            if (p.studentId) uniqueCancelledStudents.add(p.studentId);
        }
    });
    const cancelledCount = uniqueCancelledStudents.size;

    // 4. 미결제/미등록 인원
    const unpaidCount = studentData.filter((s: any) => {
      const status = String(s["상태"] || s.status || "").trim();
      return status === '미등록' || status === '미납';
    }).length;

    // 미등록 상세 분석
    const unregisteredStudentsList = studentData.filter((s: any) => {
      const status = String(s["상태"] || s.status || "").trim();
      return status === '미등록' || status === '미납';
    });

    const unregisteredMap: Record<string, number> = {};
    unregisteredStudentsList.forEach((s: any) => {
      const course = String(s["수강과목"] || s.course || "미지정").trim();
      const finalCourse = course === "" ? "과목 미지정" : course;
      unregisteredMap[finalCourse] = (unregisteredMap[finalCourse] || 0) + 1;
    });

    const unregisteredList = Object.entries(unregisteredMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    setUnregisteredStats(unregisteredList);

    // 5. 재무 통계
    
    // [Total Deposit Amount] 총 입금액: Payments 시트에서 '수납'이면서 '완료'된 금액의 합 (실제 통장 입금액)
    const totalDepositAmount = paymentData
      .filter((p: any) => (p.status === '완료' || p.status === '결제완료') && p.type === '수납')
      .reduce((acc: number, p: any) => acc + (p.amount || 0), 0);

    // [Total Tuition Fee] 총 수강료: Students 시트에서 '수강료' 필드의 합계 (예상 매출)
    // 상태가 '취소', '퇴원', '졸업'인 학생은 제외
    const totalTuitionFee = studentData
      .filter((s: any) => {
         const status = String(s["상태"] || s.status || "").trim();
         return status !== '취소' && status !== '퇴원' && status !== '졸업';
      })
      .reduce((acc: number, s: any) => {
         const fee = Number(String(s["수강료"] || s.fee || s.amount || "0").replace(/[^0-9.-]+/g, ""));
         return acc + fee;
      }, 0);

    const refundedAmount = paymentData
      .filter((p: any) => p.status.includes('환불') || p.type === '환불')
      .reduce((acc: number, p: any) => acc + (p.amount || 0), 0);

    // 6. 강좌별 현황
    const courseMap: Record<string, number> = {};
    regData.forEach((r: any) => {
      const name = r["수강강좌"] || r.courseName || "기타";
      const status = String(r["상태"] || r.status || "").trim();
      if (status === '활성' || status === '등록') {
        courseMap[name] = (courseMap[name] || 0) + 1;
      }
    });
    
    setCourseStats(Object.entries(courseMap)
      .map(([name, count]) => ({ name, students: count }))
      .sort((a, b) => b.students - a.students));

    // Sort notices by date descending
    const sortedNotices = [...noticeData]
        .filter(n => n['제목'] || n.Title || n.title)
        .sort((a, b) => {
            const d1 = new Date(a['작성일'] || a.Date || a.date || 0).getTime();
            const d2 = new Date(b['작성일'] || b.Date || b.date || 0).getTime();
            return d2 - d1;
        });
    setNotices(sortedNotices);

    setStats({
      totalRegistrations,
      refundedCount: cancelledCount,
      totalDepositAmount, 
      totalTuitionFee,    
      leadsCount: leadData.length,
      refundAmount: refundedAmount,
      paidStudentCount: paidCount,
      unpaidStudentCount: unpaidCount,
      pendingApprovalsCount
    });

    const insightText = await getAcademyInsights({
      total: totalRegistrations,
      paid: paidCount,
      unpaid: unpaidCount,
      cancelled: cancelledCount,
      totalDeposit: totalDepositAmount,
      totalFee: totalTuitionFee
    });
    setInsights(insightText);
    
    if (!silent) setLoading(false);
    setIsRefreshing(false);
  };

  useEffect(() => {
    if (!dataFetchedRef.current) {
      // [Optimization] Use cache by default (force=false) to speed up navigation
      fetchDashboardData(false); 
      dataFetchedRef.current = true;
    }
  }, []);

  useAutoRefresh(fetchDashboardData, ['Students', 'Registrations', 'Leads', 'Payments', 'User_Master']);

  const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#06b6d4', '#ec4899'];
  
  // 차트 데이터 구성
  const chartData = useMemo(() => [
    { name: '결제완료(재원)', value: stats.paidStudentCount, color: '#10b981' }, 
    { name: '미결제(미등록)', value: stats.unpaidStudentCount, color: '#f43f5e' }, 
    { name: '취소인원(환불)', value: stats.refundedCount, color: '#94a3b8' }, 
  ].filter(d => d.value > 0), [stats]);

  const chartTotal = stats.paidStudentCount + stats.unpaidStudentCount + stats.refundedCount;
  const paidPercent = chartTotal > 0 ? ((stats.paidStudentCount / chartTotal) * 100).toFixed(1) : '0';
  const isCompactMode = unregisteredStats.length >= 4;

  // 권한에 따른 퀵 액션 필터링
  const quickActions = [
    { id: 'notices', icon: Megaphone, label: "공지사항", color: "amber", onClick: () => navigate('/notices') },
    { id: 'chat', icon: MessageSquare, label: "팀별실시간채팅", color: "blue", onClick: () => navigate('/chat') },
    { id: 'leads', icon: PlusCircle, label: "CRM관리", color: "amber", onClick: () => navigate('/leads') },
    { id: 'admissions', icon: ClipboardCheck, label: "입학관리", color: "emerald", onClick: () => navigate('/admissions') },
    { id: 'classes', icon: BookOpen, label: "강의관리", color: "blue", onClick: () => navigate('/classes') },
    { id: 'students', icon: Users, label: "수강생관리", color: "indigo", onClick: () => navigate('/students') },
    { id: 'registrations', icon: UserPlus, label: "등록관리", color: "cyan", onClick: () => navigate('/registrations') },
    { id: 'registration_scanner', icon: Scan, label: "등록 QR", color: "blue", onClick: () => navigate('/registration-scanner') },
    { id: 'finance_payments', icon: Wallet, label: "수납관리", color: "emerald", onClick: () => navigate('/payments') },
    { id: 'attendance', icon: ClipboardCheck, label: "출석체크", color: "teal", onClick: () => navigate('/attendance') },
    { id: 'keypad_attendance', icon: Keyboard, label: "키패드 출석", color: "blue", onClick: () => navigate('/keypad-attendance') },
    { id: 'expenditures', icon: Landmark, label: "전자결재/지출관리", color: "rose", onClick: () => navigate('/expenditures') },
    { id: 'invoices', icon: AlertCircle, label: "미수관리", color: "fuchsia", onClick: () => navigate('/invoices') },
    { id: 'accounts', icon: Shield, label: "계정및권한", color: "purple", onClick: () => navigate('/accounts') },
    { id: 'settings', icon: ExternalLink, label: "Super j Worship EDU", color: "slate", onClick: () => window.open('https://super-j-worship-edu-692390621988.asia-east1.run.app/', '_blank', 'noopener,noreferrer') },
  ];

  const allowedQuickActions = quickActions.filter(action => {
    const dynamicPerm = permissions.find(p => p.menuId === action.id);
    if (dynamicPerm) {
      return user.role === 'SuperAdmin' || dynamicPerm.allowedUserIds.includes(user.email);
    }
    const defaultRule = menuItems.find(m => m.id === action.id);
    return defaultRule ? defaultRule.defaultRoles.includes(user.role) : true;
  });

  return (
    <div className="space-y-4 animate-in fade-in duration-500 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-slate-800 tracking-tight">운영 대시보드</h1>
          <p className="text-[10px] text-slate-500 font-medium tracking-tight">"네 양 떼의 형편을 부지런히 살피며 네 소 떼에게 마음을 두라" (잠언 27:23)</p>
        </div>
        <div className="flex items-center gap-2">
           <button 
            onClick={() => fetchDashboardData(true)}
            disabled={isRefreshing}
            className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-500 hover:bg-slate-50 transition-all active:scale-95 shadow-sm"
          >
            <RefreshCw size={14} className={isRefreshing ? 'animate-spin' : ''} />
          </button>
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg border border-slate-100 text-slate-600 text-[10px] font-bold shadow-sm">
            <Calendar size={14} className="text-blue-500" />
            {new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}
          </div>
        </div>
      </div>

      {/* Notices Widget */}
      <div className="bg-amber-50 rounded-2xl border border-amber-200/50 shadow-sm overflow-hidden">
        <button 
          onClick={() => setShowNotices(!showNotices)}
          className="w-full px-4 py-3 flex items-center justify-between hover:bg-amber-100/50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <div className="bg-amber-500 text-white p-1.5 rounded-lg shadow-sm">
              <Megaphone size={16} />
            </div>
            <span className="font-bold text-amber-900 text-sm">최근 공지사항</span>
            {notices.length > 0 && (
              <span className="bg-amber-100 text-amber-700 text-[10px] px-1.5 py-0.5 rounded-full font-bold ml-1">
                {notices.length}
              </span>
            )}
          </div>
          {showNotices ? <ChevronUp size={18} className="text-amber-700" /> : <ChevronDown size={18} className="text-amber-700" />}
        </button>
        
        {showNotices && (
          <div className="px-4 pb-4 pt-1 animate-in slide-in-from-top-2 duration-300">
            {notices.length === 0 ? (
              <div className="text-center py-4 bg-white/50 rounded-xl border border-amber-100 border-dashed text-amber-900/60 text-xs font-bold">
                등록된 공지사항이 없습니다.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {notices.slice(0, 5).map((notice, idx) => (
                  <div key={idx} className="bg-white rounded-xl p-3 border border-amber-100 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-center justify-between mb-1">
                      <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                        {notice['제목'] || notice.Title || notice.title || '제목 없음'}
                        {(notice['상태'] || notice.Status) && (
                           <span className="bg-blue-50 text-blue-600 text-[9px] px-1 py-0.5 rounded font-bold">
                               {notice['상태'] || notice.Status}
                           </span>
                        )}
                      </h4>
                      <span className="text-[10px] text-slate-400 font-medium">
                        {notice['작성자'] || notice.Author || '관리자'} • {notice['작성일'] || notice.Date || notice.date || ''}
                      </span>
                    </div>
                    {(notice['내용'] || notice.Content || notice.content) && (
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                        {notice['내용'] || notice.Content || notice.content}
                      </p>
                    )}
                  </div>
                ))}
                {notices.length > 5 && (
                  <div className="text-center pt-2">
                    <button 
                      onClick={() => navigate('/notices')}
                      className="text-[10px] text-amber-600 font-bold hover:underline cursor-pointer bg-transparent outline-none border-none"
                    >
                      + {notices.length - 5}개의 공지사항 더보기
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="bg-white p-5 rounded-[1.5rem] border border-slate-100 shadow-sm animate-in zoom-in-95 duration-700">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {allowedQuickActions.map((action, index) => (
            <QuickAction 
              key={index}
              icon={action.icon} 
              label={action.label} 
              color={action.color} 
              onClick={action.onClick} 
              badge={action.id === 'expenditures' ? stats.pendingApprovalsCount : undefined}
            />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Deposit Amount (Actual Cash In - from Payments) */}
        <StatCard 
          isDark 
          title="Total Deposit Amount" 
          value={`${stats.totalDepositAmount.toLocaleString()}원`} 
          change="12" 
          trend="up" 
          icon={Coins} 
          color="blue" 
        />
        
        {/* Total Tuition Fee (Expected Revenue - from Students) */}
        <StatCard 
          title="Total Tuition Fee" 
          value={`${stats.totalTuitionFee.toLocaleString()}원`} 
          change="5" 
          trend="up" 
          icon={Wallet} 
          color="indigo" 
        />
        
        <StatCard title="Total Refunded" value={`${stats.refundAmount.toLocaleString()}원`} change="0" trend="down" icon={RefreshCw} color="rose" />
        <StatCard title="접수 인원" value={`${stats.totalRegistrations}명`} change="5" trend="up" icon={ClipboardList} color="emerald" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 flex flex-col gap-4">
          
          <div className="bg-white p-5 rounded-[1.8rem] border border-slate-100 shadow-sm flex flex-col h-[320px]">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2 uppercase tracking-tighter">
                <TrendingUp size={16} className="text-blue-500" />
                과목별 등록 현황 (Active)
              </h3>
              <div className="text-[8px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded uppercase tracking-wider">Live</div>
            </div>
            
            <div className="flex-1 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={courseStats} margin={{ top: 15, right: 30, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#f1f5f9" />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    interval={0}
                    height={45} 
                    tick={({ x, y, payload }) => (
                      <g transform={`translate(${x},${y})`}>
                        <text x={0} y={0} dy={12} textAnchor="middle" fill="#64748b" fontSize={10} fontWeight={700}>{payload.value}</text>
                        <text x={0} y={0} dy={24} textAnchor="middle" fill="#3b82f6" fontSize={10} fontWeight={800}>{courseStats.find(s => s.name === payload.value)?.students || 0}명</text>
                      </g>
                    )}
                  />
                  <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 9}} />
                  <Tooltip 
                    cursor={{fill: '#f8fafc'}} 
                    content={({ active, payload, label }) => {
                      if (active && payload && payload.length) {
                        return (
                          <div className="bg-white px-3 py-2 border border-slate-100 shadow-xl rounded-xl">
                            <p className="text-xs font-bold text-slate-800">{`${label}: ${payload[0].value}명`}</p>
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <Bar dataKey="students" radius={[6, 6, 0, 0]} barSize={30}>
                    {courseStats.map((entry, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                    <LabelList dataKey="students" position="top" offset={8} style={{ fill: '#475569', fontSize: 9, fontWeight: '900' }} formatter={(val: number) => `${val}`} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white p-5 rounded-[1.8rem] border border-slate-100 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <UserX size={16} className="text-amber-500" />
              <h3 className="text-xs font-black text-slate-700 uppercase tracking-widest">미등록 파트 신청 현황 (Waiting)</h3>
            </div>
            
            <div className={`grid gap-3 transition-all ${isCompactMode ? 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-6' : 'grid-cols-2 sm:grid-cols-4'}`}>
              <div className={`bg-gradient-to-br from-amber-50 to-orange-50 rounded-2xl border border-amber-100 flex flex-col justify-center items-center relative overflow-hidden group ${isCompactMode ? 'p-2 min-h-[70px]' : 'p-3 min-h-[100px]'}`}>
                <div className={`absolute top-0 right-0 p-2 text-amber-200 opacity-20 group-hover:scale-110 transition-transform ${isCompactMode ? 'scale-75 origin-top-right' : ''}`}><UserPlus size={40} /></div>
                <span className={`font-bold text-amber-600 uppercase tracking-tight z-10 ${isCompactMode ? 'text-[9px]' : 'text-[10px]'}`}>Total New</span>
                <span className={`font-black text-amber-600 z-10 ${isCompactMode ? 'text-lg' : 'text-2xl'}`}>{stats.unpaidStudentCount}<span className="text-xs ml-0.5">명</span></span>
              </div>
              {unregisteredStats.length > 0 ? (
                unregisteredStats.map((stat, idx) => (
                  <div key={idx} className={`bg-slate-50 rounded-2xl border border-slate-100 flex flex-col justify-center items-center hover:bg-slate-100 transition-colors ${isCompactMode ? 'p-2 min-h-[70px]' : 'p-3 min-h-[100px]'}`}>
                    <span className={`font-bold text-slate-400 truncate w-full text-center ${isCompactMode ? 'text-[9px]' : 'text-[10px]'}`}>{stat.name}</span>
                    <span className={`font-black text-slate-700 ${isCompactMode ? 'text-base' : 'text-lg'}`}>{stat.count}<span className="text-xs ml-0.5">명</span></span>
                  </div>
                ))
              ) : (
                <div className="col-span-full bg-slate-50 border border-slate-100 border-dashed rounded-2xl flex items-center justify-center p-3 min-h-[70px]"><span className="text-xs text-slate-400 font-bold">신규 미등록 인원 없음</span></div>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white p-4 rounded-[1.8rem] border border-slate-100 shadow-sm h-full max-h-[400px] flex flex-col">
            <h3 className="font-bold text-slate-800 mb-2 flex items-center gap-2 text-[9px] uppercase tracking-widest"><PieChartIcon size={12} className="text-emerald-500" />재원생 결제 및 취소 현황</h3>
            <div className="grid grid-cols-3 gap-2 mb-4">
              <div className="bg-emerald-50 rounded-xl p-2 border border-emerald-100 text-center">
                <p className="text-[8px] text-emerald-500 font-bold uppercase mb-0.5">결제완료</p>
                <p className="text-xs font-black text-emerald-700 truncate">{stats.paidStudentCount}명</p>
              </div>
              <div className="bg-rose-50 rounded-xl p-2 border border-rose-200 text-center">
                <p className="text-[8px] text-rose-500 font-bold uppercase mb-0.5">미결제</p>
                <p className="text-xs font-black text-rose-700 truncate">{stats.unpaidStudentCount}명</p>
              </div>
              <div className="bg-slate-100 rounded-xl p-2 border border-slate-200 text-center">
                <p className="text-[8px] text-slate-500 font-bold uppercase mb-0.5">취소인원</p>
                <p className="text-xs font-black text-slate-700 truncate">{stats.refundedCount}명</p>
              </div>
            </div>

            <div className="flex-1 w-full relative min-h-[160px] flex items-center justify-center">
              {chartTotal > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart margin={{ right: 0 }}>
                    <Pie data={chartData} cx="50%" cy="50%" innerRadius={40} outerRadius={60} paddingAngle={4} dataKey="value">
                      {chartData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} strokeWidth={0} />)}
                    </Pie>
                    <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle">
                      <tspan x="50%" dy="-0.5em" fontSize="12" fontWeight="900" fill="#334155">{paidPercent}%</tspan>
                      <tspan x="50%" dy="1.2em" fontSize="8" fontWeight="bold" fill="#94a3b8">완료율</tspan>
                    </text>
                    <Tooltip contentStyle={{ borderRadius: '10px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)', padding: '8px 12px' }} formatter={(value: number, name: string) => [`${value}명`, name]} />
                    <Legend layout="vertical" align="center" verticalAlign="bottom" iconSize={8} wrapperStyle={{ fontSize: '10px', bottom: 0 }} content={(props) => {
                        const { payload } = props;
                        return (
                          <ul className="flex flex-col gap-1 items-center justify-center mt-2">
                            {payload?.map((entry: any, index: number) => (
                              <li key={`item-${index}`} className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600">
                                <div className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }}></div>
                                <span>{entry.value}:</span>
                                <span className="text-slate-800">{entry.payload.value}명 ({chartTotal > 0 ? ((entry.payload.value / chartTotal) * 100).toFixed(1) : '0'}%)</span>
                              </li>
                            ))}
                          </ul>
                        );
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex flex-col items-center justify-center text-slate-300">
                  <AlertCircle size={24} className="mb-2 opacity-50" />
                  <p className="text-[10px] font-bold">표시할 데이터가 없습니다</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
