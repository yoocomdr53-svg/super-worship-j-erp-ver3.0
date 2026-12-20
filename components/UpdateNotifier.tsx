import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';

/**
 * 새 버전 알림
 * 화면을 오래 켜 두면 예전 프로그램이 계속 돌아가서, 고친 기능(예: 출석 시간 저장)이 적용되지 않습니다.
 * 5분마다·화면으로 돌아올 때 사이트의 최신 버전을 확인하고,
 * 바뀌었으면 위쪽에 [새로고침] 안내를 띄웁니다. (입력 중이 아니면 화면 복귀 시 자동 새로고침)
 */
const currentBundle = () => {
  const s = Array.from(document.querySelectorAll('script[src]')).map(el => (el as HTMLScriptElement).src).find(src => src.includes('/assets/'));
  return s ? new URL(s).pathname : '';
};

const UpdateNotifier: React.FC = () => {
  const [hasUpdate, setHasUpdate] = useState(false);

  useEffect(() => {
    const mine = currentBundle();
    if (!mine) return; // 개발 모드 등
    let stopped = false;
    const check = async (autoReload: boolean) => {
      try {
        const html = await fetch(`/?v=${Date.now()}`, { cache: 'no-store' }).then(r => r.text());
        const latest = (html.match(/\/assets\/[^"']+\.js/) || [])[0];
        if (!stopped && latest && latest !== mine) {
          const typing = document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
          if (autoReload && !typing) window.location.reload();
          else setHasUpdate(true);
        }
      } catch (e) { /* 오프라인 등은 무시 */ }
    };
    const t = window.setInterval(() => check(false), 5 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === 'visible') check(true); };
    document.addEventListener('visibilitychange', onVisible);
    check(false);
    return () => { stopped = true; window.clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  if (!hasUpdate) return null;
  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] bg-slate-900 text-white rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3 text-sm font-bold no-print">
      <span>새 버전이 있습니다. 새로고침해야 최신 기능이 적용됩니다.</span>
      <button onClick={() => window.location.reload()} className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 flex items-center gap-1"><RefreshCw size={14} /> 새로고침</button>
    </div>
  );
};

export default UpdateNotifier;
