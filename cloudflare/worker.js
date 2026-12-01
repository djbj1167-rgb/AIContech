// Cloudflare Workers 진입점
// - 정적 화면(public/)은 Workers Assets로, API와 로그인 판단은 Durable Object 안에서 돌아가는 Express 앱이 맡는다.
// - Durable Object의 SQLite(동기 API)를 DB로 쓰므로 server/ 의 서비스 코드를 거의 그대로 재사용한다.
// - 비밀 값(GEMINI_API_KEY, BTI_SERVICE_KEY, SEED_*)은 Cloudflare 대시보드의 Secret으로만 넣는다.
import http from 'node:http';
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import schemaSql from '../server/db/schema.sql';

const PORT = 8080;

export class AppDO extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // 초기화가 끝나기 전에는 요청을 받지 않는다.
    ctx.blockConcurrencyWhile(async () => {
      // 서버 코드는 process.env를 읽으므로 Worker 바인딩(변수·Secret)을 옮겨 둔다. 서버 모듈을 불러오기 전에 해야 한다.
      for (const [k, v] of Object.entries(env)) if (typeof v === 'string') process.env[k] = v;
      globalThis.__CF = { storage: ctx.storage, schema: schemaSql };

      const { createApp } = await import('../server/app.js');
      const { q } = await import('../server/db/index.js');

      // 사용자가 한 명도 없고 AUTO_SEED=true면 예시 계정·데이터를 만든다. 비밀번호는 Secret에서만 받는다.
      if (process.env.AUTO_SEED === 'true' && q.get('SELECT COUNT(*) AS n FROM users').n === 0) {
        const adminPassword = process.env.SEED_ADMIN_PASSWORD;
        const fieldPassword = process.env.SEED_FIELD_PASSWORD;
        if (adminPassword && fieldPassword && adminPassword.length >= 10 && fieldPassword.length >= 10) {
          const { seedDatabase } = await import('../server/db/seed.js');
          seedDatabase({ adminPassword, fieldPassword });
          console.log('예시 계정과 데이터를 만들었습니다. (admin, admin-a, worker1~3)');
        } else {
          console.error('AUTO_SEED=true 이려면 SEED_ADMIN_PASSWORD, SEED_FIELD_PASSWORD(각 10자 이상) Secret이 필요합니다.');
        }
      }

      const { purgeExpiredSessions } = await import('../server/middleware/auth.js');
      const { resumePendingAnalyses } = await import('../server/services/ai/index.js');
      purgeExpiredSessions();
      resumePendingAnalyses();

      http.createServer(createApp({ serveStatic: false })).listen(PORT);
    });
  }

  fetch(request) {
    return handleAsNodeRequest(PORT, request);
  }
}

/* ---------------- Worker ---------------- */

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

// 로그인·역할 확인이 필요한 화면. need: guest(로그인 전) | any(로그인한 모두) | field | admin
const PAGES = [
  ['/login', 'guest'],
  ['/field', 'field'],
  ['/admin', 'admin'],
  ['/bti', 'any'],
];

function withSecurityHeaders(res) {
  const r = new Response(res.body, res);
  r.headers.set('Content-Security-Policy', CSP);
  r.headers.set('X-Content-Type-Options', 'nosniff');
  r.headers.set('X-Frame-Options', 'DENY');
  r.headers.set('Referrer-Policy', 'same-origin');
  return r;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    const stub = env.APP.get(env.APP.idFromName('main'));

    // API, 상태 확인, 첫 화면 리다이렉트는 Express 앱이 처리한다.
    if (p.startsWith('/api/') || p === '/healthz' || p === '/') {
      const headers = new Headers(request.headers);
      // 로그인 시도 제한이 사용자별로 동작하도록 실제 접속 IP를 넘긴다. (클라이언트가 보낸 값은 덮어쓴다.)
      headers.set('x-forwarded-for', request.headers.get('cf-connecting-ip') || '0.0.0.0');
      headers.set('x-forwarded-proto', 'https');
      return stub.fetch(new Request(request, { headers }));
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method Not Allowed', { status: 405 });

    let assetPath = p;
    const page = PAGES.find(([prefix]) => p === prefix || p.startsWith(prefix + '/'));
    if (page) {
      const [prefix, need] = page;
      const gate = await stub.fetch(new Request(new URL('/__gate?need=' + need, url), { headers: { cookie: request.headers.get('cookie') || '' } }));
      if (gate.status !== 204) return gate; // 302(로그인·홈으로 이동) 등은 그대로 돌려준다.
      if (p === prefix || p === prefix + '/') assetPath = prefix + '/index.html';
    }

    const res = await env.ASSETS.fetch(new Request(new URL(assetPath, url), request));
    return withSecurityHeaders(res);
  },
};
