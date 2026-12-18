
import React, { useState, useEffect } from 'react';
import { Lock, Mail, Loader2, BookOpen, Check, ShieldCheck, User as UserIcon, AlertCircle, Link as LinkIcon, HelpCircle, Settings as SettingsIcon, Save, Activity, ArrowLeft, Key, Send, Smartphone, Download } from 'lucide-react';
import { sheetService } from '../sheetService';
import { User } from '../types';

interface LoginProps {
  onLogin: (user: User) => void;
  logoutReason?: string;
}

type Mode = 'login' | 'findId' | 'findPw' | 'signup';

const Login: React.FC<LoginProps> = ({ onLogin, logoutReason }) => {
  const [userId, setUserId] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [keepLoggedIn, setKeepLoggedIn] = useState(true);
  
  // Find ID/PW & Signup States
  const [mode, setMode] = useState<Mode>('login');
  const [findName, setFindName] = useState('');
  const [findEmail, setFindEmail] = useState('');
  const [findId, setFindId] = useState('');
  const [verificationCode, setVerificationCode] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [foundUserId, setFoundUserId] = useState('');
  const [findStep, setFindStep] = useState(1); // 1: Input, 2: Verify, 3: Result/Reset
  
  // Signup States
  const [signupForm, setSignupForm] = useState({
    name: '',
    phone: '',
    id: '',
    email: '',
    department: '교무팀',
    pin: '',
    confirmPin: ''
  });

  // Connection States
  const [isConnected, setIsConnected] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  
  // Session Conflict Modal States
  const [showSessionConflict, setShowSessionConflict] = useState(false);
  const [pendingUser, setPendingUser] = useState<any>(null);

  // Settings Modal States
  const [showSettings, setShowSettings] = useState(false);
  const [settingUrl, setSettingUrl] = useState('');
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'error'>('idle');

  useEffect(() => {
      if (logoutReason === 'duplicate') {
          setError('다른 기기에서 로그인하여 현재 세션이 종료되었습니다.');
      } else if (logoutReason === 'inactivity') {
          setError('장시간 활동이 없어 자동 로그아웃되었습니다.');
      }
  }, [logoutReason]);

  const checkConnection = () => {
    const connected = sheetService.isConnected();
    setIsConnected(connected);
    setIsInitializing(false);
    setSettingUrl(sheetService.getUrl());
    
    if (connected) {
        sheetService.fetchMultiple(['User_Master'], false).catch(() => {});
    }
  };

  useEffect(() => {
    checkConnection();
  }, []);

  const handleTestConnection = async () => {
    if (!settingUrl) return;
    setTestStatus('testing');
    const result = await sheetService.testConnection(settingUrl);
    setTestStatus(result ? 'success' : 'error');
  };

  const handleSaveSettings = () => {
    if (testStatus === 'success') {
        localStorage.setItem('EDU_PRO_WEBAPP_URL', settingUrl.trim());
        checkConnection();
        setShowSettings(false);
        setError('');
    } else {
        alert("먼저 [연결 테스트]를 수행하여 성공해야 저장할 수 있습니다.");
    }
  };

  const resetFindStates = () => {
    setFindName('');
    setFindEmail('');
    setFindId('');
    setVerificationCode('');
    setGeneratedCode('');
    setIsCodeSent(false);
    setIsVerified(false);
    setNewPin('');
    setFoundUserId('');
    setFindStep(1);
    setError('');
    setSignupForm({
        name: '',
        phone: '',
        id: '',
        email: '',
        department: '교무팀',
        pin: '',
        confirmPin: ''
    });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (!sheetService.isConnected()) {
        throw new Error("NoURL");
      }

      const result = await sheetService.fetchMultiple(['User_Master'], true);
      const users = result?.User_Master;
      
      if (!users) throw new Error("FetchFailed");

      const foundUser = users.find((u: any) => {
          const uId = String(u['아이디'] || u.id || '').trim();
          const uPin = String(u['PIN'] || u.pin || '').trim();
          return uId.toLowerCase() === userId.toLowerCase() && uPin === pin;
      });

      if (!foundUser) {
          throw new Error("InvalidCredentials");
      }

      const status = String(foundUser['상태'] || foundUser.status || '비활성');
      if (status === '승인대기') {
          setError('관리자 승인을 기다리고 있는 계정입니다.');
          setLoading(false);
          return;
      }
      if (status !== '활성' && status !== 'Active' && status !== '정상') {
          throw new Error("InactiveAccount");
      }

      const idKey = foundUser['아이디'] !== undefined ? '아이디' : (foundUser.id !== undefined ? 'id' : '아이디');
      const idValue = foundUser[idKey];
      const idStr = String(idValue).trim();

      // Simple session check (optional improvement)
      const currentLoginStatus = String(foundUser['접속상태'] || '').trim();
      const currentLoginStatusDetail = String(foundUser['접속현황'] || '').trim();
      
      if (currentLoginStatus === '접속중' && currentLoginStatusDetail !== '' && !currentLoginStatusDetail.includes(idStr)) {
          setPendingUser(foundUser);
          setShowSessionConflict(true);
          setLoading(false);
          return;
      }

      await proceedLogin(foundUser, false);

    } catch (err: any) {
      if (err.message === "NoURL") {
          setError('시스템 미연동: 우측 하단 [설정] 버튼을 눌러 GAS URL을 입력하세요.');
      } else if (err.message === "InvalidCredentials") {
          setError('아이디(ID) 또는 비밀번호(PIN)가 일치하지 않습니다.');
      } else if (err.message === "InactiveAccount") {
          setError('비활성화되었거나 접근이 제한된 계정입니다.');
      } else {
          setError('서버 연결 실패. URL을 확인하거나 인터넷 연결을 점검하세요.');
      }
      setLoading(false);
    }
  };

  const proceedLogin = async (user: any, isForceLogin: boolean = false) => {
      try {
          const now = new Date().toLocaleString('ko-KR');
          const idKey = user['아이디'] !== undefined ? '아이디' : (user.id !== undefined ? 'id' : '아이디');
          const idValue = user[idKey];

          const sessionId = `${idValue}|${Date.now()}`;
          const loginTime = Date.now();

          const userObj: User = {
              email: idValue,
              name: String(user['이름'] || user.name),
              department: String(user['부서'] || user.department),
              role: (String(user['권한레벨'] || user.role) as any) || 'User',
              status: '활성',
              loginTime,
              idKey: idKey,
              sessionId: sessionId
          };
          
          onLogin(userObj);
          
          // Notify admin via server (Telegram)
          fetch('/api/notify-login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                  name: userObj.name,
                  department: userObj.department,
                  role: userObj.role
              }),
              keepalive: true
          }).catch(console.error);

          // Background Update
          sheetService.sendAction('User_Master', 'update', {
              [idKey]: idValue,
              '처음접속': now,
              '최근접속': now,
              '접속상태': '접속중',
              '접속현황': sessionId
          }).catch(console.error);

      } catch (e) {
          setError('로그인 처리 중 오류가 발생했습니다.');
          setLoading(false);
      }
  };

  const formatPhone = (value: string) => {
    const numbers = value.replace(/[^\d]/g, '');
    if (numbers.length <= 3) return numbers;
    if (numbers.length <= 7) return `${numbers.slice(0, 3)}-${numbers.slice(3)}`;
    return `${numbers.slice(0, 3)}-${numbers.slice(3, 7)}-${numbers.slice(7, 11)}`;
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (signupForm.pin !== signupForm.confirmPin) {
        setError('비밀번호가 일치하지 않습니다.');
        setLoading(false);
        return;
    }

    try {
        const result = await sheetService.fetchMultiple(['User_Master'], true);
        const users = result?.User_Master || [];
        const isDuplicate = users.some((u: any) => String(u['아이디'] || u.id || '').trim().toLowerCase() === signupForm.id.trim().toLowerCase());
        
        if (isDuplicate) {
            setError('이미 사용 중인 아이디입니다.');
            setLoading(false);
            return;
        }

        const signupData = {
            "아이디": signupForm.id.trim(),
            "이름": signupForm.name.trim(),
            "휴대폰": signupForm.phone.trim(),
            "부서": signupForm.department,
            "이메일": signupForm.email.trim(),
            "PIN": signupForm.pin,
            "권한레벨": "Guest",
            "상태": "승인대기",
            "등록일": new Date().toLocaleDateString('ko-KR')
        };

        const success = await sheetService.sendAction('User_Master', 'add', signupData);
        if (success) {
            alert('관리자 승인요청 합니다.');
            setMode('login');
            resetFindStates();
            
            // Notify admin via server (Telegram)
            fetch('/api/notify-signup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: signupForm.name,
                    id: signupForm.id,
                    department: signupForm.department,
                    phone: signupForm.phone
                }),
                keepalive: true
            }).catch(console.error);
        } else {
            setError('회원가입 요청에 실패했습니다.');
        }
    } catch (err) {
        setError('서버 통신 중 오류가 발생했습니다.');
    } finally {
        setLoading(false);
    }
  };

  const handleSendCode = async () => {
    setLoading(true);
    setError('');
    // Mock code send
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    setGeneratedCode(code);
    setIsCodeSent(true);
    setFindStep(2);
    alert(`인증번호가 발송되었습니다. (데모: ${code})`);
    setLoading(false);
  };

  const handleVerifyCode = () => {
    if (verificationCode === generatedCode) {
      setIsVerified(true);
      setFindStep(3);
    } else {
      setError('인증번호가 일치하지 않습니다.');
    }
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-[#f8fafc] p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="bg-white w-full max-w-5xl h-auto md:h-[640px] rounded-[2.5rem] shadow-2xl flex relative overflow-hidden my-auto">
        
        {/* Left Side */}
        <div className="w-full md:w-1/2 p-6 sm:p-12 flex flex-col justify-center">
          <div className="mb-4 md:mb-8">
            <div className="flex items-center gap-2 mb-4 md:mb-6">
              <div className="bg-blue-600 p-2 rounded-xl text-white">
                <BookOpen size={20} />
              </div>
              <span className="font-black text-xl text-slate-900">Super j Worship ERP Ver3.0</span>
            </div>
            
            <h1 className="text-3xl font-black text-slate-900 mb-2">
              {mode === 'login' ? '환영합니다' : mode === 'signup' ? '계정 생성' : '계정 찾기'}
            </h1>
            <p className="text-slate-500 font-medium text-sm">
                {mode === 'login' ? '시스템 접속을 위해 정보를 입력하세요.' : '필요한 정보를 정확히 입력해주세요.'}
            </p>
          </div>

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3 md:space-y-4">
               <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 ml-1">아이디 (ID)</label>
                  <div className="relative group">
                      <UserIcon className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors" size={18} />
                      <input 
                          type="text" 
                          value={userId}
                          onChange={(e) => setUserId(e.target.value)}
                          className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all text-sm"
                          placeholder="ID 입력"
                          required
                      />
                  </div>
              </div>

              <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 ml-1">비밀번호 (PIN)</label>
                  <div className="relative group">
                      <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-blue-600 transition-colors" size={18} />
                      <input 
                          type="password" 
                          value={pin}
                          onChange={(e) => setPin(e.target.value)}
                          className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 transition-all text-sm font-mono tracking-widest"
                          placeholder="••••"
                          required
                      />
                  </div>
              </div>

              <div className="flex items-center justify-end py-1">
                <div className="flex gap-4">
                    <button type="button" onClick={() => setMode('findId')} className="text-xs font-bold text-slate-400 hover:text-slate-600">ID 찾기</button>
                    <button type="button" onClick={() => setMode('findPw')} className="text-xs font-bold text-slate-400 hover:text-slate-600">PW 찾기</button>
                </div>
              </div>

              {error && (
                  <div className="bg-rose-50 text-rose-600 text-xs font-bold p-4 rounded-2xl flex items-start gap-3 border border-rose-100">
                      <AlertCircle size={18} className="shrink-0" />
                      <span>{error}</span>
                  </div>
              )}

              <div className="pt-2 text-center mt-1 flex flex-col items-center gap-1.5 md:gap-2">
                 <p className="text-xs font-semibold text-slate-400">처음 오셨나요?</p>
                 <button 
                    type="button" 
                    onClick={() => setMode('signup')} 
                    className="text-[15px] md:text-base font-black text-blue-600 hover:text-blue-700 hover:underline transition-all bg-blue-50 hover:bg-blue-100 w-full rounded-2xl py-2.5 md:py-3 border border-blue-100"
                 >
                    회원가입 하기
                 </button>
              </div>

              <div className="pt-1 md:pt-2">
                <button 
                    type="submit" 
                    disabled={loading}
                    className="w-full py-3 md:py-4 bg-blue-600 text-white rounded-2xl font-black text-sm shadow-xl shadow-blue-100 hover:bg-blue-700 active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                    {loading ? <Loader2 className="animate-spin" size={18} /> : '로그인 접속'}
                </button>
              </div>
            </form>
          ) : mode === 'signup' ? (
            <div className="space-y-4">
                <button onClick={() => setMode('login')} className="flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-slate-600 mb-2">
                    <ArrowLeft size={14} /> 돌아가기
                </button>
                <form onSubmit={handleSignup} className="space-y-3 overflow-y-auto max-h-[360px] no-scrollbar pr-1">
                    <div className="grid grid-cols-2 gap-3">
                        <input type="text" placeholder="성명" required className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs" value={signupForm.name} onChange={e => setSignupForm({...signupForm, name: e.target.value})} />
                        <select className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs" value={signupForm.department} onChange={e => setSignupForm({...signupForm, department: e.target.value})}>
                            <option value="교무팀">교무팀</option>
                            <option value="재무팀">재무팀</option>
                            <option value="행정팀">행정팀</option>
                            <option value="기술팀">기술팀</option>
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <input type="text" placeholder="아이디 (ID)" required className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs" value={signupForm.id} onChange={e => setSignupForm({...signupForm, id: e.target.value})} />
                        <input 
                            type="tel" 
                            placeholder="휴대폰 번호" 
                            required 
                            className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs" 
                            value={signupForm.phone} 
                            onChange={(e) => setSignupForm({...signupForm, phone: formatPhone(e.target.value)})}
                            maxLength={13}
                        />
                    </div>
                    <input type="email" placeholder="이메일" required className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs" value={signupForm.email} onChange={e => setSignupForm({...signupForm, email: e.target.value})} />
                    <div className="grid grid-cols-2 gap-3">
                        <input type="password" placeholder="PIN" required className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs font-mono" value={signupForm.pin} onChange={e => setSignupForm({...signupForm, pin: e.target.value})} />
                        <input type="password" placeholder="PIN 확인" required className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs font-mono" value={signupForm.confirmPin} onChange={e => setSignupForm({...signupForm, confirmPin: e.target.value})} />
                    </div>
                    {error && <p className="text-[10px] font-bold text-rose-500 ml-1">{error}</p>}
                    <button type="submit" disabled={loading} className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-black text-sm hover:bg-indigo-700 transition-all mt-4">
                        {loading ? <Loader2 className="animate-spin mx-auto" /> : '회원가입 신청'}
                    </button>
                </form>
            </div>
          ) : (
            <div className="space-y-4">
                <button onClick={() => setMode('login')} className="flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-slate-600 mb-2">
                    <ArrowLeft size={14} /> 돌아가기
                </button>
                <div className="space-y-4">
                    {findStep === 1 ? (
                        <div className="space-y-3">
                            <input type="text" placeholder="성명" className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs" value={findName} onChange={e => setFindName(e.target.value)} />
                            <input type="email" placeholder="이메일" className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-xs" value={findEmail} onChange={e => setFindEmail(e.target.value)} />
                            <button onClick={handleSendCode} className="w-full py-4 bg-blue-600 text-white rounded-2xl font-black text-sm">인증번호 발송</button>
                        </div>
                    ) : findStep === 2 ? (
                        <div className="space-y-3">
                            <input type="text" placeholder="인증번호 6자리" className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-xl font-bold text-center tracking-widest" value={verificationCode} onChange={e => setVerificationCode(e.target.value)} />
                            <button onClick={handleVerifyCode} className="w-full py-4 bg-blue-600 text-white rounded-2xl font-black text-sm">인증 확인</button>
                        </div>
                    ) : (
                        <div className="text-center py-6">
                            <Check className="mx-auto text-emerald-500 mb-2" size={32} />
                            <p className="text-sm font-bold text-slate-700">인증이 완료되었습니다.</p>
                            <button onClick={() => setMode('login')} className="mt-4 text-blue-600 font-bold hover:underline">로그인으로 돌아가기</button>
                        </div>
                    )}
                </div>
            </div>
          )}

          <div className="mt-auto pt-3 md:pt-8 flex items-center justify-between border-t border-slate-50">
             <button onClick={() => setShowSettings(true)} className="p-2 text-slate-300 hover:text-slate-500 hover:bg-slate-50 rounded-full transition-all">
                <SettingsIcon size={18} />
             </button>
             <div className="flex gap-4">
                <button type="button" onClick={() => window.dispatchEvent(new Event('trigger-pwa-install'))} className="text-[10px] font-bold text-slate-400 hover:text-slate-600 flex items-center gap-1">
                    <Smartphone size={12} /> 모바일 앱 설치
                </button>
                <button type="button" onClick={() => window.dispatchEvent(new Event('trigger-pwa-install'))} className="text-[10px] font-bold text-slate-400 hover:text-slate-600 flex items-center gap-1">
                    <Download size={12} /> 데스크탑 버전
                </button>
             </div>
          </div>
        </div>

        {/* Right Side */}
        <div className="hidden md:flex w-1/2 bg-slate-900 relative items-center justify-center p-12">
            <img src="https://images.unsplash.com/photo-1497215728101-856f4ea42174?q=80&w=2300&auto=format&fit=crop" className="absolute inset-0 w-full h-full object-cover opacity-40" alt="Building" />
            <div className="absolute inset-0 bg-gradient-to-br from-blue-600/40 to-indigo-900/80"></div>
            <div className="relative z-10 text-center text-white">
                <div className="bg-white/10 backdrop-blur-xl p-8 rounded-[3rem] border border-white/20 inline-block mb-10 shadow-2xl">
                    <ShieldCheck size={64} />
                </div>
                <h2 className="text-4xl font-black mb-4 tracking-tighter">Unified Office<br/>Management</h2>
                <p className="text-blue-100 text-sm font-medium opacity-80 leading-relaxed">
                    너의 행사를 여호와께 맡기라<br/>
                    그리하면 네가 경영하는 것이 이루어지리라<br/>
                    <span className="text-xs opacity-60 mt-2 block">- 잠언 16:3 -</span>
                </p>
            </div>
        </div>

        {/* Settings Modal */}
        {showSettings && (
            <div className="absolute inset-0 bg-white/95 backdrop-blur-md z-[100] flex items-center justify-center p-6 animate-in fade-in duration-300">
                <div className="w-full max-w-sm space-y-6">
                    <div className="text-center">
                        <LinkIcon className="mx-auto text-blue-600 mb-4" size={32} />
                        <h2 className="text-xl font-black text-slate-900">서버 연결 설정</h2>
                        <p className="text-sm text-slate-400 font-medium">Google Apps Script URL을 입력하세요.</p>
                    </div>
                    <div className="space-y-4">
                        <input 
                            type="text" 
                            className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl text-xs font-mono outline-none focus:ring-2 focus:ring-blue-600/20" 
                            value={settingUrl}
                            onChange={e => setSettingUrl(e.target.value)}
                            placeholder="https://script.google.com/..."
                        />
                        <div className="flex gap-2">
                            <button onClick={handleTestConnection} className="flex-1 py-3 bg-white border border-slate-100 rounded-xl font-bold text-sm text-slate-600 hover:bg-slate-50">
                                {testStatus === 'testing' ? '테스트 중...' : '연결 테스트'}
                            </button>
                            <button onClick={handleSaveSettings} disabled={testStatus !== 'success'} className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-bold text-sm disabled:opacity-50">
                                저장하기
                            </button>
                        </div>
                    </div>
                    <button onClick={() => setShowSettings(false)} className="w-full text-sm font-bold text-slate-400">닫기</button>
                </div>
            </div>
        )}

        {/* Session Conflict Modal */}
        {showSessionConflict && (
            <div className="absolute inset-0 bg-white/95 backdrop-blur-md z-[100] flex items-center justify-center p-6 animate-in fade-in duration-300">
                <div className="w-full max-w-sm text-center">
                    <AlertCircle className="mx-auto text-amber-500 mb-4" size={48} />
                    <h2 className="text-xl font-black text-slate-900 mb-2">이미 다른 기기에서 접속 중</h2>
                    <p className="text-sm text-slate-500 font-medium mb-8 leading-relaxed">기존 기기의 접속을 종료하고<br/>현재 기기에서 강제로 로그인 하시겠습니까?</p>
                    <div className="flex gap-3">
                        <button onClick={() => { setShowSessionConflict(false); proceedLogin(pendingUser, true); }} className="flex-1 py-4 bg-blue-600 text-white rounded-2xl font-black text-sm shadow-xl shadow-blue-100">강제 로그인</button>
                        <button onClick={() => setShowSessionConflict(false)} className="flex-1 py-4 bg-white border border-slate-100 rounded-2xl font-black text-sm text-slate-600">취소</button>
                    </div>
                </div>
            </div>
        )}

      </div>
    </div>
  );
};

export default Login;
