import React, { useState, useEffect } from 'react';
import { Share2, Smartphone, Copy, CheckCircle, ExternalLink, Monitor, ArrowUpRight, Zap } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

const InAppBrowserOverlay: React.FC = () => {
    const [isVisible, setIsVisible] = useState(false);
    const [platform, setPlatform] = useState<'ios' | 'android' | 'other'>('other');
    const [copied, setCopied] = useState(false);
    const [isPWA, setIsPWA] = useState(false);

    useEffect(() => {
        const ua = window.navigator.userAgent.toLowerCase();
        const isInApp = /kakaotalk|line|instagram|fban|fbav|naver|band|threads|micromessenger|telegrambot|telegram/i.test(ua);
        const isStandalone = (window.navigator as any).standalone || window.matchMedia('(display-mode: standalone)').matches;
        
        setIsPWA(isStandalone);

        if (isInApp && !isStandalone) {
            setIsVisible(true);
            if (/iphone|ipad|ipod/.test(ua)) setPlatform('ios');
            else if (/android/.test(ua)) setPlatform('android');
        }
    }, []);

    const handleCopyLink = () => {
        const url = "https://super-worship-j-erp-ver2-5-992632908217.us-west1.run.app";
        if (navigator.clipboard) {
            navigator.clipboard.writeText(url).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 3000);
            });
        } else {
            const textArea = document.createElement("textarea");
            textArea.value = url;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
            setCopied(true);
            setTimeout(() => setCopied(false), 3000);
        }
    };

    const handleAndroidOpenChrome = () => {
        // Intent URL for Android to force open Chrome
        const targetUrl = "super-worship-j-erp-ver2-5-992632908217.us-west1.run.app";
        const intentUrl = `intent://${targetUrl}#Intent;scheme=https;package=com.android.chrome;end`;
        window.location.href = intentUrl;
    };

    if (!isVisible || isPWA) return null;

    return (
        <AnimatePresence>
            <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="fixed inset-0 z-[9999] bg-slate-900/95 backdrop-blur-xl flex flex-col items-center justify-center p-6 text-white text-center"
            >
                <motion.div 
                    initial={{ scale: 0.9, y: 20 }}
                    animate={{ scale: 1, y: 0 }}
                    className="max-w-md w-full space-y-8"
                >
                    <div className="relative">
                        <div className="w-20 h-20 bg-blue-600 rounded-3xl mx-auto flex items-center justify-center shadow-2xl shadow-blue-500/20 ring-4 ring-white/10 overflow-hidden mb-6">
                            <img src="/icon.png" alt="App Icon" className="w-16 h-16 rounded-2xl" />
                        </div>
                        <div className="absolute -top-2 -right-2 bg-amber-400 text-slate-900 text-[10px] font-black px-2 py-0.5 rounded-full shadow-lg">
                            PWA SUPPORTED
                        </div>
                    </div>

                    <div className="space-y-3">
                        <h2 className="text-2xl font-black tracking-tight leading-tight">
                            잠깐! <span className="text-amber-400">외부 브라우저</span>에서<br />실행이 필요합니다.
                        </h2>
                        <p className="text-slate-400 text-sm leading-relaxed px-4">
                            카카오톡, 텔레그램 등의 인앱 브라우저에서는 앱 설치가 제한됩니다. <span className="text-blue-400 font-bold">전용 앱 설치</span>를 위해 Chrome이나 Safari로 이동해 주세요.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                        {platform === 'android' ? (
                            <button 
                                onClick={handleAndroidOpenChrome}
                                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-4 px-6 rounded-2xl shadow-xl shadow-blue-600/20 flex items-center justify-center gap-3 transition-all active:scale-95 group"
                            >
                                <ExternalLink size={20} className="group-hover:rotate-12 transition-transform" />
                                Chrome 브라우저로 열기
                            </button>
                        ) : (
                            <div className="bg-white/5 border border-white/10 p-5 rounded-3xl space-y-4">
                                <div className="flex items-center gap-3 text-left">
                                    <div className="w-10 h-10 bg-slate-800 rounded-xl flex items-center justify-center text-blue-400 shrink-0">
                                        <ArrowUpRight size={20} />
                                    </div>
                                    <div>
                                        <p className="text-xs font-black text-slate-500 uppercase tracking-widest">iOS 사용자 안내</p>
                                        <p className="text-xs text-slate-300">우측 상단 메뉴(⋯) 혹은 하단 아이콘을 눌러 <br /><b className="text-white">'Safari로 열기'</b>를 선택해 주세요.</p>
                                    </div>
                                </div>
                            </div>
                        )}

                        <div className="flex gap-3">
                            <button 
                                onClick={handleCopyLink}
                                className={`flex-1 font-black py-4 px-6 rounded-2xl flex items-center justify-center gap-3 transition-all active:scale-95 border ${
                                    copied ? 'bg-emerald-600 border-emerald-500' : 'bg-slate-800 border-slate-700 hover:bg-slate-700 shadow-lg shadow-black/20'
                                }`}
                            >
                                {copied ? <CheckCircle size={20} /> : <Copy size={20} />}
                                {copied ? "주소 복사 완료!" : "주소 복제하기"}
                            </button>
                        </div>
                    </div>

                    <div className="pt-8">
                        <button 
                            onClick={() => setIsVisible(false)}
                            className="text-slate-500 hover:text-slate-300 text-xs font-bold transition-colors underline underline-offset-4"
                        >
                            그냥 계속 진행하기
                        </button>
                    </div>

                    {platform === 'android' && (
                        <div className="mt-4 flex items-center justify-center gap-3 opacity-40">
                            <Zap size={14} className="text-blue-400" />
                            <span className="text-[10px] font-black uppercase tracking-widest">Android Auto-Redirect Protocol Active</span>
                        </div>
                    )}
                </motion.div>
            </motion.div>
        </AnimatePresence>
    );
};

export default InAppBrowserOverlay;
