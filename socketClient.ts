import { io as rawIo, Socket } from 'socket.io-client';

export type { Socket };

/**
 * 실시간 소켓 연결 래퍼.
 *
 * - VITE_SOCKET_URL 이 있으면 → 해당 주소(별도 Node 서버: server.ts)로 연결
 * - 없고 Vercel/Netlify 빌드이면 → 소켓 서버가 없으므로 연결을 시도하지 않음(오류 반복 방지)
 * - 그 외(로컬 npm run dev, Render 등 Express 서버 통합 배포) → 기존처럼 같은 주소로 연결
 */
declare const __SERVERLESS__: boolean;

const SOCKET_URL: string = ((import.meta as any).env?.VITE_SOCKET_URL || '').trim();
const IS_SERVERLESS: boolean = typeof __SERVERLESS__ !== 'undefined' && __SERVERLESS__;

export const io = (): Socket => {
  if (SOCKET_URL) return rawIo(SOCKET_URL, { transports: ['websocket', 'polling'] });
  if (IS_SERVERLESS) return rawIo({ autoConnect: false, reconnection: false });
  return rawIo();
};
