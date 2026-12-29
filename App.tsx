
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Routes, Route, Link, useLocation, Navigate, useNavigate } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Users, 
  UserPlus, 
  CalendarCheck, 
  BookOpen, 
  Settings as SettingsIcon, 
  MessageSquare, 
  Menu,
  X,
  ClipboardCheck,
  CreditCard,
  FileBarChart,
  Database,
  ScanBarcode,
  Camera,
  IdCard,
  Landmark,
  LogOut,
  Shield,
  User as UserIcon,
  Lock,
  FileSignature,
  ArrowUpRight,
  Image as ImageIcon,
  CheckCircle2,
  Bell,
  ChevronLeft
} from 'lucide-react';

import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import Leads from './pages/Leads';
import Calendar from './pages/Calendar';
import Classes from './pages/Classes';
import Chat from './pages/Chat';
import Attendance from './pages/Attendance';
import KeypadAttendance from './pages/KeypadAttendance';
import UpdateNotifier from './components/UpdateNotifier';
import Payments from './pages/Payments';
import Registrations from './pages/Registrations';
import Admissions from './pages/Admissions';
import Invoices from './pages/Invoices';
import Settings from './pages/Settings';
import BarcodeManagement from './pages/BarcodeManagement';
import BadgeManagement from './pages/BadgeManagement';
import Expenditures from './pages/Expenditures';
import Login from './pages/Login'; 
import AccountManagement from './pages/AccountManagement';
import Approvals from './pages/Approvals'; // [New]
import StatusBoard from './pages/StatusBoard'; // [New]
import AttendanceBoard from './pages/AttendanceBoard';
import RegistrationScanner from './pages/RegistrationScanner';
import PhotoCaptureWindow from './pages/PhotoCaptureWindow';
import Notices from './pages/Notices';
import { GlobalNotifier } from './components/GlobalNotifier';
import MobileBottomNav from './components/MobileBottomNav';
import { InstallPWA } from './components/InstallPWA';
import InAppBrowserOverlay from './components/InAppBrowserOverlay';
import { clearToken, getToken, sheetService } from './sheetService';
import { notifyTelegram } from './telegramNotify';
import { reportOnLogin, scheduleFirstReport } from './unregisteredReport';
import { User, MenuPermission } from './types'; 
import { EDU_APPLICATION_URL, MENU_ITEMS } from './constants';

// 30분 자동 로그아웃 (기본값, 밀리초 단위)
const DEFAULT_INACTIVITY_LIMIT = 30 * 60 * 1000;

