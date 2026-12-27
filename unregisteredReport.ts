import { notifyTelegram } from './telegramNotify';

/**
 * 미등록 현황 자동 전송
 *  - 이 기기에서 처음 한 번: ERP 를 사용하기 시작한 지 5분 뒤
 *  - 그 이후: 로그인할 때마다 바로
 *
 * 저장값: 없음 = 아직 시작 전, 숫자 = 첫 전송 예정 시각, 'done' = 첫 전송 완료
 */
const KEY = 'EDUPRO_UNREGISTERED_REPORT';
const FIRST_DELAY = 5 * 60 * 1000;

const read = (): string | null => {
  try { return localStorage.getItem(KEY); } catch { return 'done'; }
};
const write = (value: string) => {
  try { localStorage.setItem(KEY, value); } catch { /* 저장소를 쓸 수 없으면 무시 */ }
};

/** 로그인 직후 호출. 첫 전송이 끝난 뒤부터 로그인할 때마다 보냄 */
export const reportOnLogin = () => {
  if (read() === 'done') notifyTelegram('notify-unregistered');
};

/** 로그인 상태인 동안 첫 전송을 예약. 새로고침해도 남은 시간이 이어짐. 반환값은 예약 취소 함수 */
export const scheduleFirstReport = (): (() => void) => {
  const saved = read();
  if (saved === 'done') return () => {};
  const now = Date.now();
  const due = Number(saved) > 0 ? Math.min(Number(saved), now + FIRST_DELAY) : now + FIRST_DELAY;
  write(String(due));

  const timer = setTimeout(async () => {
    if (read() === 'done') return; // 다른 창에서 이미 보냄
    write('done');
    const sent = await notifyTelegram('notify-unregistered');
    if (!sent) write(String(Date.now() + FIRST_DELAY)); // 실패하면 다음 접속 때 다시 시도
  }, Math.max(0, due - now));
  return () => clearTimeout(timer);
};
