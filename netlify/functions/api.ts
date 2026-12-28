import { handleApi } from '../../api/_lib/core.js';

/**
 * Netlify Function: /api/* → /.netlify/functions/api (netlify.toml 의 redirects 참고)
 * 라우트 이름은 URL 의 마지막 경로 조각입니다. (예: /api/notify-login → notify-login)
 */
export default async (req: Request): Promise<Response> => {
  const route = new URL(req.url).pathname.split('/').filter(Boolean).pop() || '';
  let body: unknown = {};
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    try { body = await req.json(); } catch { body = {}; }
  }
  const out = await handleApi(route, req.method, body, { headers: Object.fromEntries(req.headers) });
  return new Response(JSON.stringify(out.body), {
    status: out.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