const SidebarItem: React.FC<{ item: any, active: boolean }> = ({ item, active }) => {
  const Icon = item.icon;
  const isExternalBoard = item.id === 'status_board' || item.id === 'attendance_board' || item.id === 'photo_capture';
  
  const openExternalBoard = (e: React.MouseEvent) => {
    e.preventDefault();
    const width = window.screen.width * 0.9;
    const height = window.screen.height * 0.9;
    const left = (window.screen.width - width) / 2;
    const top = (window.screen.height - height) / 2;
    window.open(
      `#${item.path}`,
      item.id,
      `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes,status=no,location=no,toolbar=no,menubar=no`
    );
  };

  if (isExternalBoard) {
    return (
      <button 
        onClick={openExternalBoard}
        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 text-slate-500 hover:bg-slate-100`}
        title="새 창에서 열기 (이동 가능)"
      >
        <Icon size={20} />
        <span className="font-medium flex-1 text-left">{item.label}</span>
        <ArrowUpRight size={16} className="text-slate-400" />
      </button>
    );
  }

  if (item.externalLink) {
    return (
      <a 
        href={item.path}
        target="_blank"
        rel="noopener noreferrer"
        className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 text-slate-500 hover:bg-slate-100`}
      >
        <Icon size={20} />
        <span className="font-medium flex-1 text-left">{item.label}</span>
        <ArrowUpRight size={16} className="text-slate-400" />
      </a>
    );
  }

  return (
    <Link 
      to={item.path} 
      className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
        active 
          ? 'bg-blue-600 text-white shadow-lg shadow-blue-200' 
          : 'text-slate-500 hover:bg-slate-100'
      }`}
    >
      <Icon size={20} />
      <span className="font-medium">{item.label}</span>
    </Link>
  );
};

const Layout = ({ children, user, onLogout, permissions }: { children?: React.ReactNode, user: User | null, onLogout: () => void, permissions: MenuPermission[] }) => {
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth >= 1024);
  const [dbConnected, setDbConnected] = useState(false);
  const location = useLocation();

  const updateConnectionStatus = () => {
    setDbConnected(sheetService.isConnected());
  };

  useEffect(() => {
    updateConnectionStatus();
    window.addEventListener('db-connection-update', updateConnectionStatus);
    window.addEventListener('storage', updateConnectionStatus);
    return () => {
        window.removeEventListener('db-connection-update', updateConnectionStatus);
        window.removeEventListener('storage', updateConnectionStatus);
    };
  }, []);

  useEffect(() => {
    updateConnectionStatus();
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, [location.pathname]);

  const getFilteredMenu = () => {
    if (!user) return [];
    const userId = user.email; // email is mapped to ID
    const userRole = user.role;
    return MENU_ITEMS.filter(item => {
      if (item.id === 'dashboard') return true; // 대시보드는 항상 표시
      
      const dynamicPerm = permissions.find(p => p.menuId === item.id);
      if (dynamicPerm) {
        if (userRole === 'SuperAdmin') return true; // SuperAdmin always has access
        return dynamicPerm.allowedUserIds.includes(userId);
      }
      return item.defaultRoles.includes(userRole);
    });
  };

  const filteredMenu = getFilteredMenu();
  const categories = Array.from(new Set(filteredMenu.map(m => m.category)));

  const isBoardRoute = location.pathname.startsWith('/status-board') || 
                       location.pathname.startsWith('/attendance-board') || 
                       location.pathname.startsWith('/keypad-attendance') || 
                       location.pathname.startsWith('/photo-capture-window');

  return (
    <div className="flex h-[100dvh] bg-slate-50 overflow-hidden pt-[env(safe-area-inset-top)]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && !isBoardRoute && (
        <div 
          className="fixed inset-0 bg-black/50 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {!isBoardRoute && (
        <aside className={`
          fixed lg:static inset-y-0 left-0 z-30
          ${sidebarOpen ? 'translate-x-0 w-64' : '-translate-x-full lg:translate-x-0 lg:w-0'} 
          bg-white border-r border-slate-200 transition-all duration-300 overflow-hidden flex flex-col shrink-0 shadow-xl lg:shadow-none no-print
        `}>
          <div className="p-6 pt-[max(1.5rem,env(safe-area-inset-top))] flex flex-col h-full">
              <div className="flex items-center gap-3 mb-8 w-full overflow-hidden">
                <div className="bg-blue-600 p-2 rounded-lg text-white shrink-0">
                  <BookOpen size={24} />
                </div>
                <h1 className="text-lg font-bold text-slate-800 tracking-tighter whitespace-nowrap overflow-hidden text-ellipsis flex-1">Super j Worship ERP Ver3.0</h1>
                <button onClick={() => setSidebarOpen(false)} className="ml-auto lg:hidden text-slate-400 shrink-0">
                    <X size={20} />
                </button>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl mb-6 flex flex-col gap-3 border border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold shadow-sm shrink-0">
                    <UserIcon size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-slate-800 truncate">{user?.name || 'Guest'}</p>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className={`w-2 h-2 rounded-full ${user?.role === 'Admin' ? 'bg-rose-500' : 'bg-emerald-500'}`}></span>
                      <p className="text-[10px] text-slate-500 font-bold truncate">{user?.role || 'Guest'} | {user?.department || '-'}</p>
                    </div>
                  </div>
                </div>
                <button 
                  onClick={onLogout} 
                  className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-white border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-100 hover:bg-rose-50 transition-all duration-200 font-bold text-xs shadow-sm mt-1"
                >
                  <LogOut size={14} /> 로그아웃
                </button>
              </div>

            <nav className="flex-1 space-y-6 overflow-y-auto pr-1 select-none custom-scrollbar pb-6">
              {categories.map(cat => (
                <div key={cat}>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 px-4">{cat}</p>
                  <div className="space-y-1">
                    {filteredMenu.filter(m => m.category === cat).map(item => (
                      <SidebarItem 
                        key={item.id}
                        item={item}
                        active={location.pathname === item.path} 
                      />
                    ))}
                  </div>
                </div>
              ))}
            </nav>
          </div>
        </aside>
      )}

      <main className="flex-1 flex flex-col min-w-0 w-full h-full">
        {!isBoardRoute && (
          <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 lg:px-8 shrink-0 no-print">
            <div className="flex items-center gap-2 sm:gap-4">
              <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-500 transition-colors">
                <Menu size={20} />
              </button>
              
              {location.pathname !== '/' && (
                <button 
                  onClick={() => window.history.back()} 
                  className="flex items-center gap-1 p-2 pl-1 pr-2 bg-slate-50 hover:bg-slate-100 rounded-lg text-slate-600 transition-all border border-slate-200 shadow-sm"
                  title="이전 페이지로 이동"
                >
                  <ChevronLeft size={20} />
                  <span className="text-xs font-bold sm:inline">이전</span>
                </button>
              )}

              <div className="h-4 w-[1px] bg-slate-200 mx-1 hidden sm:block"></div>
              <h2 className="font-semibold text-slate-800 truncate max-w-[120px] sm:max-w-none">
                {MENU_ITEMS.find(m => m.path === location.pathname)?.label || 'Super j Worship ERP'}
              </h2>
            </div>
            
            <div className="flex items-center gap-3">
              <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                dbConnected ? 'bg-blue-50 text-blue-600 border border-blue-100' : 'bg-slate-100 text-slate-400'
              }`}>
                <Database size={14} />
                <span className="hidden sm:inline">{dbConnected ? '서버와 연결 성공' : 'Local Mode'}</span>
                <span className="sm:hidden">{dbConnected ? '연결 성공' : 'Local'}</span>
              </div>
            </div>
          </header>
        )}

        <section className={`flex-1 overflow-y-auto custom-scrollbar ${isBoardRoute ? 'p-0' : 'p-4 lg:p-8 pb-24 lg:pb-8'}`}>
          {children}
        </section>
        {!isBoardRoute && user && <MobileBottomNav />}
      </main>
    </div>
  );
};

