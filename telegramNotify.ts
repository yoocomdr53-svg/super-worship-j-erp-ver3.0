type NotifyRoute = 'notify-student' | 'notify-lead' | 'notify-registration' | 'notify-unregistered';

/**
 * 텔레그램 봇 알림 요청 (봇 토큰은 서버 함수에만 있음).
 * 알림이 실패해도 등록 작업에는 영향을 주지 않습니다. 실제로 전송되면 true.
 */
export const notifyTelegram = async (route: NotifyRoute, data: Record<string, unknown> = {}): Promise<boolean> => {
  try {
    const res = await fetch(`/api/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      keepalive: true,
    });
    const result = await res.json();
    if (!result?.sent) console.warn('[Telegram] 알림이 전송되지 않았습니다.', route, result);
    return !!result?.sent;
  } catch (e) {
    console.warn('[Telegram] 알림 요청 실패', route, e);
    return false;
  }
};
