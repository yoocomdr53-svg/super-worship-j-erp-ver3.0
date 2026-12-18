
import React, { useState, useEffect } from 'react';
import { MENU_ITEMS } from '../constants';
import { 
  Shield, 
  User, 
  Edit3, 
  Trash2, 
  Plus, 
  RefreshCw, 
  X, 
  Users,
  Key,
  Menu as MenuIcon,
  ShieldCheck,
  Loader2,
  Check,
  CheckSquare, 
  Square, 
  FolderOpen,
  Printer,
  LayoutGrid,
  List,
  AlertCircle,
  Mail,
  LayoutDashboard,
  Lock,
  ShieldAlert,
  Clock,
  Activity,
  Smartphone
} from 'lucide-react';
import { sheetService } from '../sheetService';
import { User as UserType, MenuPermission } from '../types';
import { useAutoRefresh } from '../hooks/useAutoRefresh';

interface SheetUser {
  id: string; // Login ID (아이디)
  name: string;
  department: string;
  role: 'SuperAdmin' | 'Admin' | 'User' | 'Guest'; 
  status: '활성' | '비활성' | '승인대기';
  pin: string;
  phone: string; // [추가] 휴대폰
  email: string; // Contact Email (이메일)
  lastLogin: string; // Recent Login (처음접속)
  lastLogout: string; // Last Logout (마지막접속아웃)
  totalSessionTime: string; // 접속시간
  concurrentLogins: number; // 다른기기 접속수
  loginLocation: string; // 접속한 위치
}

const ROLES = ['SuperAdmin', 'Admin', 'User', 'Guest'];
const DEPARTMENTS = ['본부', '교무팀', '행정팀', '재무팀', '강사진', '기타'];

const SYSTEM_MENUS = MENU_ITEMS.map(item => ({
  id: item.id,
  name: item.label,
  category: item.category
}));

