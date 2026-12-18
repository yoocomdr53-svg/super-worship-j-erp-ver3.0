
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { 
  Calendar, 
  ChevronLeft, 
  ChevronRight, 
  UserCheck, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  RefreshCw, 
  Users, 
  BookOpen,
  BarChart3,
  PieChart as PieChartIcon,
  TrendingUp,
  LayoutDashboard,
  ArrowLeft
} from 'lucide-react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell, 
  LabelList, 
  PieChart, 
  Pie, 
  Legend 
} from 'recharts';
import { MOCK_STUDENTS } from '../constants';
import { AttendanceStatus, AttendanceType, AttendanceRecord, Student } from '../types';
import { sheetService } from '../sheetService';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

const AttendanceBoard: React.FC = () => {
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(false);
  const [courses, setCourses] = useState<string[]>([]);

  // Attendance Data
  const [specialAttendance, setSpecialAttendance] = useState<Record<string, AttendanceRecord>>({});
  const [functionalAttendance, setFunctionalAttendance] = useState<Record<string, AttendanceRecord>>({});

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

  const formatTime = (timeStr: string) => {
      if (!timeStr) return "";
      if (timeStr.includes('T') || (timeStr.includes('-') && timeStr.includes(':'))) {
          const date = new Date(timeStr);
          if (!isNaN(date.getTime())) return date.toTimeString().slice(0, 5);
      }
      if (timeStr.includes(':')) return timeStr.slice(0, 5);
      return timeStr;
  };

  const fetchData = useCallback(async (force = false, silent = false) => {
    if (!silent) setLoading(true);
    
    try {
        const isConnected = sheetService.isConnected();
        if (isConnected) {
            const results = await sheetService.fetchMultiple(['Students', 'Special_Attendance', 'Functional_Attendance', 'Classes'], force);
            
            // Process Students
            const studentsResult = results?.Students;
            if (studentsResult && Array.isArray(studentsResult)) {
                const mappedStudents = studentsResult.map((item: any) => ({
                    id: String(getValue(item, ["수강생번호", "id", "ID"]) || ""),
                    name: String(getValue(item, ["성명", "이름", "학생명", "name", "Name"]) || ""),
                    phone: String(getValue(item, ["전화번호", "phone", "Phone", "연락처"]) || ""),
                    course: String(getValue(item, ["수강과목", "course", "Course", "강좌"]) || ""),
                    status: String(getValue(item, ["상태", "status", "Status"]) || "재원") as any,
                    joinDate: String(getValue(item, ["등록일", "joinDate", "JoinDate"]) || ""),
                })).filter((s: any) => s.status === '재원');
                setStudents(mappedStudents);

                const uniqueCourses = Array.from(new Set(mappedStudents.map(s => s.course).filter(Boolean)));
                setCourses(uniqueCourses);
            }

            // Process Special Attendance
            const specialResult = results?.Special_Attendance;
            const specialMap: Record<string, AttendanceRecord> = {};
            if (specialResult && Array.isArray(specialResult)) {
                specialResult.forEach((item: any) => {
                    const itemDate = normalizeDate(String(getValue(item, ["날짜", "date", "Date"]) || ""));
                    if (itemDate === date) {
                        const studentId = String(getValue(item, ["수강생번호", "studentId", "StudentId"]) || "");
                        const rawStatus = String(getValue(item, ["상태", "status", "Status"]) || "결석");
                        let statusEnum = AttendanceStatus.ABSENT;
                        if (rawStatus === '출석' || rawStatus === 'PRESENT') statusEnum = AttendanceStatus.PRESENT;
                        else if (rawStatus === '지각' || rawStatus === 'LATE') statusEnum = AttendanceStatus.LATE;
                        else if (rawStatus === '공결' || rawStatus === 'EXCUSED') statusEnum = AttendanceStatus.EXCUSED;

                        specialMap[studentId] = {
                            id: String(getValue(item, ["ID", "id"]) || ""),
                            studentId,
                            studentName: String(getValue(item, ["성명", "studentName", "StudentName"]) || ""),
                            date: itemDate,
                            type: AttendanceType.SPECIAL,
                            status: statusEnum,
                            checkInTime: formatTime(String(getValue(item, ["입실시간", "checkInTime", "CheckInTime"]) || ""))
                        };
                    }
                });
            }
            setSpecialAttendance(specialMap);

            // Process Functional Attendance
            const functionalResult = results?.Functional_Attendance;
            const functionalMap: Record<string, AttendanceRecord> = {};
            if (functionalResult && Array.isArray(functionalResult)) {
                functionalResult.forEach((item: any) => {
                    const itemDate = normalizeDate(String(getValue(item, ["날짜", "date", "Date"]) || ""));
                    if (itemDate === date) {
                        const studentId = String(getValue(item, ["수강생번호", "studentId", "StudentId"]) || "");
                        const rawStatus = String(getValue(item, ["상태", "status", "Status"]) || "결석");
                        let statusEnum = AttendanceStatus.ABSENT;
                        if (rawStatus === '출석' || rawStatus === 'PRESENT') statusEnum = AttendanceStatus.PRESENT;
                        else if (rawStatus === '지각' || rawStatus === 'LATE') statusEnum = AttendanceStatus.LATE;
                        else if (rawStatus === '공결' || rawStatus === 'EXCUSED') statusEnum = AttendanceStatus.EXCUSED;

                        functionalMap[studentId] = {
                            id: String(getValue(item, ["ID", "id"]) || ""),
                            studentId,
                            studentName: String(getValue(item, ["성명", "studentName", "StudentName"]) || ""),
                            date: itemDate,
                            type: AttendanceType.FUNCTIONAL,
                            status: statusEnum,
                            checkInTime: formatTime(String(getValue(item, ["입실시간", "checkInTime", "CheckInTime"]) || ""))
                        };
                    }
                });
            }
            setFunctionalAttendance(functionalMap);

        } else {
            setStudents(MOCK_STUDENTS);
            setCourses(Array.from(new Set(MOCK_STUDENTS.map(s => s.course).filter(Boolean))));
        }
    } catch (e) {
        console.error(e);
    } finally {
        if (!silent) setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useAutoRefresh(fetchData, ['Students', 'Special_Attendance', 'Functional_Attendance']);

  // Calculate stats per course
  const courseStats = useMemo(() => {
    const stats: Record<string, { total: number, special: number, functional: number }> = {};
    
    courses.forEach(course => {
      stats[course] = { total: 0, special: 0, functional: 0 };
    });

    students.forEach(student => {
      const course = student.course || '미지정';
      if (!stats[course]) {
        stats[course] = { total: 0, special: 0, functional: 0 };
      }
      stats[course].total++;
      
      if (specialAttendance[student.id]?.status === AttendanceStatus.PRESENT || 
          specialAttendance[student.id]?.status === AttendanceStatus.LATE) {
        stats[course].special++;
      }
      
      if (functionalAttendance[student.id]?.status === AttendanceStatus.PRESENT || 
          functionalAttendance[student.id]?.status === AttendanceStatus.LATE) {
        stats[course].functional++;
      }
    });

    return Object.entries(stats).map(([name, data]) => ({
      name,
      ...data,
      specialRate: Math.round((data.special / (data.total || 1)) * 100),
      functionalRate: Math.round((data.functional / (data.total || 1)) * 100)
    })).sort((a, b) => b.total - a.total);
  }, [courses, students, specialAttendance, functionalAttendance]);

  const totalStats = useMemo(() => {
    const total = students.length;
    const special = Object.values(specialAttendance).filter(a => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.LATE).length;
    const functional = Object.values(functionalAttendance).filter(a => a.status === AttendanceStatus.PRESENT || a.status === AttendanceStatus.LATE).length;
    
    return {
      total,
      special,
      functional,
      specialRate: Math.round((special / (total || 1)) * 100),
      functionalRate: Math.round((functional / (total || 1)) * 100)
    };
  }, [students, specialAttendance, functionalAttendance]);

  const COLORS = ['#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#06b6d4', '#ec4899'];

  const functionalPieData = [
    { name: '기능출석', value: totalStats.functional, color: '#10b981' },
    { name: '미출석', value: Math.max(0, totalStats.total - totalStats.functional), color: '#334155' }
  ];

  const specialPieData = [
    { name: '스폐셜출석', value: totalStats.special, color: '#6366f1' },
    { name: '미출석', value: Math.max(0, totalStats.total - totalStats.special), color: '#334155' }
  ];

  const getStatusBadge = (status?: AttendanceStatus) => {
    if (!status) return <span className="text-slate-500">-</span>;
    
    switch (status) {
      case AttendanceStatus.PRESENT:
        return <span className="px-2 py-1 bg-emerald-500/20 text-emerald-400 rounded-md text-[10px] font-black flex items-center gap-1 w-fit uppercase tracking-tighter"><CheckCircle2 size={10} /> 출석</span>;
      case AttendanceStatus.LATE:
        return <span className="px-2 py-1 bg-amber-500/20 text-amber-400 rounded-md text-[10px] font-black flex items-center gap-1 w-fit uppercase tracking-tighter"><Clock size={10} /> 지각</span>;
      case AttendanceStatus.ABSENT:
        return <span className="px-2 py-1 bg-rose-500/20 text-rose-400 rounded-md text-[10px] font-black flex items-center gap-1 w-fit uppercase tracking-tighter"><AlertCircle size={10} /> 결석</span>;
      case AttendanceStatus.EXCUSED:
        return <span className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded-md text-[10px] font-black flex items-center gap-1 w-fit uppercase tracking-tighter"><UserCheck size={10} /> 공결</span>;
      default:
        return <span className="text-slate-500">-</span>;
    }
  };

  const changeDate = (days: number) => {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    setDate(d.toISOString().split('T')[0]);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      {/* Header Section */}
      <div className="p-8 flex items-center justify-between border-b border-white/10 bg-slate-900/50 backdrop-blur-md">
        <div className="flex items-center gap-6">
          <button 
            onClick={() => window.close()} 
            className="p-4 hover:bg-white/10 rounded-[2rem] text-slate-400 transition-all hover:text-white group border border-white/5"
            title="닫기"
          >
            <ArrowLeft size={32} className="group-hover:-translate-x-1 transition-transform" />
          </button>
          <div className="h-16 w-[1px] bg-white/10 mx-2"></div>
          <div className="bg-blue-600 p-4 rounded-[2rem] shadow-2xl shadow-blue-500/20">
            <LayoutDashboard size={40} className="text-white" />
          </div>
          <div>
            <h1 className="text-4xl font-black tracking-tighter uppercase">Attendance <span className="text-blue-500">Live Board</span></h1>
            <div className="flex items-center gap-4 mt-2">
              <div className="flex items-center gap-2 text-slate-400 font-bold text-sm">
                <Clock size={16} className="text-blue-400" />
                {new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </div>
              <div className="flex items-center gap-2 text-slate-400 font-bold text-sm">
                <Calendar size={16} className="text-blue-400" />
                {date}
              </div>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3 bg-white/5 p-2 rounded-2xl border border-white/10">
            <button onClick={() => changeDate(-1)} className="p-2 hover:bg-white/10 rounded-xl transition-all text-slate-400">
              <ChevronLeft size={24} />
            </button>
            <div className="px-4 font-black text-xl tracking-tighter text-white">
              {date}
            </div>
            <button onClick={() => changeDate(1)} className="p-2 hover:bg-white/10 rounded-xl transition-all text-slate-400">
              <ChevronRight size={24} />
            </button>
          </div>
          <button 
            onClick={() => fetchData(true)}
            className="p-4 bg-blue-600 hover:bg-blue-700 rounded-2xl transition-all active:scale-95 shadow-lg shadow-blue-600/20"
            title="새로고침"
          >
            <RefreshCw size={24} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 p-8 grid grid-cols-12 gap-8 overflow-hidden">
        
        {/* Left Column: Stats & Charts */}
        <div className="col-span-12 lg:col-span-8 flex flex-col gap-8 overflow-hidden">
          
          {/* Top Stats Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-slate-900/50 border border-white/10 p-6 rounded-[2.5rem] flex flex-col justify-between h-40 relative overflow-hidden group">
              <Users className="absolute -right-4 -bottom-4 text-white opacity-5 w-24 h-24 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-black text-slate-400 uppercase tracking-widest">전체 수강생</span>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-black tracking-tighter">{totalStats.total}</span>
                <span className="text-xl font-bold text-slate-400">명</span>
              </div>
              <div className="flex items-center gap-2 text-blue-400 text-xs font-bold">
                <TrendingUp size={14} /> Active Students
              </div>
            </div>

            <div className="bg-slate-900/50 border border-white/10 p-6 rounded-[2.5rem] flex flex-col justify-between h-40 relative overflow-hidden group">
              <CheckCircle2 className="absolute -right-4 -bottom-4 text-emerald-500 opacity-5 w-24 h-24 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-black text-emerald-500 uppercase tracking-widest">기능출석 현황</span>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-black tracking-tighter text-emerald-400">{totalStats.functional}</span>
                <span className="text-xl font-bold text-slate-400">명</span>
              </div>
              <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden mt-2">
                <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${totalStats.functionalRate}%` }}></div>
              </div>
            </div>

            <div className="bg-slate-900/50 border border-white/10 p-6 rounded-[2.5rem] flex flex-col justify-between h-40 relative overflow-hidden group">
              <UserCheck className="absolute -right-4 -bottom-4 text-indigo-500 opacity-5 w-24 h-24 group-hover:scale-110 transition-transform" />
              <span className="text-xs font-black text-indigo-400 uppercase tracking-widest">스폐셜출석 현황</span>
              <div className="flex items-baseline gap-2">
                <span className="text-5xl font-black tracking-tighter text-indigo-400">{totalStats.special}</span>
                <span className="text-xl font-bold text-slate-400">명</span>
              </div>
              <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden mt-2">
                <div className="bg-indigo-500 h-full rounded-full" style={{ width: `${totalStats.specialRate}%` }}></div>
              </div>
            </div>
          </div>

          {/* Bar Chart: Course-wise Attendance */}
          <div className="flex-1 bg-slate-900/50 border border-white/10 rounded-[3rem] p-8 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between mb-8">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-blue-600/20 rounded-2xl text-blue-400">
                  <BarChart3 size={24} />
                </div>
                <h3 className="text-2xl font-black tracking-tight uppercase">과목별 실시간 출석 현황</h3>
              </div>
            </div>

            <div className="flex-1 w-full min-h-[400px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={courseStats} margin={{ top: 40, right: 30, left: 0, bottom: 20 }} barCategoryGap="20%">
                  <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="rgba(255,255,255,0.05)" />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{fill: '#94a3b8', fontSize: 12, fontWeight: 900}} 
                    dy={15}
                  />
                  <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} />
                  <Tooltip 
                    cursor={{fill: 'rgba(255,255,255,0.05)'}} 
                    contentStyle={{ backgroundColor: '#0f172a', borderRadius: '24px', border: '1px solid rgba(255,255,255,0.1)', padding: '16px', color: '#fff' }} 
                    itemStyle={{ color: '#fff' }}
                  />
                  <Bar dataKey="functional" name="기능출석" radius={[8, 8, 0, 0]} fill="#10b981">
                    <LabelList dataKey="functional" position="top" offset={15} style={{ fill: '#10b981', fontSize: 12, fontWeight: '900' }} />
                  </Bar>
                  <Bar dataKey="special" name="스폐셜출석" radius={[8, 8, 0, 0]} fill="#6366f1">
                    <LabelList dataKey="special" position="top" offset={15} style={{ fill: '#6366f1', fontSize: 12, fontWeight: '900' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Right Column: Pie Charts */}
        <div className="col-span-12 lg:col-span-4 flex flex-col gap-6 overflow-hidden">
          
          {/* Functional Attendance Rate Card */}
          <div className="flex-1 bg-slate-900/60 border border-white/10 rounded-[2.5rem] p-6 flex flex-col relative overflow-hidden min-h-[280px] shadow-2xl">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2.5 bg-emerald-500/20 rounded-2xl text-emerald-400 shadow-inner">
                <PieChartIcon size={22} />
              </div>
              <h3 className="text-xl font-black tracking-tight uppercase text-white/90">기능출석률</h3>
            </div>

            <div className="flex-1 w-full flex items-center justify-between gap-4">
              <div className="w-[55%] h-full min-h-[180px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie 
                      data={functionalPieData} 
                      cx="50%" 
                      cy="50%" 
                      innerRadius="65%" 
                      outerRadius="90%" 
                      paddingAngle={6} 
                      dataKey="value"
                      stroke="none"
                    >
                      {functionalPieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#0f172a', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', color: '#fff' }}
                      itemStyle={{ color: '#fff', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-[45%] flex flex-col items-start justify-center border-l border-white/5 pl-6">
                <div className="flex flex-col">
                  <span className="text-6xl font-black text-emerald-400 tracking-tighter leading-none">
                    {totalStats.functionalRate}<span className="text-2xl ml-1">%</span>
                  </span>
                  <div className="mt-3 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                    <span className="text-xs font-black text-slate-300 uppercase tracking-[0.2em]">Functional</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Special Attendance Rate Card */}
          <div className="flex-1 bg-slate-900/60 border border-white/10 rounded-[2.5rem] p-6 flex flex-col relative overflow-hidden min-h-[280px] shadow-2xl">
            <div className="flex items-center gap-3 mb-6">
              <div className="p-2.5 bg-indigo-500/20 rounded-2xl text-indigo-400 shadow-inner">
                <PieChartIcon size={22} />
              </div>
              <h3 className="text-xl font-black tracking-tight uppercase text-white/90">스폐셜출석률</h3>
            </div>

            <div className="flex-1 w-full flex items-center justify-between gap-4">
              <div className="w-[55%] h-full min-h-[180px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie 
                      data={specialPieData} 
                      cx="50%" 
                      cy="50%" 
                      innerRadius="65%" 
                      outerRadius="90%" 
                      paddingAngle={6} 
                      dataKey="value"
                      stroke="none"
                    >
                      {specialPieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#0f172a', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', color: '#fff' }}
                      itemStyle={{ color: '#fff', fontSize: '12px' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="w-[45%] flex flex-col items-start justify-center border-l border-white/5 pl-6">
                <div className="flex flex-col">
                  <span className="text-6xl font-black text-indigo-400 tracking-tighter leading-none">
                    {totalStats.specialRate}<span className="text-2xl ml-1">%</span>
                  </span>
                  <div className="mt-3 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-indigo-500"></div>
                    <span className="text-xs font-black text-slate-300 uppercase tracking-[0.2em]">Special</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Ticker */}
      <div className="h-12 bg-blue-600 flex items-center overflow-hidden whitespace-nowrap">
        <div className="flex animate-[ticker_30s_linear_infinite] items-center gap-12">
          {[...Array(10)].map((_, i) => (
            <div key={i} className="flex items-center gap-4">
              <span className="text-xs font-black uppercase tracking-[0.2em]">Super j Worship ERP Attendance Monitoring System</span>
              <span className="w-2 h-2 rounded-full bg-white/50"></span>
              <span className="text-xs font-black uppercase tracking-[0.2em]">Date: {date}</span>
              <span className="w-2 h-2 rounded-full bg-white/50"></span>
              <span className="text-xs font-black uppercase tracking-[0.2em]">Total: {totalStats.total}</span>
              <span className="w-2 h-2 rounded-full bg-white/50"></span>
              <span className="text-xs font-black uppercase tracking-[0.2em]">Functional Rate: {totalStats.functionalRate}%</span>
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

export default AttendanceBoard;
