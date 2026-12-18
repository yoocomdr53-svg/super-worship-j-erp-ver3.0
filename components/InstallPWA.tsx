import React, { useState, useEffect } from 'react';
import { Download, X, Smartphone, Monitor, ShieldCheck, Zap, CheckCircle, CheckCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { sheetService } from '../sheetService';

export const InstallPWA: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [platform, setPlatform] = useState<'ios' | 'android' | 'desktop'>('desktop');
  const [copied, setCopied] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    // Check if in iframe
    setIsInIframe(window.self !== window.top);

    const ua = window.navigator.userAgent.toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    const isAndroid = /android/.test(ua);
    const isWindows = /windows/.test(ua);
    
    // In-App browser detection
    const isInApp = /kakaotalk|line|instagram|fban|fbav|naver|band|threads|micromessenger/i.test(ua);
    setIsInAppBrowser(isInApp);

    if (isIOS) setPlatform('ios');
    else if (isAndroid) setPlatform('android');
    else setPlatform('desktop');

    const handleBeforeInstallPrompt = (e: any) => {
      console.log('beforeinstallprompt event fired');
      e.preventDefault();
      setDeferredPrompt(e);
      setShowBanner(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    
    const handleAppInstalled = () => {
      console.log('App was installed');
      setDeferredPrompt(null);
      setShowBanner(false);
    };
    window.addEventListener('appinstalled', handleAppInstalled);
    
    // Listen for manual trigger from Login screen
    const handleManualTrigger = () => {
      setShowBanner(true);
    };
    window.addEventListener('trigger-pwa-install', handleManualTrigger);

    // Initial check: if already installed, don't show
    const isStandalone = (window.navigator as any).standalone || window.matchMedia('(display-mode: standalone)').matches;
    
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('trigger-pwa-install', handleManualTrigger);
    };
  }, []);

  const copyToClipboard = async (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      } else {
        // Fallback for non-secure context or older browsers
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-9999px";
        textArea.style.top = "0";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
          const successful = document.execCommand('copy');
          document.body.removeChild(textArea);
          return successful;
        } catch (err) {
          document.body.removeChild(textArea);
          return false;
        }
      }
    } catch (err) {
      return false;
    }
  };

  const handleInstallClick = async () => {
    // 1. Google Apps Script URL 자동 복사
    const gasUrl = sheetService.getUrl();
    const targetUrl = gasUrl || window.location.origin;
    
    const success = await copyToClipboard(targetUrl);
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }

    // 0. Iframe Check
    if (isInIframe) {
      alert("⚠️ 현재 환경(미리보기 프레임)에서는 앱 설치가 제한됩니다.\n\n우측 상단의 '새 창으로 열기' 버튼을 눌러 전체화면 브라우저에서 접속한 뒤 설치해 주세요.");
      return;
    }

    // In-app browser handling
    if (isInAppBrowser) {
      alert("현재 인앱 브라우저(카카오톡/텔레그램 등)에서는 앱 설치가 제한됩니다.\n\n우측 상단 메뉴(⋮)를 눌러 '다른 브라우저로 열기' 또는 'Chrome/Safari로 열기'를 선택해 주세요.");
      return;
    }

    // 2. 설치 프롬프트 실행 (안드로이드/데스크톱)
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        console.log(`User response to install prompt: ${outcome}`);
        setDeferredPrompt(null);
        if (outcome === 'accepted') {
          setShowBanner(false);
          alert("앱 설치가 수락되었습니다. 바탕화면의 아이콘을 확인해 주세요.");
        }
      } catch (err) {
        console.error('Install prompt error:', err);
      }
    } else {
      // iOS or manual guide
      if (platform === 'ios') {
        alert("아이폰 Safari 하단의 공유 아이콘(↑)을 누르고 '홈 화면에 추가'를 클릭하세요.");
      } else if (platform === 'desktop') {
        alert("윈도우(PC) 설치 안내:\n\n1. 브라우저 주소창 우측 끝에 '설치(⊕)' 아이콘이 있다면 클릭하세요.\n2. 이미 설치된 경우 '앱에서 열기' 아이콘이 나타납니다.\n3. 아이콘이 안 보인다면 메뉴(⋮) -> '앱 설치'를 선택하세요.\n\n사용 중인 브라우저가 Chrome 또는 Edge인지 확인해 주세요.");
      } else {
        alert("브라우저 메뉴에서 '앱 설치' 또는 '홈 화면에 추가'를 선택해 주세요.");
      }
    }
  };

  if (!showBanner) return null;

  return (
    <AnimatePresence>
      <motion.div 
        initial={{ y: 100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 100, opacity: 0 }}
        className="fixed bottom-24 left-4 right-4 z-[999] lg:bottom-8 lg:right-8 lg:left-auto lg:w-96"
      >
        <div className="bg-white rounded-2xl shadow-2xl border border-blue-100 overflow-hidden">
          {/* Success Badge */}
          {copied && (
            <motion.div 
              initial={{ height: 0 }} 
              animate={{ height: 'auto' }}
              className="bg-blue-600 text-white text-[11px] font-bold py-2 px-4 flex items-center justify-center gap-2"
            >
              <CheckCircle size={14} /> 서버와 연결 성공 (복사완료)
            </motion.div>
          )}

          <div className="bg-blue-600 p-4 flex items-center justify-between text-white">
            <div className="flex items-center gap-2">
              <Download size={20} />
              <span className="font-bold text-sm">App 설치 안내</span>
            </div>
            <button onClick={() => setShowBanner(false)} className="p-1 hover:bg-blue-500 rounded-lg transition-colors">
              <X size={18} />
            </button>
          </div>
          
          <div className="p-5 space-y-4">
            {isInAppBrowser && (
              <div className="bg-rose-50 border border-rose-100 p-3.5 rounded-xl animate-in shake duration-500">
                <p className="text-[11px] text-rose-600 font-bold leading-relaxed mb-2 flex items-center gap-2">
                  <Monitor size={14} /> 현재 인앱 브라우저를 사용 중입니다.
                </p>
                <p className="text-[10px] text-slate-500 leading-normal">
                  카카오톡/텔레그램에서는 직접 설치가 안 됩니다. 우측 상단 <b>'브라우저(Chrome/Safari)로 열기'</b>를 선택하시면 자동으로 설치가 시작됩니다.
                </p>
              </div>
            )}

            <div className="flex gap-4">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-blue-50 flex items-center justify-center shrink-0 border border-blue-100 shadow-inner">
                <img src="/icon.png" alt="Icon" className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl" />
              </div>
              <div className="flex-1 overflow-hidden">
                <h4 className="font-bold text-slate-800 text-sm truncate">Super j Worship ERP</h4>
                <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 leading-tight sm:leading-relaxed">
                  모바일 홈 화면에 추가하여 앱처럼 편리하게 사용하세요. 서버 주소는 자동으로 복사됩니다.
                </p>
              </div>
            </div>

            {platform === 'ios' ? (
              <div className="space-y-3">
                <button 
                  onClick={async () => {
                    const gasUrl = sheetService.getUrl();
                    const success = await copyToClipboard(gasUrl || window.location.origin);
                    if (success) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 3000);
                    }
                  }}
                  className={`w-full font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 text-xs transition-all active:scale-95 shadow-sm border ${
                    copied ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  {copied ? <CheckCircle size={16} /> : <Zap size={16} className="text-amber-500" />}
                  {copied ? "서버 URL 복사 완료" : "구글 서버 URL 복사하기"}
                </button>
                
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2.5">
                  <p className="text-[11px] font-bold text-slate-600 flex items-center gap-2">
                    <Smartphone size={14} className="text-blue-500" /> iOS 설치 방법 (Safari 전용)
                  </p>
                  <ol className="text-[10px] text-slate-500 space-y-1 list-decimal pl-4">
                    <li>Safari 하단의 <b>공유 버튼(↑)</b>을 누릅니다.</li>
                    <li>목록에서 <b>'홈 화면에 추가'</b>를 선택합니다.</li>
                    <li>설치 후 바탕화면 전용 앱으로 접속하세요.</li>
                  </ol>
                </div>
              </div>
            ) : platform === 'desktop' ? (
              <div className="space-y-3">
                <button 
                   onClick={handleInstallClick}
                   className={`w-full font-bold py-3.5 px-4 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 text-sm ${
                     copied ? 'bg-blue-600 text-white shadow-blue-100' : 'bg-slate-900 border border-slate-800 text-white hover:bg-slate-800'
                   }`}
                >
                   {deferredPrompt ? <Download size={18} /> : (copied ? <CheckCheck size={18} /> : <Zap size={18} className="text-amber-400" />)}
                   {deferredPrompt ? "전용 앱 설치하기 (권장)" : (copied ? "서버 URL 복사 성공" : "지금 바로 Web 앱 설치")}
                </button>
                
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 space-y-2">
                   <p className="text-[10px] font-bold text-slate-500 flex items-center gap-2 uppercase tracking-tight">
                     <Monitor size={12} className="text-blue-500" /> Windows / Desktop 설치
                   </p>
                   <p className="text-[10px] text-slate-400 leading-normal">
                     주소창 끝의 <b>⊕(설치)</b> 아이콘을 클릭하거나 브라우저 설정 메뉴에서 <b>'앱 설치'</b>를 선택하면 바탕화면에 아이콘이 생성됩니다.
                   </p>
                </div>
              </div>
            ) : (
              <button 
                onClick={handleInstallClick}
                className={`w-full font-bold py-3.5 px-4 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 text-sm ${
                  copied ? 'bg-blue-600 text-white shadow-blue-100' : 'bg-blue-600 hover:bg-blue-700 text-white md:shadow-blue-100'
                }`}
              >
                {copied ? <CheckCircle size={18} /> : (isInAppBrowser ? <Monitor size={18} /> : <Download size={18} />)}
                {copied ? "서버 URL 복사 완료" : (isInAppBrowser ? "설치 안내 확인하기" : "지금 바로 앱 설치하기")}
              </button>
            )}

            <div className="flex items-center justify-center gap-4 pt-1">
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-medium">
                <ShieldCheck size={14} className="text-emerald-500" /> 보안 연결됨
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-medium">
                <Zap size={14} className="text-amber-500" /> 고성능 앱 모드
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
};