/** ProtectedRoute 와 같은 규칙 */
const canUse = (menuId: string, user: User | null, permissions: MenuPermission[]) => {
  if (!user) return false;
  const p = permissions.find((x) => x.menuId === menuId);
  return p ? user.role === 'SuperAdmin' || p.allowedUserIds.includes(user.email) : !!MENU_ITEMS.find((m) => m.id === menuId)?.defaultRoles.includes(user.role);
};

const ProtectedRoute: React.FC<{ children: React.ReactNode, menuId: string, user: User | null, permissions: MenuPermission[] }> = ({ children, menuId, user, permissions }) => {
  const isExternalBoard = menuId === 'photo_capture_window' || menuId === 'status_board' || menuId === 'attendance_board';
  
  // Allowing external boards for non-logged in users (e.g. monitors)
  if (!user) {
      if (isExternalBoard) return <>{children}</>;
      return null;
  }
  
  const userId = user.email;
  const userRole = user.role;
  const dynamicPerm = permissions.find(p => p.menuId === menuId);
  
  let isAllowed = false;
  if (menuId === 'dashboard') {
      isAllowed = true;
  } else if (dynamicPerm) {
      isAllowed = userRole === 'SuperAdmin' || dynamicPerm.allowedUserIds.includes(userId);
  } else {
      const defaultRule = MENU_ITEMS.find(m => m.id === menuId);
      isAllowed = defaultRule ? defaultRule.defaultRoles.includes(userRole) : true;
  }

  if (!isAllowed) {
      return (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 p-8 text-center bg-white rounded-3xl">
              <Shield size={64} className="mb-4 text-slate-200" />
              <h3 className="text-xl font-bold text-slate-600 italic">Access Denied</h3>
              <p className="text-sm mt-2 text-slate-400">이 메뉴에 접근할 수 있는 권한이 없습니다.</p>
          </div>
      );
  }
  return <>{children}</>;
};

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [permissions, setPermissions] = useState<MenuPermission[]>([]);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [logoutReason, setLogoutReason] = useState<string>('');
  const location = useLocation();
  const navigate = useNavigate();
  
  // [New] Activity Timer Ref
  const lastActivityRef = useRef<number>(Date.now());

  const handleInactivityLogout = () => {
    handleLogout('inactivity');
  };

  // 초기 로딩 시 사용자 정보 체크
  useEffect(() => {
    const initApp = async () => {
        // Safety timeout: Ensure loading screen eventually disappears (max 8 seconds)
        const safetyTimeout = setTimeout(() => {
            if (loadingAuth) {
                console.warn("[Auth] Initialization safety timeout triggered");
                setLoadingAuth(false);
            }
        }, 8000);

        try {
            const storedUser = localStorage.getItem('EDUPRO_USER');
            if (storedUser && !getToken()) {
                // 보안 강화 이전에 로그인한 기기는 한 번 다시 로그인
                localStorage.removeItem('EDUPRO_USER');
                setLogoutReason('expired');
            } else if (storedUser) {
                try {
                    const parsedUser = JSON.parse(storedUser);
                    setUser(parsedUser);
                    lastActivityRef.current = Date.now();
                    
                    // 권한 정보 가져오기 (타임아웃 적용 - 3초)
                    // 네트워크가 느려도 앱 진입은 가능하게 함
                    const permPromise = fetchPermissions();
                    const timeoutPromise = new Promise(resolve => setTimeout(resolve, 3000));
                    
                    await Promise.race([permPromise, timeoutPromise]);
                } catch (parseError) {
                    console.error("User data parse error", parseError);
                    localStorage.removeItem('EDUPRO_USER');
                    setUser(null);
                }
            }
        } catch (err) {
            console.error("App initialization error", err);
        } finally {
            clearTimeout(safetyTimeout);
            setLoadingAuth(false);
        }
    };
    
    initApp();
  }, []);

  // 미등록 현황 텔레그램 자동 전송: 처음 한 번은 5분 뒤 (이후에는 handleLogin 에서 로그인할 때마다)
  const isLoggedIn = !!user;
  useEffect(() => {
    if (!isLoggedIn) return;
    return scheduleFirstReport();
  }, [isLoggedIn]);

  // [New] Inactivity Check Logic
  useEffect(() => {
    if (!user) return; // Only run if logged in

    const getLimitMs = () => {
        try {
            const storedLimit = localStorage.getItem('EDU_PRO_AUTO_LOGOUT');
            const limitMinutes = storedLimit ? parseInt(storedLimit) : 30;
            const validMinutes = isNaN(limitMinutes) ? 30 : limitMinutes;
            return { ms: validMinutes * 60 * 1000, mins: validMinutes };
        } catch (e) {
            return { ms: 30 * 60 * 1000, mins: 30 };
        }
    };

    const checkInactivity = () => {
        const now = Date.now();
        const { ms } = getLimitMs();
        
        if (now - lastActivityRef.current >= ms) {
            console.log(`[Inactivity] Logout triggered. Last activity: ${new Date(lastActivityRef.current).toLocaleTimeString()}, Limit: ${ms/60000}m`);
            handleInactivityLogout();
        }
    };

    const resetTimer = () => {
        lastActivityRef.current = Date.now();
    };

    // Events to track activity - broaden for better coverage
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart', 'mousedown', 'wheel', 'auto-logout-update'];
    events.forEach(event => window.addEventListener(event, resetTimer, { passive: true }));
    
    // Check every 10 seconds
    const intervalId = setInterval(checkInactivity, 10000); 

    // Initial reset on effect run (login/mount)
    resetTimer();

    return () => {
        events.forEach(event => window.removeEventListener(event, resetTimer));
        clearInterval(intervalId);
    };
  }, [user]);

  // [Removed Session Validity Check] - Was causing unexpected logouts during active use

  const fetchPermissions = async () => {
    if (sheetService.isConnected()) {
        try {
            const permData = await sheetService.fetchTable<any>('Menu_Permissions');
            if (permData && Array.isArray(permData)) {
                const mapped: MenuPermission[] = permData.map((p: any) => ({
                    menuId: String(p['메뉴ID'] || p.menuId),
                    menuName: String(p['메뉴명'] || p.menuName),
                    allowedUserIds: String(p['접근가능아이디'] || p['접근가능레벨'] || p.allowedRoles || p.allowedUserIds || '').split(',').map(r => r.trim()).filter(Boolean)
                }));
                setPermissions(mapped);
            }
        } catch (e) {
            console.error("Failed to fetch permissions", e);
        }
    }
    // setLoadingAuth(false); // Handled by initApp
  };

  const handleLogin = (userInfo: User) => {
    localStorage.setItem('EDUPRO_USER', JSON.stringify(userInfo));
    setUser(userInfo);
    setLogoutReason(''); // Clear reason on login
    reportOnLogin();
    lastActivityRef.current = Date.now(); // Reset timer on login
    fetchPermissions();
    
    // Use hard redirect for major state changes to ensure clean slate
    if (!isBoardRoute) window.location.replace('#/');
  };

  const handleLogout = (reason: any = '') => {
    let localUser = user;
    if (!localUser) {
        try {
            const stored = localStorage.getItem('EDUPRO_USER');
            if (stored) localUser = JSON.parse(stored);
        } catch (e) {}
    }
    
    // Record logout time and calculate session duration in background if connected
    // Skip server update if we were kicked out by another device to avoid overwriting their session
    const isKickedOut = typeof reason === 'string' && (reason.includes('다른 기기에서 로그인') || reason === 'duplicate');
    
    if (localUser && sheetService.isConnected() && !isKickedOut) {
        const now = new Date();
        const nowStr = now.toLocaleString('ko-KR');
        
        const idKey = localUser.idKey || "아이디";
        const sessionTimeKey = localUser.sessionTimeKey || "접속시간";
        const lastLogoutKey = localUser.lastLogoutKey || "마지막접속아웃";
        const statusKey = localUser.statusKey || "접속상태";
        const currentStatusKey = localUser.currentStatusKey || "접속현황";
        
        const logoutPayload: any = {
            [idKey]: localUser.email,
            [lastLogoutKey]: nowStr,
            [statusKey]: "미접속",
            [currentStatusKey]: ""
        };

        // Calculate session duration
        if (localUser.loginTime) {
            const sessionSeconds = Math.floor((Date.now() - localUser.loginTime) / 1000);
            
            const format = (totalSecs: number): string => {
                const hours = Math.floor(totalSecs / 3600);
                const mins = Math.floor((totalSecs % 3600) / 60);
                const secs = totalSecs % 60;
                if (hours > 0) return `${hours}시간 ${mins}분 ${secs}초`;
                if (mins > 0) return `${mins}분 ${secs}초`;
                return `${secs}초`;
            };

            logoutPayload[sessionTimeKey] = format(sessionSeconds);
        }

        sheetService.sendAction('User_Master', 'update', logoutPayload).catch(e => {
            console.warn("Logout time update failed:", e);
        });

        notifyTelegram('notify-logout', {
            name: localUser.name || localUser.email,
            department: localUser.department || '-',
            role: localUser.role || 'User',
            reason: typeof reason === 'string' && reason ? reason : undefined
        });
    }

    if (reason === 'inactivity' && localUser) {
        localStorage.setItem('EDUPRO_AUTO_LOGOUT_USER', localUser.email);
    }

    // Reset states
    localStorage.removeItem('EDUPRO_USER');
    clearToken();
    sheetService.clearLocalData();
    setUser(null);
    setPermissions([]);
    if (reason && typeof reason === 'string') setLogoutReason(reason);
    
    // Redirect to login (main path) if not purely a background board
    if (!isBoardRoute) {
        window.location.replace('#/');
    }
  };

  const isBoardRoute = useMemo(() => {
    return location.pathname.startsWith('/status-board') || 
           location.pathname.startsWith('/attendance-board') || 
           location.pathname.startsWith('/photo-capture-window');
  }, [location.pathname]);

  // 출입증이 만료되었거나 계정이 정지되면 로그인 화면으로
  useEffect(() => {
    const onExpired = () => {
      localStorage.removeItem('EDUPRO_USER');
      sheetService.clearLocalData();
      setUser(null);
      setPermissions([]);
      setLogoutReason('expired');
    };
    window.addEventListener('session-expired', onExpired);
    return () => window.removeEventListener('session-expired', onExpired);
  }, []);

  // 예전 수강신청 링크(#/apply)는 홈페이지의 수강신청서로 연결
  const isOldApplyLink = location.pathname.startsWith('/apply');
  useEffect(() => {
    if (isOldApplyLink) window.location.replace(EDU_APPLICATION_URL);
  }, [isOldApplyLink]);
  if (isOldApplyLink) return null;

  // 인증 로딩 화면
  if (loadingAuth) {
      return (
        <div key="loading-screen" className="h-screen w-screen flex flex-col items-center justify-center bg-[#f8fafc]">
            <div className="relative">
                <div className="animate-spin rounded-full h-16 w-16 border-4 border-blue-100 border-t-blue-600"></div>
                <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-2 h-2 bg-blue-600 rounded-full animate-ping"></div>
                </div>
            </div>
            <div className="mt-8 flex flex-col items-center gap-2">
                <p className="text-slate-600 font-black text-lg tracking-tight">Super j Worship ERP</p>
                <div className="flex items-center gap-2 px-3 py-1 bg-white border border-slate-200 rounded-full shadow-sm">
                    <span className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></span>
                    <p className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">Initialising Session...</p>
                </div>
            </div>
        </div>
      );
  }

  // 로그인 화면 처리
  if (!user && (!isBoardRoute || !getToken())) {
      return <><UpdateNotifier /><Login onLogin={handleLogin} logoutReason={logoutReason} /></>;
  }

  return (
    <>
      <UpdateNotifier />
      <Routes>
        <Route path="*" element={
          <>
            {!isBoardRoute && user && user.email && (
              <GlobalNotifier user={user} />
            )}
            
            <Layout user={user} onLogout={handleLogout} permissions={permissions}>
              <Routes>
                <Route path="/photo-capture-window" element={<ProtectedRoute menuId="photo_capture_window" user={user} permissions={permissions}><PhotoCaptureWindow /></ProtectedRoute>} />
                <Route path="/" element={<ProtectedRoute menuId="dashboard" user={user} permissions={permissions}><Dashboard user={user} permissions={permissions} menuItems={MENU_ITEMS} /></ProtectedRoute>} />
                <Route path="/approvals" element={<ProtectedRoute menuId="approvals" user={user} permissions={permissions}><Approvals user={user} /></ProtectedRoute>} />
                <Route path="/calendar" element={<ProtectedRoute menuId="calendar" user={user} permissions={permissions}><Calendar user={user} canSee={(menu) => canUse(menu, user, permissions)} /></ProtectedRoute>} />
                <Route path="/leads" element={<ProtectedRoute menuId="leads" user={user} permissions={permissions}><Leads /></ProtectedRoute>} />
                <Route path="/students" element={<ProtectedRoute menuId="students" user={user} permissions={permissions}><Students /></ProtectedRoute>} />
                <Route path="/registrations" element={<ProtectedRoute menuId="registrations" user={user} permissions={permissions}><Registrations user={user} /></ProtectedRoute>} />
                <Route path="/admissions" element={<ProtectedRoute menuId="admissions" user={user} permissions={permissions}><Admissions /></ProtectedRoute>} />
                <Route path="/classes" element={<ProtectedRoute menuId="classes" user={user} permissions={permissions}><Classes /></ProtectedRoute>} />
                <Route path="/chat" element={<ProtectedRoute menuId="chat" user={user} permissions={permissions}><Chat user={user} /></ProtectedRoute>} />
                <Route path="/attendance" element={<ProtectedRoute menuId="attendance" user={user} permissions={permissions}><Attendance /></ProtectedRoute>} />
                <Route path="/keypad-attendance" element={<ProtectedRoute menuId="keypad_attendance" user={user} permissions={permissions}><KeypadAttendance /></ProtectedRoute>} />
                <Route path="/attendance-board" element={<ProtectedRoute menuId="attendance_board" user={user} permissions={permissions}><AttendanceBoard /></ProtectedRoute>} />
                <Route path="/registration-scanner" element={<ProtectedRoute menuId="registration_scanner" user={user} permissions={permissions}><RegistrationScanner /></ProtectedRoute>} />
                <Route path="/barcodes" element={<ProtectedRoute menuId="barcodes" user={user} permissions={permissions}><BarcodeManagement /></ProtectedRoute>} />
                <Route path="/badges" element={<ProtectedRoute menuId="badges" user={user} permissions={permissions}><BadgeManagement /></ProtectedRoute>} />
                <Route path="/payments" element={<ProtectedRoute menuId="finance_payments" user={user} permissions={permissions}><Payments /></ProtectedRoute>} />
                <Route path="/invoices" element={<ProtectedRoute menuId="invoices" user={user} permissions={permissions}><Invoices /></ProtectedRoute>} />
                <Route path="/expenditures" element={<ProtectedRoute menuId="expenditures" user={user} permissions={permissions}><Expenditures /></ProtectedRoute>} />
                <Route path="/accounts" element={<ProtectedRoute menuId="accounts" user={user} permissions={permissions}><AccountManagement /></ProtectedRoute>} />
                <Route path="/status-board" element={<ProtectedRoute menuId="status_board" user={user} permissions={permissions}><StatusBoard /></ProtectedRoute>} />
                <Route path="/settings" element={<ProtectedRoute menuId="settings" user={user} permissions={permissions}><Settings /></ProtectedRoute>} />
                <Route path="/notices" element={<ProtectedRoute menuId="notices" user={user} permissions={permissions}><Notices user={user} /></ProtectedRoute>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          </>
        } />
      </Routes>
    </>
  );
};

export default App;
