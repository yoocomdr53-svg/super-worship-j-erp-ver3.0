
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Users, 
  TrendingUp, 
  ArrowUpRight, 
  ArrowDownRight, 
  Calendar,
  RefreshCw,
  PieChart as PieChartIcon,
  AlertCircle,
  Clock,
  LayoutDashboard,
  BarChart3,
  CheckCircle2,
  XCircle,
  HelpCircle,
  ArrowLeft
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LabelList, PieChart, Pie, Legend } from 'recharts';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

const StatusBoard: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [stats, setStats] = useState({
    totalStudents: 0,
    activeStudents: 0,
    unregisteredStudents: 0,
    cancelledStudents: 0,
    totalTuition: 0,
    totalPaid: 0,
    unpaidCount: 0
  });
  const [courseStats, setCourseStats] = useState<{name: string, students: number}[]>([]);
  const [recentRegistrations, setRecentRegistrations] = useState<any[]>([]);

  const fetchStatusData = async (force: boolean | string[] = false, silent = false) => {
    if (force) setIsRefreshing(true);
    else if (!silent) setLoading(true);

    try {
      const result = await sheetService.fetchMultiple(['Students', 'Registrations', 'Payments'], force);
      if (result) {
        const studentData = result.Students || [];
        const regData = result.Registrations || [];
        const paymentData = result.Payments || [];

        // Stats calculation
        const totalStudents = studentData.length;
        const activeStudents = studentData.filter((s: any) => (s["상태"] || s.status) === '재원').length;
        const unregisteredStudents = studentData.filter((s: any) => (s["상태"] || s.status) === '미등록' || (s["상태"] || s.status) === '미납').length;
        
        const uniqueCancelledStudents = new Set();
        paymentData.forEach((p: any) => {
            if ((p["상태"] || p.status) === '취소') {
                if (p["학생ID"] || p.studentId) uniqueCancelledStudents.add(p["학생ID"] || p.studentId);
            }
        });
        const cancelledStudents = uniqueCancelledStudents.size;

        const totalTuition = studentData
          .filter((s: any) => !['취소', '퇴원', '졸업'].includes(String(s["상태"] || s.status || "").trim()))
          .reduce((acc: number, s: any) => acc + Number(String(s["수강료"] || s.fee || s.amount || "0").replace(/[^0-9.-]+/g, "")), 0);

        const totalPaid = paymentData
          .filter((p: any) => (p["상태"] || p.status) === '완료' || (p["상태"] || p.status) === '결제완료')
          .reduce((acc: number, p: any) => acc + Number(String(p["금액"] || p.amount || "0").replace(/[^0-9.-]+/g, "")), 0);

        // Course stats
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

        // Recent registrations
        const recent = regData
          .sort((a: any, b: any) => (b["등록ID"] || b.id || "").localeCompare(a["등록ID"] || a.id || ""))
          .slice(0, 8)
          .map((r: any) => ({
            id: r["등록ID"] || r.id,
            name: r["성명"] || r.studentName,
            course: r["수강강좌"] || r.courseName,
            date: r["시작일"] || r.startDate,
            status: r["상태"] || r.status
          }));
        setRecentRegistrations(recent);

        setStats({
          totalStudents,
          activeStudents,
          unregisteredStudents,
          cancelledStudents,
          totalTuition,
          totalPaid,
          unpaidCount: unregisteredStudents
        });
      }
    } catch (e) {
      console.error("Fetch error:", e);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStatusData();
  }, []);

  useAutoRefresh(fetchStatusData, ['Students', 'Registrations', 'Payments']);

  const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#06b6d4', '#ec4899'];
  const chartData = useMemo(() => [
    { name: '재원생', value: stats.activeStudents, color: '#10b981' },
    { name: '미등록', value: stats.unregisteredStudents, color: '#f43f5e' },
    { name: '취소', value: stats.cancelledStudents, color: '#94a3b8' },
  ].filter(d => d.value > 0), [stats]);

  const totalForChart = stats.activeStudents + stats.unregisteredStudents + stats.cancelledStudents;

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      {/* Header */}
      <div className="p-8 flex items-center justify-between border-b border-white/10 bg-slate-900/50 backdrop-blur-md">
        <div className="flex items-center gap-6">
          <button 
            onClick={() => navigate('/')}
            className="p-4 bg-white/5 hover:bg-white/10 rounded-2xl border border-white/10 transition-all active:scale-95 group"
            title="대시보드로 돌아가기"
          >
            <ArrowLeft size={24} className="text-slate-400 group-hover:text-white" />
          </button>
          <div className="bg-blue-600 p-4 rounded-[2rem] shadow-2xl shadow-blue-500/20">
            <LayoutDashboard size={40} className="text-white" />
          </div>
          <div>
            <h1 className="text-4xl font-black tracking-tighter uppercase">Super j Worship <span className="text-blue-500">Live Status</span></h1>
            <div className="flex items-center gap-4 mt-2">
              <div className="flex items-center gap-2 text-slate-400 font-bold text-sm">
                <Clock size={16} className="text-blue-400" />
                {new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </div>
              <div className="flex items-center gap-2 text-slate-400 font-bold text-sm">
                <Calendar size={16} className="text-blue-400" />
                {new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })}
              </div>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3 bg-white/5 px-6 py-3 rounded-2xl border border-white/10">
            <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse"></div>
            <span className="text-sm font-black tracking-widest uppercase">System Online</span>
          </div>
          <button onClick={() => fetchStatusData(true)} className="p-4 bg-blue-600 hover:bg-blue-700 rounded-2xl transition-all active:scale-95 shadow-lg shadow-blue-600/20">
            <RefreshCw size={24} className={isRefreshing ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-8 grid grid-cols-12 gap-8 overflow-hidden">
        
        {/* Left Column: Stats & Charts */}
        <div className="col-span-8 flex flex-col gap-8 overflow-hidden">
          
          {/* Top Stats Cards */}
          <div className="grid grid-cols-4 gap-6">
            <div className="bg-slate-900/50 border border-white/10 p-6 rounded-[2.5rem] flex flex-col justify-between h-40 relative overflow-hidden group">
              <Users className="absolute -right-4 -bottom-4 text-white opacity-5 w-24 h-24 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-black text-slate-400 uppercase tracking-widest">전체 접수 인원</span>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-black tracking-tighter">{stats.totalStudents}</span>
                <span className="text-xl font-bold text-slate-400">명</span>
              </div>
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold">
                <ArrowUpRight size={14} /> 12% increase
              </div>
            </div>

            <div className="bg-slate-900/50 border border-white/10 p-6 rounded-[2.5rem] flex flex-col justify-between h-40 relative overflow-hidden group">
              <CheckCircle2 className="absolute -right-4 -bottom-4 text-emerald-500 opacity-5 w-24 h-24 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-black text-emerald-500 uppercase tracking-widest">결제완료 (재원)</span>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-black tracking-tighter text-emerald-400">{stats.activeStudents}</span>
                <span className="text-xl font-bold text-slate-400">명</span>
              </div>
              <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden mt-2">
                <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${(stats.activeStudents / stats.totalStudents) * 100}%` }}></div>
              </div>
            </div>

            <div className="bg-slate-900/50 border border-white/10 p-6 rounded-[2.5rem] flex flex-col justify-between h-40 relative overflow-hidden group">
              <HelpCircle className="absolute -right-4 -bottom-4 text-rose-500 opacity-5 w-24 h-24 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-black text-rose-400 uppercase tracking-widest">미결제 (미등록)</span>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-black tracking-tighter text-rose-400">{stats.unregisteredStudents}</span>
                <span className="text-xl font-bold text-slate-400">명</span>
              </div>
              <div className="flex items-center gap-2 text-rose-400 text-xs font-bold">
                <ArrowDownRight size={14} /> Action Required
              </div>
            </div>

            <div className="bg-slate-900/50 border border-white/10 p-6 rounded-[2.5rem] flex flex-col justify-between h-40 relative overflow-hidden group">
              <XCircle className="absolute -right-4 -bottom-4 text-slate-500 opacity-5 w-24 h-24 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-black text-slate-300 uppercase tracking-widest">취소 및 환불</span>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-black tracking-tighter text-slate-200">{stats.cancelledStudents}</span>
                <span className="text-xl font-bold text-slate-400">명</span>
              </div>
              <div className="text-[10px] font-bold text-slate-400 uppercase">Total Processed</div>
            </div>
          </div>

          {/* Main Chart */}
          <div className="flex-1 bg-slate-900/50 border border-white/10 rounded-[3rem] p-8 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-blue-600/20 rounded-2xl text-blue-400">
                  <BarChart3 size={24} />
                </div>
                <h3 className="text-2xl font-black tracking-tight uppercase">과목별 실시간 등록 현황</h3>
              </div>
              <div className="flex items-center gap-6">
                {courseStats.slice(0, 3).map((s, i) => (
                  <div key={i} className="flex flex-col items-end">
                    <span className="text-[10px] font-black text-slate-300 uppercase">{s.name}</span>
                    <span className="text-lg font-black text-white">{s.students}명</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex-1 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={courseStats} margin={{ top: 40, right: 30, left: 0, bottom: 20 }} barCategoryGap="20%">
                  <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="rgba(255,255,255,0.05)" />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{fill: '#94a3b8', fontSize: 13, fontWeight: 900}} 
                    dy={15}
                  />
                  <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} />
                  <Tooltip 
                    cursor={{fill: 'rgba(255,255,255,0.05)'}} 
                    contentStyle={{ backgroundColor: '#0f172a', borderRadius: '24px', border: '1px solid rgba(255,255,255,0.1)', padding: '16px', color: '#fff' }} 
                    itemStyle={{ color: '#fff' }}
                  />
                  <Bar dataKey="students" radius={[12, 12, 0, 0]}>
                    {courseStats.map((entry, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                    <LabelList dataKey="students" position="top" offset={15} style={{ fill: '#fff', fontSize: 16, fontWeight: '900' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right Column: Pie Chart & Recent Activity */}
        <div className="col-span-4 flex flex-col gap-8 overflow-hidden">
          
          {/* Pie Chart Card */}
          <div className="bg-slate-900/50 border border-white/10 rounded-[3rem] p-6 sm:p-8 flex flex-col h-auto min-h-[350px] lg:h-[45%] relative overflow-hidden">
            <div className="flex items-center gap-3 mb-4 sm:mb-6">
              <PieChartIcon size={20} className="text-emerald-400" />
              <h3 className="text-lg font-black tracking-tight uppercase">등록 비율 분석</h3>
            </div>

            <div className="flex-1 w-full relative min-h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie 
                    data={chartData} 
                    cx="50%" 
                    cy="45%" 
                    innerRadius="60%" 
                    outerRadius="80%" 
                    paddingAngle={8} 
                    dataKey="value"
                  >
                    {chartData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} strokeWidth={0} />)}
                  </Pie>
                  <text x="50%" y="45%" textAnchor="middle" dominantBaseline="middle">
                    <tspan x="50%" dy="-0.2em" fontSize="24" fontWeight="900" fill="#fff">
                      {totalForChart > 0 ? ((stats.activeStudents / totalForChart) * 100).toFixed(0) : 0}%
                    </tspan>
                    <tspan x="50%" dy="1.5em" fontSize="10" fontWeight="bold" fill="#94a3b8" textAnchor="middle">등록 완료율</tspan>
                  </text>
                  <Legend 
                    verticalAlign="bottom" 
                    align="center" 
                    iconType="circle"
                    wrapperStyle={{ paddingTop: '20px', fontSize: '10px', fontWeight: 'bold', color: '#94a3b8' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Recent Activity Card */}
          <div className="flex-1 bg-slate-900/50 border border-white/10 rounded-[3rem] p-8 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <TrendingUp size={20} className="text-blue-400" />
                <h3 className="text-lg font-black tracking-tight uppercase">최근 등록 현황</h3>
              </div>
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Real-time</span>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto custom-scrollbar pr-2">
              {recentRegistrations.map((reg, i) => (
                <div key={i} className="bg-white/5 border border-white/5 p-4 rounded-2xl flex items-center justify-between group hover:bg-white/10 transition-all">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-blue-600/20 flex items-center justify-center text-blue-400 font-black text-sm">
                      {reg.name.charAt(0)}
                    </div>
                    <div>
                      <p className="font-black text-sm group-hover:text-blue-400 transition-colors">{reg.name}</p>
                      <p className="text-[10px] font-bold text-slate-400">{reg.course}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-black text-slate-400">{reg.date}</p>
                    <span className={`text-[9px] font-black px-2 py-0.5 rounded-full uppercase tracking-tighter ${
                      reg.status === '등록' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-blue-500/20 text-blue-400'
                    }`}>
                      {reg.status}
                    </span>
                  </div>
                </div>
              ))}
              {recentRegistrations.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-slate-600 opacity-50">
                  <Users size={40} className="mb-2" />
                  <p className="text-sm font-bold">최근 등록 내역이 없습니다</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Footer Ticker */}
      <div className="h-12 bg-blue-600 flex items-center overflow-hidden whitespace-nowrap">
        <div className="flex animate-[ticker_30s_linear_infinite] items-center gap-12">
          {[...Array(10)].map((_, i) => (
            <div key={i} className="flex items-center gap-4">
              <span className="text-xs font-black uppercase tracking-[0.2em]">Super j Worship ERP Real-time Monitoring System</span>
              <span className="w-2 h-2 rounded-full bg-white/50"></span>
              <span className="text-xs font-black uppercase tracking-[0.2em]">Total Students: {stats.totalStudents}</span>
              <span className="w-2 h-2 rounded-full bg-white/50"></span>
              <span className="text-xs font-black uppercase tracking-[0.2em]">Active: {stats.activeStudents}</span>
              <span className="w-2 h-2 rounded-full bg-white/50"></span>
            </div>
          ))}
        </div>
      </div>

      <style>{`
        @keyframes ticker {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(255,255,255,0.1);
          border-radius: 10px;
        }
      `}</style>
    </div>
  );
};

export default StatusBoard;
