import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * 데이터 불러오기·저장 진행 막대 (막대 + 몇 %)
 * 구글시트는 한 번에 통째로 답을 주어 중간 진행량을 알 수 없으므로, 지난번에 걸린 시간을 기억해 두고
 * 그 속도에 맞춰 막대를 채웁니다. 실제로 끝나기 전에는 99%를 넘지 않고, 끝나면 100%가 됩니다.
 */
const TIME_KEY = 'EDUPRO_LOAD_MS_';
const DEFAULT_MS = 4000;
const SHOW_AFTER = 150; // 저장해 둔 데이터로 바로 열리면 막대를 띄우지 않음
const DONE_HOLD = 350;  // 100%를 잠깐 보여 준 뒤 닫음

const expectedMs = (id: string) => {
  try { return Math.min(30000, Math.max(600, Number(localStorage.getItem(TIME_KEY + id)) || DEFAULT_MS)); } catch (e) { return DEFAULT_MS; }
};
const rememberMs = (id: string, ms: number) => {
  try { localStorage.setItem(TIME_KEY + id, String(Math.round((expectedMs(id) + ms) / 2))); } catch (e) {}
};
const estimate = (elapsed: number, expected: number) =>
  elapsed < expected ? (elapsed / expected) * 90 : 90 + 9 * (1 - Math.exp(-(elapsed - expected) / expected));

const CSS = `
.lb-fill{background:repeating-linear-gradient(-45deg,#2563eb 0 10px,#60a5fa 10px 20px);background-size:28.28px 100%;animation:lb-move .7s linear infinite}
.lb-gear{animation:lb-spin 4s linear infinite}
.lb-gear.back{animation:lb-spin 2.4s linear infinite reverse}
@keyframes lb-move{to{background-position:28.28px 0}}
@keyframes lb-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.lb-fill,.lb-gear,.lb-gear.back{animation:none}}
`;

const Gear: React.FC<{ size: number; back?: boolean }> = ({ size, back }) => (
  <svg width={size} height={size} viewBox="-50 -50 100 100" className={`lb-gear ${back ? 'back' : ''}`} fill="currentColor">
    {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => <rect key={deg} x={-9} y={-48} width={18} height={20} rx={3} transform={`rotate(${deg})`} />)}
    <path fillRule="evenodd" d="M0-36a36 36 0 1 0 0 72a36 36 0 1 0 0-72ZM0-15a15 15 0 1 1 0 30a15 15 0 1 1 0-30Z" />
  </svg>
);

interface Props {
  /** 화면별 이름 (걸린 시간을 따로 기억) */
  id: string;
  show: boolean;
  title?: string;
  detail?: string;
  /** 실제 진행률을 아는 작업(저장·업로드)은 직접 넘김 */
  progress?: number;
  /** overlay: 화면 가운데 창 / inline: 화면 안의 막대 / page: 프로그램 시작 화면 */
  variant?: 'overlay' | 'inline' | 'page';
}

const LoadingBar: React.FC<Props> = ({ id, show, title = '데이터 불러오는 중...', detail = '구글시트에서 최신 데이터를 가져옵니다.', progress, variant = 'overlay' }) => {
  const [visible, setVisible] = useState(false);
  const [done, setDone] = useState(false);
  const [value, setValue] = useState(0);
  const text = useRef({ title, detail });
  if (show) text.current = { title, detail };
  const given = progress !== undefined;

  useEffect(() => {
    if (!show) return;
    const startedAt = Date.now();
    const expected = expectedMs(id);
    setDone(false);
    setValue(0);
    const showTimer = window.setTimeout(() => setVisible(true), variant === 'page' ? 0 : SHOW_AFTER);
    const tick = window.setInterval(() => setValue(estimate(Date.now() - startedAt, expected)), 80);
    return () => {
      window.clearTimeout(showTimer);
      window.clearInterval(tick);
      const took = Date.now() - startedAt;
      if (!given && took > SHOW_AFTER) rememberMs(id, took);
    };
  }, [show, id, given, variant]);

  useEffect(() => {
    if (show || !visible) return;
    setDone(true);
    const t = window.setTimeout(() => { setVisible(false); setDone(false); }, DONE_HOLD);
    return () => window.clearTimeout(t);
  }, [show, visible]);

  if (!visible && !(variant === 'page' && show)) return null;

  const percent = done ? 100 : Math.min(100, Math.max(0, Math.floor(progress ?? value)));
  const body = (
    <div className="w-full text-center" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={text.current.title}>
      <style>{CSS}</style>
      {variant !== 'inline' && (
        <div className="flex items-end justify-center mb-4 text-slate-900" aria-hidden="true">
          <Gear size={30} back />
          <Gear size={56} />
          <Gear size={24} back />
        </div>
      )}
      <p className="text-lg font-black text-slate-900 tracking-widest mb-2">{percent >= 100 ? '완료!' : 'LOADING...'} <span className="text-blue-600 tabular-nums tracking-normal">{percent}%</span></p>
      <div className="h-9 w-full bg-white rounded-full border-[3px] border-slate-900 p-1">
        <div className="lb-fill h-full rounded-full transition-[width] duration-150 ease-linear" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-sm font-bold text-slate-700 mt-3">{percent >= 100 ? '완료되었습니다!' : text.current.title}</p>
      <p className="text-xs font-medium text-slate-500 mt-1">{text.current.detail}</p>
    </div>
  );

  if (variant === 'inline') return <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm no-print">{body}</div>;
  if (variant === 'page') {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-6 bg-[#f8fafc] p-6">
        <p className="text-slate-700 font-black text-xl tracking-tight">Super j Worship ERP</p>
        <div className="w-full max-w-md bg-white p-7 rounded-3xl border border-slate-200 shadow-sm">{body}</div>
      </div>
    );
  }
  // 화면 전환 효과가 있는 메뉴 안에서도 창 전체를 덮도록 문서 맨 위에 그림
  return createPortal(
    <div className="fixed inset-0 z-[300] bg-black/50 backdrop-blur-sm flex items-center justify-center p-6 no-print">
      <div className="w-full max-w-md bg-white p-7 rounded-3xl shadow-2xl border border-slate-100">{body}</div>
    </div>,
    document.body
  );
};

export default LoadingBar;