const AccountManagement: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'users' | 'permissions' | 'dashboard'>('users');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [loading, setLoading] = useState(false);
  
  // Data States
  const [users, setUsers] = useState<SheetUser[]>([]);
  const [permissions, setPermissions] = useState<MenuPermission[]>([]);
  const [recentLogins, setRecentLogins] = useState<{name: string, time: string, role: string, id: string, department: string}[]>([]);

  // Deletion Confirmation Modal State
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmConfig, setDeleteConfirmConfig] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
    count?: number;
  } | null>(null);
  
  // UI States
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [isPermModalOpen, setIsPermModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SheetUser | null>(null);
  const [editingPerm, setEditingPerm] = useState<MenuPermission | null>(null);
  
  // Multi-select state
  const [selectedMenuIds, setSelectedMenuIds] = useState<string[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [isDeleteMode, setIsDeleteMode] = useState(false);
  
  const [isPermDeleteMode, setIsPermDeleteMode] = useState(false);
  const [selectedPermMenuIdsForDelete, setSelectedPermMenuIdsForDelete] = useState<string[]>([]);

  // Form States
  const [userForm, setUserForm] = useState<SheetUser>({
    id: '', 
    name: '', 
    department: '본부',
    role: 'User', 
    status: '활성', 
    pin: '1234',
    phone: '',
    email: '',
    lastLogin: '-',
    lastLogout: '-',
    totalSessionTime: '-',
    concurrentLogins: 0,
    loginLocation: '-'
  });
  
  const [permForm, setPermForm] = useState<MenuPermission>({
    menuId: '', menuName: '', allowedUserIds: []
  });

  const [userError, setUserError] = useState('');
  const [userSuccess, setUserSuccess] = useState('');
  const [permError, setPermError] = useState('');
  const [permSuccess, setPermSuccess] = useState('');

  const handleApproveUser = async (user: any) => {
    if (!window.confirm(`${user.name} 사용자의 가입을 승인하시겠습니까?`)) return;
    
    setLoading(true);
    try {
        const idKey = user.idKey || '아이디';
        const success = await sheetService.sendAction('User_Master', 'update', {
            [idKey]: user.id,
            "상태": "활성",
            "권한레벨": "User" 
        });
        if (success) {
            alert('사용자 승인이 완료되었습니다.');
            await fetchData(true);
        }
    } catch (e) {
        console.error(e);
        alert('승인 중 오류가 발생했습니다.');
    } finally {
        setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case '활성':
      case '정상':
      case 'Active':
        return <span className="bg-emerald-50 text-emerald-600 px-2.5 py-1 rounded-full text-[10px] font-black border border-emerald-100 flex items-center gap-1"><Check size={10} /> 활성</span>;
      case '승인대기':
        return <span className="bg-amber-50 text-amber-600 px-2.5 py-1 rounded-full text-[10px] font-black border border-amber-100 animate-pulse flex items-center gap-1"><Activity size={10} /> 승인대기</span>;
      case '비활성':
        return <span className="bg-slate-100 text-slate-400 px-2.5 py-1 rounded-full text-[10px] font-black border border-slate-200">비활성</span>;
      case '대기':
        return <span className="bg-amber-50 text-amber-600 px-2.5 py-1 rounded-full text-[10px] font-black border border-amber-100">대기</span>;
      default:
        return <span className="text-slate-300">-</span>;
    }
  };

  const formatPhone = (value: string) => {
    const numbers = value.replace(/[^\d]/g, '');
    if (numbers.length <= 3) return numbers;
    if (numbers.length <= 7) return `${numbers.slice(0, 3)}-${numbers.slice(3)}`;
    return `${numbers.slice(0, 3)}-${numbers.slice(3, 7)}-${numbers.slice(7, 11)}`;
  };

  const fetchData = async (force: boolean | string[] = false, silent = false) => {
    if (!silent) setLoading(true);
    const isConnected = sheetService.isConnected();
    if (isConnected) {
        try {
            const result = await sheetService.fetchMultiple(['User_Master', 'Menu_Permissions'], force);
            if (result) {
                if (result.User_Master) {
                    const mappedUsers: SheetUser[] = result.User_Master.map((u: any) => ({
                        id: String(u['아이디'] || u.id || u['ID'] || '').trim(),
                        name: String(u['이름'] || u.name || ''),
                        department: String(u['부서'] || u.department || ''),
                        role: (String(u['권한레벨'] || u.role) as any) || 'Guest',
                        status: (String(u['상태'] || u['계정상태'] || u.status) as any) || '비활성',
                        pin: String(u['PIN'] || u['접속PIN'] || u.pin || ''),
                        phone: String(u['휴대폰'] || u.phone || ''),
                        email: String(u['이메일'] || u.email || ''),
                        lastLogin: String(u['처음접속'] || u['최근접속'] || u.lastLogin || '-'),
                        lastLogout: String(u['마지막접속아웃'] || u['마지막로그아웃'] || u['최근로그아웃'] || u['로그아웃'] || u.lastLogout || '-'),
                        totalSessionTime: String(u['접속시간'] || u['총접속시간'] || u.totalSessionTime || '-'),
                        concurrentLogins: Number(u['다른기기 접속수'] || u['다른기기접속수'] || u.concurrentLogins || 0),
                        loginLocation: String(u['접속한 위치'] || u['접속위치'] || u.loginLocation || '-')
                    })).filter(u => u.id);
                    setUsers(mappedUsers);

                    // Map recent logins for the dashboard tab
                    const parseKoreanDate = (dateStr: string) => {
                        if (!dateStr || dateStr === '-') return 0;
                        
                        // Try standard Date.parse first
                        const parsed = Date.parse(dateStr.replace(/-/g, '/'));
                        if (!isNaN(parsed) && parsed > 0) return parsed;
                        
                        try {
                            // Handle "2026. 3. 21. 오후 2:00:00" or similar formats
                            const cleanStr = dateStr.replace(/\./g, '-').replace(/오전/g, 'AM').replace(/오후/g, 'PM');
                            const parsed2 = Date.parse(cleanStr);
                            if (!isNaN(parsed2) && parsed2 > 0) return parsed2;
                            
                            // Manual parsing for "YYYY. M. D. 오전/오후 h:mm:ss"
                            const parts = dateStr.split('. ');
                            if (parts.length >= 3) {
                                const year = parseInt(parts[0]);
                                const month = parseInt(parts[1]) - 1;
                                const day = parseInt(parts[2]);
                                
                                let hour = 0, minute = 0, second = 0;
                                if (parts[3]) {
                                    const timeStr = parts[3].trim();
                                    const isPM = timeStr.includes('오후');
                                    const timeMatch = timeStr.match(/(\d+):(\d+):?(\d*)/);
                                    if (timeMatch) {
                                        hour = parseInt(timeMatch[1]);
                                        minute = parseInt(timeMatch[2]);
                                        second = parseInt(timeMatch[3] || '0');
                                        if (isPM && hour < 12) hour += 12;
                                        if (!isPM && hour === 12) hour = 0;
                                    }
                                }
                                const dt = new Date(year, month, day, hour, minute, second).getTime();
                                if (!isNaN(dt)) return dt;
                            }
                        } catch (e) {
                            // ignore
                        }
                        return Date.parse(dateStr) || 0;
                    };

                    let logins = result.User_Master
                      .filter((u: any) => {
                          const isExplicitlyLoggedIn = String(u['접속상태'] || u['상태'] || '').trim() === '접속중' || String(u['접속현황'] || '').trim() !== '';
                          if (isExplicitlyLoggedIn) return true;
                          
                          // Fallback: Check if last login is newer than last logout
                          const lastLoginTime = parseKoreanDate(String(u['처음접속'] || u['최근접속'] || ''));
                          const lastLogoutTime = parseKoreanDate(String(u['마지막접속아웃'] || u['마지막로그아웃'] || u['최근로그아웃'] || u['로그아웃'] || ''));
                          
                          // If they logged in within the last 24 hours and haven't logged out since
                          const isRecentLogin = lastLoginTime > 0 && (Date.now() - lastLoginTime) < 24 * 60 * 60 * 1000;
                          return isRecentLogin && lastLoginTime > lastLogoutTime;
                      })
                      .map((u: any) => ({
                        name: String(u['이름'] || ''),
                        time: String(u['처음접속'] || u['최근접속'] || ''),
                        role: String(u['권한레벨'] || 'User'),
                        id: String(u['접속현황'] || u['아이디'] || u['ID'] || u.id || ''),
                        department: String(u['부서'] || u.department || '')
                      }))
                      .sort((a: any, b: any) => b.time.localeCompare(a.time));
                      
                    // Ensure current user is always in the list
                    try {
                        const currentUserStr = localStorage.getItem('EDUPRO_USER');
                        if (currentUserStr) {
                            const currentUser = JSON.parse(currentUserStr);
                            if (!logins.find((l: any) => l.id === currentUser.email || l.name === currentUser.name)) {
                                logins.unshift({
                                    name: currentUser.name,
                                    time: currentUser['처음접속'] || new Date().toLocaleString('ko-KR'),
                                    role: currentUser.role,
                                    id: currentUser.email,
                                    department: currentUser.department || ''
                                });
                            }
                        }
                    } catch (e) {
                        console.error("Failed to parse current user", e);
                    }

                    setRecentLogins(logins);
                }
                if (result.Menu_Permissions) {
                    const mappedPerms: MenuPermission[] = result.Menu_Permissions.map((p: any) => ({
                        menuId: String(p['메뉴ID'] || p.menuId || ''),
                        menuName: String(p['메뉴명'] || p.menuName || ''),
                        allowedUserIds: String(p['접근가능아이디'] || p['접근가능레벨'] || p.allowedRoles || p.allowedUserIds || '').split(',').map(r => r.trim()).filter(Boolean)
                    })).filter(p => p.menuId);
                    setPermissions(mappedPerms);
                }
            }
        } catch (e) {
            console.error("Fetch error", e);
        }
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (activeTab === 'dashboard') {
      fetchData(['User_Master'], true); // Force refresh User_Master silently when entering dashboard tab
    }
  }, [activeTab]);

  useAutoRefresh(fetchData, ['User_Master', 'Menu_Permissions']);

  const handleUserSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserError('');
    setUserSuccess('');
    
    try {
        const name = userForm.name || '';
        const id = userForm.id || '';
        const pin = userForm.pin || '';

        if (!name.trim() || !id.trim() || !pin.trim()) {
            setUserError("이름, 아이디, PIN 번호를 모두 입력해주세요.");
            return;
        }

        if (userForm.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userForm.email)) {
            setUserError("유효한 이메일 주소를 입력해주세요.");
            return;
        }

        const isEdit = !!editingUser;
        
        // 중복 아이디 검사 (신규 추가 시)
        if (!isEdit) {
            const isDuplicate = users.some(u => {
                const existingId = u.id || '';
                return existingId.trim().toLowerCase() === id.trim().toLowerCase();
            });
            if (isDuplicate) {
                setUserError("이미 존재하는 아이디입니다. 다른 아이디를 사용해주세요.");
                return;
            }
        }

        setLoading(true);

        const sheetData = {
            "아이디": id.trim(),
            "이름": name.trim(),
            "부서": userForm.department || '본부',
            "권한레벨": userForm.role || 'User',
            "PIN": pin.trim(), 
            "휴대폰": userForm.phone || '',
            "상태": userForm.status || '활성',
            "이메일": userForm.email || ''
        };

        if (sheetService.isConnected()) {
            const success = await sheetService.sendAction('User_Master', isEdit ? 'update' : 'add', sheetData);
            if (success) {
                if (isEdit) {
                    setUsers(prev => prev.map(u => u.id === editingUser?.id ? {...userForm, id: id.trim(), name: name.trim(), pin: pin.trim()} : u));
                } else {
                    setUsers(prev => [...prev, {...userForm, id: id.trim(), name: name.trim(), pin: pin.trim()}]);
                }
                setIsUserModalOpen(false);
                setUserSuccess(isEdit ? "사용자 정보가 수정되었습니다." : "신규 사용자가 등록되었습니다.");
                setTimeout(() => setUserSuccess(''), 3000);
            } else {
                setUserError("저장에 실패했습니다. 다시 시도해주세요.");
            }
        } else {
            // Local mode fallback
            if (isEdit) {
                setUsers(prev => prev.map(u => u.id === editingUser?.id ? {...userForm, id: id.trim(), name: name.trim(), pin: pin.trim()} : u));
            } else {
                setUsers(prev => [...prev, {...userForm, id: id.trim(), name: name.trim(), pin: pin.trim()}]);
            }
            setIsUserModalOpen(false);
            setUserSuccess(isEdit ? "사용자 정보가 수정되었습니다. (로컬 모드)" : "신규 사용자가 등록되었습니다. (로컬 모드)");
            setTimeout(() => setUserSuccess(''), 3000);
        }
    } catch (error) {
        console.error("User save failed", error);
        setUserError("저장 중 오류가 발생했습니다. 콘솔을 확인해주세요.");
    } finally {
        setLoading(false);
    }
  };

  const promptDeleteUser = (user: SheetUser) => {
    setDeleteConfirmConfig({
        title: "사용자 삭제 확인",
        message: `[${user.name}] 사용자를 정말 삭제하시겠습니까?\n삭제된 데이터는 복구할 수 없습니다.`,
        onConfirm: () => executeDeleteUser(user)
    });
    setShowDeleteConfirm(true);
  };

  const executeDeleteUser = async (user: SheetUser) => {
    setLoading(true);
    try {
        const success = await sheetService.sendAction('User_Master', 'delete', { "아이디": user.id });
        if (success) {
            setUsers(prev => prev.filter(u => u.id !== user.id));
            setUserSuccess('사용자가 삭제되었습니다.');
            setTimeout(() => setUserSuccess(''), 3000);
        } else {
            setUserError('삭제에 실패했습니다.');
            setTimeout(() => setUserError(''), 3000);
        }
    } catch (e) {
        console.error(e);
        setUserError('오류가 발생했습니다.');
        setTimeout(() => setUserError(''), 3000);
    } finally {
        setLoading(false);
        setShowDeleteConfirm(false);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedUserIds.length === 0) return;
    
    const count = selectedUserIds.length;
    setDeleteConfirmConfig({
        title: "선택 항목 삭제 확인",
        message: `선택한 ${count}명의 사용자를 정말 삭제하시겠습니까?\n삭제된 데이터는 복구할 수 없습니다.`,
        onConfirm: async () => {
            setLoading(true);
            const targetIds = [...selectedUserIds];
            setUsers(prev => prev.filter(u => !targetIds.includes(u.id)));
            setSelectedUserIds([]);
            setIsDeleteMode(false);
            setShowDeleteConfirm(false);

            if (sheetService.isConnected()) {
                let successCount = 0;
                let failCount = 0;
                
                for (const id of targetIds) {
                    try {
                        const success = await sheetService.sendAction('User_Master', 'delete', { "아이디": id });
                        if (success) successCount++;
                        else failCount++;
                    } catch (e) {
                        failCount++;
                    }
                }
                
                if (failCount > 0) {
                    setUserError(`${successCount}명 삭제 완료, ${failCount}명 삭제 실패하였습니다.`);
                    setTimeout(() => setUserError(''), 3000);
                } else {
                    setUserSuccess(`${successCount}명의 사용자가 정상적으로 삭제되었습니다.`);
                    setTimeout(() => setUserSuccess(''), 3000);
                }
            }
            setLoading(false);
        }
    });
    setShowDeleteConfirm(true);
  };

  const toggleUserSelection = (userId: string) => {
      setSelectedUserIds(prev => prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]);
  };

  const togglePermMenuSelectionForDelete = (menuId: string) => {
      setSelectedPermMenuIdsForDelete(prev => prev.includes(menuId) ? prev.filter(id => id !== menuId) : [...prev, menuId]);
  };

  const toggleDeleteMode = () => {
    if (isDeleteMode) {
      setSelectedUserIds([]);
    }
    setIsDeleteMode(!isDeleteMode);
  };

  const togglePermDeleteMode = () => {
    if (isPermDeleteMode) {
      setSelectedPermMenuIdsForDelete([]);
    }
    setIsPermDeleteMode(!isPermDeleteMode);
  };

  const toggleSelectAllUsers = () => {
      if (selectedUserIds.length === users.length) setSelectedUserIds([]);
      else setSelectedUserIds(users.map(u => u.id));
  };

  const [selectedUserIdForPerm, setSelectedUserIdForPerm] = useState<string | null>(null);

  const handlePermSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const isEdit = !!editingPerm;
    const timestamp = new Date().toLocaleDateString();

    if (isEdit) {
        if (permForm.allowedUserIds.length === 0) { 
            setLoading(false);
            setDeleteConfirmConfig({
                title: "권한 해제 확인",
                message: "모든 사용자의 접근 권한을 해제하시겠습니까?\n(기본 권한만 적용됩니다)",
                onConfirm: () => {
                    setShowDeleteConfirm(false);
                    setLoading(true);
                    executePermSaveEdit();
                }
            });
            setShowDeleteConfirm(true);
            return;
        }
        executePermSaveEdit();
    } else {
        executePermSaveNew();
    }
  };

  const executePermSaveEdit = () => {
        const timestamp = new Date().toLocaleDateString();
        
        if (permForm.allowedUserIds.length === 0) {
            setPermissions(prev => prev.filter(p => p.menuId !== editingPerm!.menuId));
        } else {
            setPermissions(prev => prev.map(p => p.menuId === editingPerm!.menuId ? permForm : p));
        }
        
        setIsPermModalOpen(false);
        setLoading(false);
        setPermSuccess("메뉴 권한이 수정되었습니다.");
        setTimeout(() => setPermSuccess(''), 3000);
        
        if (sheetService.isConnected()) {
            if (permForm.allowedUserIds.length === 0) {
                sheetService.sendAction('Menu_Permissions', 'delete', { "메뉴ID": permForm.menuId }).catch(e => console.error(e));
            } else {
                sheetService.sendAction('Menu_Permissions', 'update', { "메뉴ID": permForm.menuId, "메뉴명": permForm.menuName, "접근가능아이디": permForm.allowedUserIds.join(', '), "비고": `Updated ${timestamp}` }).catch(e => console.error(e));
            }
        }
  };

  const executePermSaveNew = () => {
        if (!selectedUserIdForPerm) { setPermError("사용자를 선택해주세요."); setLoading(false); return; }
        
        const timestamp = new Date().toLocaleDateString();
        const userId = selectedUserIdForPerm;
        const originalUserMenus = permissions.filter(p => p.allowedUserIds.includes(userId)).map(p => p.menuId);
        const newSelectedMenus = selectedMenuIds;
        
        const menusToAdd = newSelectedMenus.filter(id => !originalUserMenus.includes(id));
        const menusToRemove = originalUserMenus.filter(id => !newSelectedMenus.includes(id));
        
        if (menusToAdd.length === 0 && menusToRemove.length === 0) {
            setIsPermModalOpen(false);
            setLoading(false);
            return;
        }

        const pendingActions: Array<{ action: 'add' | 'update' | 'delete', data: any }> = [];
        let nextPermissions = [...permissions];

        for (const menuId of menusToAdd) {
            const menu = SYSTEM_MENUS.find(m => m.id === menuId);
            if (!menu) continue;
            
            const existingPermIndex = nextPermissions.findIndex(p => p.menuId === menuId);
            if (existingPermIndex >= 0) {
                const existingPerm = nextPermissions[existingPermIndex];
                const newUserIds = Array.from(new Set([...existingPerm.allowedUserIds, userId]));
                nextPermissions[existingPermIndex] = { ...existingPerm, allowedUserIds: newUserIds };
                pendingActions.push({ action: 'update', data: { "메뉴ID": menu.id, "메뉴명": menu.name, "접근가능아이디": newUserIds.join(', '), "비고": `User Added ${timestamp}` } });
            } else {
                nextPermissions.push({ menuId: menu.id, menuName: menu.name, allowedUserIds: [userId] });
                pendingActions.push({ action: 'add', data: { "메뉴ID": menu.id, "메뉴명": menu.name, "접근가능아이디": userId, "비고": `User Added ${timestamp}` } });
            }
        }

        for (const menuId of menusToRemove) {
            const menu = SYSTEM_MENUS.find(m => m.id === menuId);
            if (!menu) continue;
            
            const existingPermIndex = nextPermissions.findIndex(p => p.menuId === menuId);
            if (existingPermIndex >= 0) {
                const existingPerm = nextPermissions[existingPermIndex];
                const newUserIds = existingPerm.allowedUserIds.filter(id => id !== userId);
                
                if (newUserIds.length === 0) {
                    nextPermissions = nextPermissions.filter(p => p.menuId !== menuId);
                    pendingActions.push({ action: 'delete', data: { "메뉴ID": menu.id } });
                } else {
                    nextPermissions[existingPermIndex] = { ...existingPerm, allowedUserIds: newUserIds };
                    pendingActions.push({ action: 'update', data: { "메뉴ID": menu.id, "메뉴명": menu.name, "접근가능아이디": newUserIds.join(', '), "비고": `User Removed ${timestamp}` } });
                }
            }
        }
        
        setPermissions(nextPermissions);
        setIsPermModalOpen(false);
        setLoading(false);
        setPermSuccess("사용자 권한이 설정되었습니다.");
        setTimeout(() => setPermSuccess(''), 3000);

        if (sheetService.isConnected() && pendingActions.length > 0) {
            (async () => {
                for (const item of pendingActions) {
                    try { await sheetService.sendAction('Menu_Permissions', item.action, item.data); } 
                    catch (e) { console.error(`Background batch action failed`, e); }
                }
            })();
        }
  };

  const toggleUserId = (userId: string) => { setPermForm(prev => { const userIds = prev.allowedUserIds.includes(userId) ? prev.allowedUserIds.filter(id => id !== userId) : [...prev.allowedUserIds, userId]; return { ...prev, allowedUserIds: userIds }; }); };
  const toggleMenuSelection = (menuId: string) => { setSelectedMenuIds(prev => prev.includes(menuId) ? prev.filter(id => id !== menuId) : [...prev, menuId]); };
  const toggleSelectAllMenus = () => { if (selectedMenuIds.length === SYSTEM_MENUS.length) setSelectedMenuIds([]); else setSelectedMenuIds(SYSTEM_MENUS.map(m => m.id)); };
  
  const toggleSelectAllPermMenusForDelete = () => {
      const menusWithPerms = permissions.map(p => p.menuId);
      if (selectedPermMenuIdsForDelete.length === menusWithPerms.length) setSelectedPermMenuIdsForDelete([]);
      else setSelectedPermMenuIdsForDelete(menusWithPerms);
  };

  const handleBulkDeletePerms = async () => {
    if (selectedPermMenuIdsForDelete.length === 0) return;
    
    const count = selectedPermMenuIdsForDelete.length;
    setDeleteConfirmConfig({
        title: "권한 삭제 확인",
        message: `선택한 ${count}개 메뉴의 커스텀 권한을 정말 삭제(초기화)하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`,
        count: count,
        onConfirm: async () => {
            setLoading(true);
            const targetIds = [...selectedPermMenuIdsForDelete];
            setPermissions(prev => prev.filter(p => !targetIds.includes(p.menuId)));
            setSelectedPermMenuIdsForDelete([]);
            setIsPermDeleteMode(false);
            setShowDeleteConfirm(false);

            if (sheetService.isConnected()) {
                let successCount = 0;
                let failCount = 0;
                
                for (const id of targetIds) {
                    try {
                        const success = await sheetService.sendAction('Menu_Permissions', 'delete', { "메뉴ID": id });
                        if (success) successCount++;
                        else failCount++;
                    } catch (e) {
                        failCount++;
                    }
                }
                
                if (failCount > 0) {
                    setPermError(`${successCount}개 권한 삭제 완료, ${failCount}개 삭제 실패하였습니다.`);
                    setTimeout(() => setPermError(''), 3000);
                } else {
                    setPermSuccess(`${successCount}개의 메뉴 권한이 정상적으로 초기화되었습니다.`);
                    setTimeout(() => setPermSuccess(''), 3000);
                }
            }
            setLoading(false);
        }
    });
    setShowDeleteConfirm(true);
  };

  const handleSyncMenus = async () => {
    setLoading(true);
    setPermError('');
    setPermSuccess('');
    
    try {
        const timestamp = new Date().toLocaleDateString();
        const currentMenuIds = SYSTEM_MENUS.map(m => m.id);
        
        // 1. Delete permissions for menus that no longer exist
        const obsoletePerms = permissions.filter(p => !currentMenuIds.includes(p.menuId));
        
        // 2. Add empty permissions for menus that are in SYSTEM_MENUS but not in permissions
        const existingPermMenuIds = permissions.map(p => p.menuId);
        const missingMenus = SYSTEM_MENUS.filter(m => !existingPermMenuIds.includes(m.id));
        
        let successCount = 0;
        let failCount = 0;
        
        if (sheetService.isConnected()) {
            // Delete obsolete
            for (const perm of obsoletePerms) {
                try {
                    const success = await sheetService.sendAction('Menu_Permissions', 'delete', { "메뉴ID": perm.menuId });
                    if (success) successCount++;
                    else failCount++;
                } catch (e) {
                    failCount++;
                }
            }
            
            // Add missing
            for (const menu of missingMenus) {
                try {
                    const success = await sheetService.sendAction('Menu_Permissions', 'add', { 
                        "메뉴ID": menu.id, 
                        "메뉴명": menu.name, 
                        "접근가능아이디": "", 
                        "비고": `Auto Synced ${timestamp}` 
                    });
                    if (success) successCount++;
                    else failCount++;
                } catch (e) {
                    failCount++;
                }
            }
        }
        
        // Update local state
        const newPermissions = permissions.filter(p => currentMenuIds.includes(p.menuId));
        for (const menu of missingMenus) {
            newPermissions.push({ menuId: menu.id, menuName: menu.name, allowedUserIds: [] });
        }
        setPermissions(newPermissions);
        
        if (failCount > 0) {
            setPermError(`${successCount}개 동기화 완료, ${failCount}개 실패하였습니다.`);
        } else {
            setPermSuccess(`메뉴 동기화가 완료되었습니다. (삭제: ${obsoletePerms.length}개, 추가: ${missingMenus.length}개)`);
        }
        setTimeout(() => { setPermError(''); setPermSuccess(''); }, 3000);
        
    } catch (e) {
        console.error("Sync error", e);
        setPermError("동기화 중 오류가 발생했습니다.");
        setTimeout(() => setPermError(''), 3000);
    } finally {
        setLoading(false);
    }
  };

  const handlePrintList = () => {
    const tableContainer = document.getElementById('user-list-table');
    if (!tableContainer) return;
    const printWindow = window.open('', '_blank', 'width=1000,height=800');
    if (!printWindow) return;
    printWindow.document.write(`<html><head><title>사용자 계정 목록</title><script src="https://cdn.tailwindcss.com"></script><style>@import url('https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;700;900&display=swap');body{font-family:'Noto Sans KR',sans-serif;padding:20px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:12px;text-align:left}th{background-color:#f8fafc;font-weight:800;font-size:12px;text-transform:uppercase}td{font-size:12px}.badge{display:inline-block;padding:4px 8px;border-radius:9999px;font-weight:700;font-size:10px}.badge-admin{background-color:#ffe4e6;color:#be123c;border:1px solid #fecdd3}.badge-user{background-color:#dbeafe;color:#1d4ed8;border:1px solid #bfdbfe}.badge-guest{background-color:#f1f5f9;color:#475569;border:1px solid #e2e8f0}.no-print{display:none}</style></head><body><h1 class="text-2xl font-black mb-2">사용자 계정 목록</h1><p class="text-xs text-gray-500 mb-6">출력일: ${new Date().toLocaleDateString()}</p>${tableContainer.innerHTML}</body></html>`);
    printWindow.document.close();
    printWindow.onload = () => { printWindow.focus(); printWindow.print(); };
  };

  const getRoleBadge = (role: string) => { switch(role) { case 'SuperAdmin': return 'bg-purple-100 text-purple-700 border-purple-200'; case 'Admin': return 'bg-rose-100 text-rose-700 border-rose-200'; case 'User': return 'bg-blue-100 text-blue-700 border-blue-200'; case 'Guest': return 'bg-slate-100 text-slate-600 border-slate-200'; default: return 'bg-gray-100 text-gray-500'; } };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-20">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <Shield className="text-blue-600" /> 계정및권한
          </h1>
          <p className="text-slate-500 font-medium mt-1 whitespace-nowrap overflow-x-auto no-scrollbar text-sm sm:text-base">시스템 사용자 계정과 메뉴별 접근 권한을 통합 관리합니다.</p>
        </div>
        <div className="flex items-center gap-2">
            <button onClick={() => fetchData(true)} className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-500 hover:bg-slate-50 transition-all shadow-sm active:scale-95">
                <RefreshCw size={20} className={loading ? 'animate-spin' : ''} />
            </button>
        </div>
      </div>

      <div className="flex bg-slate-50 p-1 rounded-2xl border border-slate-100 overflow-x-auto no-scrollbar gap-1">
          <button onClick={() => setActiveTab('users')} className={`flex-1 min-w-fit px-3 py-2.5 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 transition-all ${activeTab === 'users' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>
            <User size={14} /> 사용자관리
          </button>
          <button onClick={() => setActiveTab('permissions')} className={`flex-1 min-w-fit px-3 py-2.5 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 transition-all ${activeTab === 'permissions' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>
            <ShieldCheck size={14} /> 메뉴권한설정
          </button>
          <button onClick={() => setActiveTab('dashboard')} className={`flex-1 min-w-fit px-3 py-2.5 rounded-xl text-[11px] sm:text-xs font-black flex items-center justify-center gap-1.5 transition-all ${activeTab === 'dashboard' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>
            <Activity size={14} /> 접속현황
          </button>
      </div>

      {activeTab === 'users' && (
          <div className="space-y-4 animate-in slide-in-from-bottom-2">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                      <div className="flex bg-white border border-slate-200 rounded-xl p-1 shadow-sm shrink-0">
                        <button onClick={() => setViewMode('list')} className={`p-2 rounded-lg transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}><List size={18} /></button>
                        <button onClick={() => setViewMode('grid')} className={`p-2 rounded-lg transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}><LayoutGrid size={18} /></button>
                      </div>
                      <button onClick={toggleDeleteMode} className={`shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${isDeleteMode ? 'bg-rose-100 text-rose-600 border border-rose-200' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}><Trash2 size={16} /> {isDeleteMode ? '선택 취소' : '삭제 모드'}</button>
                      {isDeleteMode && selectedUserIds.length > 0 && (<button onClick={handleBulkDelete} className="shrink-0 flex items-center gap-2 px-4 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold shadow-lg hover:bg-rose-700 animate-in fade-in active:scale-95 whitespace-nowrap">선택 항목 삭제 ({selectedUserIds.length})</button>)}
                      <button onClick={handlePrintList} className="shrink-0 flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-200 transition-all whitespace-nowrap"><Printer size={16} /> 리스트 출력</button>
                  </div>
                  <button onClick={() => { setEditingUser(null); setUserForm({id:'', name:'', department:'본부', role:'User', status:'활성', pin:'1234', phone: '', email:'', lastLogin: '-', lastLogout: '-', totalSessionTime: '-', concurrentLogins: 0, loginLocation: '-'}); setUserError(''); setUserSuccess(''); setIsUserModalOpen(true); }} className="shrink-0 w-full sm:w-auto flex justify-center items-center gap-2 bg-slate-900 text-white px-5 py-2.5 rounded-xl font-bold shadow-lg hover:bg-black transition-all active:scale-95 whitespace-nowrap"><Plus size={18} /> 사용자 추가</button>
              </div>

              {viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {users.map((u, idx) => (
                          <div key={idx} className={`bg-white p-6 rounded-[2rem] border shadow-sm relative group hover:shadow-md transition-all ${selectedUserIds.includes(u.id) ? 'border-rose-300 bg-rose-50/20' : 'border-slate-100'}`}>
                              {isDeleteMode && (<button onClick={() => toggleUserSelection(u.id)} className="absolute top-4 right-4 z-10 p-1 rounded-lg hover:bg-slate-200 transition-colors">{selectedUserIds.includes(u.id) ? <CheckSquare size={20} className="text-rose-500" /> : <Square size={20} className="text-slate-300" />}</button>)}
                              <div className="flex justify-between items-start mb-4">
                                  <div className="flex items-center gap-3">
                                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-xl font-bold shadow-inner ${u.role === 'SuperAdmin' ? 'bg-purple-50 text-purple-600' : u.role === 'Admin' ? 'bg-rose-50 text-rose-600' : u.role === 'User' ? 'bg-blue-50 text-blue-600' : 'bg-slate-100 text-slate-500'}`}>{u.name.charAt(0)}</div>
                                      <div><h3 className="font-bold text-slate-800 text-lg leading-tight">{u.name}</h3><p className="text-xs text-slate-400 font-medium">ID: {u.id}</p></div>
                                  </div>
                                  <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black border uppercase tracking-wider ${getRoleBadge(u.role)}`}>{u.role}</span>
                              </div>
                              <div className="space-y-3 mb-6">
                                  <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">부서</span><span className="text-slate-700 font-bold">{u.department}</span></div>
                                  <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">PIN</span><span className="text-slate-700 font-mono bg-slate-50 px-2 rounded">••••</span></div>
                                  <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">휴대폰</span><span className="text-slate-700 font-bold text-xs">{u.phone || '-'}</span></div>
                                  <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">상태</span>{getStatusBadge(u.status)}</div>
                                   <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">접속</span><span className="text-slate-600 font-medium text-[10px]">{u.lastLogin}</span></div>
                                  <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">로그아웃</span><span className="text-slate-600 font-medium text-[10px]">{u.lastLogout}</span></div>
                                  <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">접속시간</span><span className="text-slate-600 font-medium text-[10px]">{u.totalSessionTime}</span></div>
                                  <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">다른기기 접속수</span><span className="text-slate-600 font-medium text-[10px]">{u.concurrentLogins}회</span></div>
                                  <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">접속 위치</span><span className="text-slate-600 font-medium text-[10px] truncate max-w-[120px] text-right" title={u.loginLocation}>{u.loginLocation}</span></div>
                                  {u.email && <div className="flex justify-between items-center text-sm"><span className="text-slate-400 font-bold">이메일</span><span className="text-slate-600 font-medium text-xs">{u.email}</span></div>}
                              </div>
                              <div className="flex gap-2 pt-4 border-t border-slate-50">
                                  {u.status === '승인대기' && (
                                    <button onClick={() => handleApproveUser(u)} className="flex-1 py-2 bg-emerald-600 text-white rounded-xl font-bold text-xs hover:bg-emerald-700 transition-colors flex items-center justify-center gap-1"><Check size={14} /> 승인</button>
                                  )}
                                  <button onClick={() => { setEditingUser(u); setUserForm(u); setUserError(''); setUserSuccess(''); setIsUserModalOpen(true); }} className="flex-1 py-2 bg-blue-50 text-blue-600 rounded-xl font-bold text-xs hover:bg-blue-100 transition-colors flex items-center justify-center gap-1"><Edit3 size={14} /> 수정</button>
                                  <button onClick={() => promptDeleteUser(u)} className="flex-1 py-2 bg-rose-50 text-rose-600 rounded-xl font-bold text-xs hover:bg-rose-100 transition-colors flex items-center justify-center gap-1"><Trash2 size={14} /> 삭제</button>
                              </div>
                          </div>
                      ))}
                  </div>
              ) : (
                  <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden" id="user-list-table">
                      <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                              <thead>
                                  <tr className="bg-slate-50/50 text-slate-400 text-[11px] font-black uppercase tracking-widest border-b border-slate-100">
                                      {isDeleteMode && (<th className="px-6 py-5 w-12 text-center no-print"><button onClick={toggleSelectAllUsers}>{selectedUserIds.length === users.length && users.length > 0 ? <CheckSquare className="text-rose-500" size={18} /> : <Square className="text-slate-300" size={18} />}</button></th>)}
                                      <th className="px-8 py-5">이름 / ID</th>
                                      <th className="px-6 py-5">부서</th>
                                      <th className="px-6 py-5">휴대폰</th>
                                      <th className="px-6 py-5">이메일</th>
                                      <th className="px-6 py-5">권한 레벨</th>
                                      <th className="px-6 py-5">PIN</th>
                                       <th className="px-6 py-5">접속</th>
                                      <th className="px-6 py-5">로그아웃</th>
                                      <th className="px-6 py-5">접속시간</th>
                                      <th className="px-6 py-5">다른기기 접속수</th>
                                      <th className="px-6 py-5">접속 위치</th>
                                      <th className="px-6 py-5">상태</th>
                                      <th className="px-8 py-5 text-center no-print">관리</th>
                                  </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-50">
                                  {users.map((u, idx) => (
                                      <tr key={idx} className={`hover:bg-slate-50/50 transition-colors ${selectedUserIds.includes(u.id) ? 'bg-rose-50/20' : ''}`}>
                                          {isDeleteMode && (<td className="px-6 py-5 text-center no-print"><button onClick={() => toggleUserSelection(u.id)}>{selectedUserIds.includes(u.id) ? <CheckSquare className="text-rose-500" size={18} /> : <Square className="text-slate-300" size={18} />}</button></td>)}
                                          <td className="px-8 py-5">
                                              <div className="flex items-center gap-3">
                                                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-bold ${u.role === 'SuperAdmin' ? 'bg-purple-50 text-purple-600' : u.role === 'Admin' ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-600'}`}>{u.name.charAt(0)}</div>
                                                  <div><p className="font-bold text-slate-800 text-sm">{u.name}</p><p className="text-[10px] text-slate-400 font-medium">ID: {u.id}</p></div>
                                              </div>
                                          </td>
                                          <td className="px-6 py-5 font-bold text-slate-600 text-sm">{u.department}</td>
                                          <td className="px-6 py-5 text-slate-500 text-xs">{u.phone || '-'}</td>
                                          <td className="px-6 py-5 text-slate-500 text-xs">{u.email || '-'}</td>
                                          <td className="px-6 py-5"><span className={`badge px-2.5 py-1 rounded-lg text-[10px] font-black border uppercase tracking-wider ${getRoleBadge(u.role)}`}>{u.role}</span></td>
                                          <td className="px-6 py-5"><span className="font-mono bg-slate-50 px-2 py-1 rounded text-xs text-slate-600 font-bold">••••</span></td>
                                           <td className="px-6 py-5 text-slate-500 text-[10px] font-medium">{u.lastLogin}</td>
                                          <td className="px-6 py-5 text-slate-500 text-[10px] font-medium">{u.lastLogout}</td>
                                          <td className="px-6 py-5 text-slate-500 text-[10px] font-medium">{u.totalSessionTime}</td>
                                          <td className="px-6 py-5 text-slate-500 text-[10px] font-medium">{u.concurrentLogins}회</td>
                                          <td className="px-6 py-5 text-slate-500 text-[10px] font-medium truncate max-w-[120px]" title={u.loginLocation}>{u.loginLocation}</td>
                                          <td className="px-6 py-5">{getStatusBadge(u.status)}</td>
                                          <td className="px-8 py-5 text-center no-print"><div className="flex justify-center gap-2"><button onClick={() => { setEditingUser(u); setUserForm(u); setUserError(''); setUserSuccess(''); setIsUserModalOpen(true); }} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"><Edit3 size={16} /></button><button onClick={() => promptDeleteUser(u)} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"><Trash2 size={16} /></button></div></td>
                                      </tr>
                                  ))}
                              </tbody>
                          </table>
                      </div>
                  </div>
              )}
          </div>
      )}

      {/* [RESTORED] Permissions Tab Content */}
      {activeTab === 'permissions' && (
        <div className="space-y-4 animate-in slide-in-from-bottom-2">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div className="flex items-center gap-2 shrink-0">
                    <ShieldCheck size={20} className="text-indigo-600"/>
                    <h1 className="font-bold text-slate-800 text-lg">메뉴 권한 통합 관리</h1>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <button onClick={handleSyncMenus} className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 whitespace-nowrap shadow-sm"><RefreshCw size={16} /> 메뉴 동기화</button>
                    <button onClick={togglePermDeleteMode} className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap shadow-sm ${isPermDeleteMode ? 'bg-rose-100 text-rose-600 border border-rose-200' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}><Trash2 size={16} /> {isPermDeleteMode ? '선택 취소' : '삭제'}</button>
                    <button 
                        onClick={() => { 
                            setEditingPerm(null); 
                            setSelectedUserIdForPerm(null);
                            setPermForm({menuId:'', menuName:'', allowedUserIds:[]}); 
                            setSelectedMenuIds([]); 
                            setIsPermModalOpen(true); 
                        }} 
                        className="w-full sm:w-auto flex justify-center items-center gap-2 bg-indigo-600 text-white px-5 py-2.5 rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-all active:scale-95 whitespace-nowrap"
                    >
                        <ShieldAlert size={18} /> 사용자 권한 일괄 설정
                    </button>
                </div>
            </div>

            {isPermDeleteMode && selectedPermMenuIdsForDelete.length > 0 && (
                <button onClick={handleBulkDeletePerms} className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-rose-600 text-white rounded-xl text-sm font-bold shadow-lg hover:bg-rose-700 animate-in slide-in-from-top-2 active:scale-95">
                    선택한 {selectedPermMenuIdsForDelete.length}개 메뉴 권한 초기화
                </button>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {SYSTEM_MENUS.map((menu) => {
                    const perm = permissions.find(p => p.menuId === menu.id);
                    const userIds = perm ? perm.allowedUserIds : []; 
                    
                    return (
                        <div key={menu.id} className={`bg-white p-5 rounded-[2rem] border transition-all hover:shadow-md relative ${selectedPermMenuIdsForDelete.includes(menu.id) ? 'border-rose-300 bg-rose-50/20' : 'border-slate-100'}`}>
                            {isPermDeleteMode && perm && (
                                <button onClick={() => togglePermMenuSelectionForDelete(menu.id)} className="absolute top-4 right-4 z-10">
                                    {selectedPermMenuIdsForDelete.includes(menu.id) ? <CheckSquare size={20} className="text-rose-500" /> : <Square size={20} className="text-slate-300" />}
                                </button>
                            )}
                            
                            <div className="flex items-start gap-3 mb-4">
                                <div className="w-10 h-10 rounded-2xl bg-indigo-50 flex items-center justify-center text-indigo-600 shrink-0">
                                    <MenuIcon size={20} />
                                </div>
                                <div className="min-w-0 pr-8">
                                    <h3 className="font-bold text-slate-800 text-base truncate">{menu.name}</h3>
                                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">{menu.id}</p>
                                </div>
                            </div>

                            <div className="space-y-2 mb-4">
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider">허용된 사용자</p>
                                <div className="flex flex-wrap gap-1.5 min-h-[32px]">
                                    {userIds.length > 0 ? userIds.map(uid => {
                                        const u = users.find(user => user.id === uid);
                                        return (
                                        <span key={uid} className="px-2 py-1 rounded-lg text-[10px] font-bold bg-indigo-50 text-indigo-600 border border-indigo-100">
                                            {u ? u.name : uid}
                                        </span>
                                    )}) : (
                                        <span className="text-xs text-slate-300 font-medium italic">기본 권한 (전체 허용)</span>
                                    )}
                                </div>
                            </div>

                            <button 
                                onClick={() => { 
                                    const currentUserIds = perm ? perm.allowedUserIds : [];
                                    setEditingPerm({ menuId: menu.id, menuName: menu.name, allowedUserIds: currentUserIds }); 
                                    setPermForm({ menuId: menu.id, menuName: menu.name, allowedUserIds: currentUserIds });
                                    setSelectedMenuIds([menu.id]);
                                    setIsPermModalOpen(true); 
                                }} 
                                className="w-full py-2.5 bg-slate-50 text-slate-600 rounded-xl font-bold text-xs hover:bg-indigo-50 hover:text-indigo-600 transition-all flex items-center justify-center gap-2 border border-slate-100"
                            >
                                <Edit3 size={14} /> 권한 개별 설정
                            </button>
                        </div>
                    );
                })}
            </div>
        </div>
      )}

      {activeTab === 'dashboard' && (
          <div className="space-y-6 animate-in slide-in-from-bottom-2">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex flex-col h-[400px]">
                      <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2 text-sm uppercase tracking-widest"><Users size={16} className="text-blue-500" />접속현황 (실시간 접속관리자)</h3>
                      <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
                          {recentLogins.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  {recentLogins.map((login, idx) => (
                                      <div key={idx} className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100 hover:border-blue-200 transition-all group">
                                          <div className="flex items-center gap-3">
                                              <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold shadow-sm shrink-0 group-hover:scale-110 transition-transform">
                                                  <User size={20} />
                                              </div>
                                              <div className="flex-1 min-w-0">
                                                  <p className="text-sm font-bold text-slate-800 truncate">{login.name}</p>
                                                  <div className="flex items-center gap-1.5 mt-0.5">
                                                      <span className={`w-2 h-2 rounded-full ${login.role === 'Admin' || login.role === 'SuperAdmin' ? 'bg-emerald-500' : 'bg-blue-500'}`}></span>
                                                      <p className="text-[10px] text-slate-500 font-bold truncate">{login.role} | {login.department}</p>
                                                  </div>
                                              </div>
                                          </div>
                                          <div className="text-right">
                                              <p className="text-[10px] font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full mb-1 inline-block">접속중</p>
                                          </div>
                                      </div>
                                  ))}
                              </div>
                          ) : (
                              <div className="flex flex-col items-center justify-center h-full text-slate-300 py-8">
                                  <AlertCircle size={32} className="mb-3 opacity-30" />
                                  <p className="text-sm font-bold">현재 접속 중인 관리자가 없습니다.</p>
                              </div>
                          )}
                      </div>
                  </div>

                  <div className="bg-gradient-to-br from-slate-800 to-slate-900 p-8 rounded-[2rem] text-white shadow-xl flex flex-col justify-center relative overflow-hidden group">
                      <Shield className="absolute -bottom-10 -right-10 w-48 h-48 text-white/5 group-hover:scale-110 transition-transform duration-700" />
                      <h4 className="text-xl font-black mb-4 flex items-center gap-2"><Lock className="text-blue-400" /> 보안 정책 안내</h4>
                      <ul className="space-y-4 text-sm text-slate-300 font-medium leading-relaxed">
                          <li className="flex gap-3"><div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 shrink-0"></div>모든 접속 기록은 시스템 로그에 영구 보관됩니다.</li>
                          <li className="flex gap-3"><div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 shrink-0"></div>30분 이상 미활동 시 보안을 위해 자동 로그아웃됩니다.</li>
                          <li className="flex gap-3"><div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 shrink-0"></div>권한 없는 메뉴 접근 시도는 관리자에게 즉시 통보됩니다.</li>
                          <li className="flex gap-3"><div className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 shrink-0"></div>개인 PIN 번호는 주기적으로 변경하는 것을 권장합니다.</li>
                      </ul>
                  </div>
              </div>
          </div>
      )}

      {/* Deletion Confirmation Modal */}
      {showDeleteConfirm && deleteConfirmConfig && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300 no-print">
              <div className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
                  <div className="p-8 text-center">
                      <div className="w-20 h-20 bg-rose-50 rounded-full flex items-center justify-center mx-auto mb-6 text-rose-500">
                          <AlertCircle size={40} />
                      </div>
                      <h2 className="text-2xl font-black text-slate-800 mb-3">{deleteConfirmConfig.title}</h2>
                      <p className="text-slate-500 font-bold leading-relaxed whitespace-pre-line">
                          {deleteConfirmConfig.message}
                      </p>
                  </div>
                  <div className="flex p-6 gap-3 bg-slate-50 border-t border-slate-100">
                      <button 
                          onClick={() => setShowDeleteConfirm(false)}
                          className="flex-1 py-4 bg-white border border-slate-200 text-slate-600 rounded-2xl font-black text-sm hover:bg-slate-100 transition-all active:scale-95"
                      >
                          아니오
                      </button>
                      <button 
                          onClick={deleteConfirmConfig.onConfirm}
                          className="flex-1 py-4 bg-rose-600 text-white rounded-2xl font-black text-sm shadow-xl shadow-rose-200 hover:bg-rose-700 transition-all active:scale-95"
                      >
                          예
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* Global Toast */}
      {(userSuccess || permSuccess) && (
        <div className="fixed bottom-6 right-6 z-[100] bg-emerald-600 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 animate-in slide-in-from-bottom-5 fade-in duration-300">
            <Check size={24} />
            <span className="font-bold">{userSuccess || permSuccess}</span>
        </div>
      )}

      {/* User Modal */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl p-8 relative">
            <button onClick={() => setIsUserModalOpen(false)} className="absolute top-6 right-6 text-slate-400 hover:text-slate-600"><X size={20} /></button>
            <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2"><User size={24} className="text-blue-600"/> {editingUser ? '사용자 수정' : '신규 사용자 등록'}</h2>
            
            {userError && (
                <div className="mb-4 p-3 bg-rose-50 text-rose-600 text-sm font-bold rounded-xl flex items-center gap-2">
                    <AlertCircle size={16} />
                    {userError}
                </div>
            )}

            <form onSubmit={handleUserSave} className="space-y-4" noValidate>
                <div className="grid grid-cols-2 gap-4">
                    <div><label className="text-xs font-bold text-slate-500 ml-1">이름</label><input type="text" className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" value={userForm.name} onChange={e => setUserForm({...userForm, name: e.target.value})} /></div>
                    <div><label className="text-xs font-bold text-slate-500 ml-1">부서</label><select className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" value={userForm.department} onChange={e => setUserForm({...userForm, department: e.target.value})}>{DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}</select></div>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                    <div><label className="text-xs font-bold text-slate-500 ml-1">아이디 (Login ID)</label><input type="text" disabled={!!editingUser} className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm disabled:opacity-50" value={userForm.id} onChange={e => setUserForm({...userForm, id: e.target.value})} placeholder="로그인용 ID" /></div>
                    <div><label className="text-xs font-bold text-slate-500 ml-1 flex items-center gap-1"><Key size={12}/> PIN (4자리 이상)</label><input type="text" className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm font-mono tracking-widest" value={userForm.pin} onChange={e => setUserForm({...userForm, pin: e.target.value})} /></div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="text-xs font-bold text-slate-500 ml-1 flex items-center gap-1"><Smartphone size={12}/> 휴대폰 번호</label>
                        <input 
                            type="tel" 
                            className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" 
                            value={userForm.phone} 
                            onChange={e => setUserForm({...userForm, phone: formatPhone(e.target.value)})} 
                            maxLength={13}
                        />
                    </div>
                    <div><label className="text-xs font-bold text-slate-500 ml-1 flex items-center gap-1"><Mail size={12}/> 이메일 (Contact)</label><input type="email" className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" value={userForm.email} onChange={e => setUserForm({...userForm, email: e.target.value})} placeholder="연락용 이메일" /></div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div><label className="text-xs font-bold text-slate-500 ml-1">권한 레벨</label><select className="w-full p-3 bg-slate-50 rounded-xl border-none font-bold text-sm" value={userForm.role} onChange={e => setUserForm({...userForm, role: e.target.value as any})}>{ROLES.map(r => <option key={r} value={r}>{r}</option>)}</select></div>
                    <div>
                        <label className="text-xs font-bold text-slate-500 ml-1">상태</label>
                        <div className="flex bg-slate-50 p-1 rounded-xl">
                            <button type="button" onClick={() => setUserForm({...userForm, status: '활성'})} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${userForm.status === '활성' ? 'bg-white text-emerald-600 shadow-sm' : 'text-slate-400'}`}>활성</button>
                            <button type="button" onClick={() => setUserForm({...userForm, status: '비활성'})} className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all ${userForm.status === '비활성' ? 'bg-white text-slate-500 shadow-sm' : 'text-slate-400'}`}>비활성</button>
                        </div>
                    </div>
                </div>

                <button type="submit" disabled={loading} className="w-full py-4 bg-blue-600 text-white rounded-xl font-bold shadow-lg hover:bg-blue-700 transition-all active:scale-95 mt-4 flex items-center justify-center gap-2">
                    {loading ? (
                        <>
                            <Loader2 className="animate-spin" size={20}/>
                            <span>저장 중...</span>
                        </>
                    ) : (
                        '저장하기'
                    )}
                </button>
            </form>
          </div>
        </div>
      )}

      {/* Permission Modal */}
      {isPermModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl p-8 relative flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center mb-6 shrink-0"><h2 className="text-xl font-bold text-slate-800 flex items-center gap-2"><MenuIcon size={24} className="text-indigo-600"/> {editingPerm ? '메뉴 권한 수정' : '사용자별 권한 설정'}</h2><button onClick={() => setIsPermModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button></div>
            
            {permError && (
                <div className="mb-4 p-3 bg-rose-50 text-rose-600 text-sm font-bold rounded-xl flex items-center gap-2 shrink-0">
                    <AlertCircle size={16} />
                    {permError}
                </div>
            )}

            <form onSubmit={handlePermSave} className="space-y-5 overflow-hidden flex flex-col flex-1" noValidate>
                
                {!editingPerm && (
                    <div className="relative shrink-0 pb-4 border-b border-slate-100 bg-white">
                        <label className="text-xs font-bold text-slate-500 ml-1 mb-2 block">1. 대상 사용자 선택 (1명)</label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-40 overflow-y-auto custom-scrollbar p-1">
                            {users.map(u => (
                                <button 
                                    key={u.id} 
                                    type="button" 
                                    onClick={() => {
                                        setSelectedUserIdForPerm(u.id);
                                        const userMenus = permissions.filter(p => p.allowedUserIds.includes(u.id)).map(p => p.menuId);
                                        setSelectedMenuIds(userMenus);
                                    }} 
                                    className={`flex flex-col items-start p-2 rounded-xl border transition-all text-left ${selectedUserIdForPerm === u.id ? 'bg-slate-800 text-white border-slate-800 shadow-md' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}
                                >
                                    <div className="flex items-center gap-1.5 w-full">
                                        {selectedUserIdForPerm === u.id && <Check size={12} className="shrink-0" />}
                                        <span className="text-xs font-bold truncate">{u.name}</span>
                                    </div>
                                    <span className={`text-[9px] font-mono mt-0.5 truncate w-full ${selectedUserIdForPerm === u.id ? 'text-slate-300' : 'text-slate-400'}`}>{u.id}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {editingPerm && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 shrink-0">
                        <span className="block text-[10px] text-slate-400 font-bold mb-1">대상 메뉴</span>
                        <div className="font-bold text-slate-800 flex justify-between items-center">
                            <span>{permForm.menuName}</span>
                            <span className="text-[10px] bg-white px-2 py-0.5 rounded text-slate-400 border border-slate-200 font-mono">{permForm.menuId}</span>
                        </div>
                    </div>
                )}

                <div className="flex-1 overflow-y-auto custom-scrollbar px-1">
                    {editingPerm ? (
                        <div className="relative pt-2">
                            <label className="text-xs font-bold text-slate-500 ml-1 mb-2 block">접근 허용 사용자 (다중 선택)</label>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-1">
                                {users.map(u => (
                                    <button 
                                        key={u.id} 
                                        type="button" 
                                        onClick={() => toggleUserId(u.id)} 
                                        className={`flex flex-col items-start p-2 rounded-xl border transition-all text-left ${permForm.allowedUserIds.includes(u.id) ? 'bg-slate-800 text-white border-slate-800 shadow-md' : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}
                                    >
                                        <div className="flex items-center gap-1.5 w-full">
                                            {permForm.allowedUserIds.includes(u.id) && <Check size={12} className="shrink-0" />}
                                            <span className="text-xs font-bold truncate">{u.name}</span>
                                        </div>
                                        <span className={`text-[9px] font-mono mt-0.5 truncate w-full ${permForm.allowedUserIds.includes(u.id) ? 'text-slate-300' : 'text-slate-400'}`}>{u.id}</span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    ) : (
                        <div className="relative pt-2">
                            <div className="flex justify-between items-center mb-2">
                                <label className="text-xs font-bold text-slate-500 ml-1">2. 허용할 메뉴 선택</label>
                                <div className="flex gap-1">
                                    <button type="button" onClick={() => setSelectedMenuIds(SYSTEM_MENUS.map(m => m.id))} className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded transition-colors text-slate-500 hover:bg-slate-100 border border-slate-200"><CheckSquare size={12} /> 전체 선택</button>
                                    <button type="button" onClick={() => setSelectedMenuIds([])} className="flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded transition-colors text-rose-500 hover:bg-rose-50 border border-rose-200"><Square size={12} /> 전체 해제</button>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                {SYSTEM_MENUS.map(menu => (
                                    <label key={menu.id} className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${selectedMenuIds.includes(menu.id) ? 'bg-indigo-50 border-indigo-200 shadow-sm' : 'bg-white border-slate-200 hover:bg-slate-50'}`}>
                                        <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors shrink-0 ${selectedMenuIds.includes(menu.id) ? 'bg-indigo-600 border-indigo-600' : 'border-slate-300 bg-white'}`}>
                                            {selectedMenuIds.includes(menu.id) && <Check size={14} className="text-white" />}
                                        </div>
                                        <input type="checkbox" className="hidden" checked={selectedMenuIds.includes(menu.id)} onChange={() => toggleMenuSelection(menu.id)} disabled={!selectedUserIdForPerm} />
                                        <div className="min-w-0">
                                            <p className={`text-xs font-bold truncate ${selectedMenuIds.includes(menu.id) ? 'text-indigo-900' : 'text-slate-700'}`}>{menu.name}</p>
                                        </div>
                                    </label>
                                ))}
                            </div>
                            {!selectedUserIdForPerm && (
                                <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] flex items-center justify-center z-10 rounded-xl">
                                    <span className="bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-lg">먼저 사용자를 선택해주세요</span>
                                </div>
                            )}
                        </div>
                    )}
                </div>
                
                <button type="submit" disabled={loading || (!editingPerm && !selectedUserIdForPerm)} className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold shadow-lg hover:bg-indigo-700 transition-all active:scale-95 shrink-0 disabled:opacity-50 disabled:cursor-not-allowed">
                    {loading ? <Loader2 className="animate-spin mx-auto" size={20}/> : (editingPerm ? '권한 수정 저장' : `선택한 사용자의 권한 저장`)}
                </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AccountManagement;
