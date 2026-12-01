import path from 'node:path';
import express from 'express';
import { config } from './config/index.js';
import { jsonBody } from './lib/http.js';
import { homeFor, authRoutes } from './routes/auth.routes.js';
import { pageGate, loadUser } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { requireNonFormBody, securityHeaders } from './middleware/security.js';
import { adminRoutes } from './routes/admin/index.js';
import { btiRoutes } from './routes/bti.routes.js';
import { commonRoutes } from './routes/common.routes.js';
import { fieldRoutes } from './routes/field/index.js';
import { filesRoutes } from './routes/files.routes.js';

/**
 * @param {{ serveStatic?: boolean }} opts serveStatic=false 이면 화면·정적 파일은 서버가 아니라 호출한 쪽(Cloudflare Worker)이 내려준다.
 */
export function createApp({ serveStatic = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // 프록시(Railway 등) 뒤에서는 실제 클라이언트 IP를 써야 로그인 시도 제한이 사용자별로 동작한다.
  if (config.trustProxy) app.set('trust proxy', config.trustProxy);
  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.use(securityHeaders);
  app.use(loadUser);

  /* ---------- API ---------- */
  app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  app.use('/api', requireNonFormBody, jsonBody);
  app.use('/api/auth', authRoutes);
  app.use('/api/common', commonRoutes);
  app.use('/api/files', filesRoutes);
  app.use('/api/field', fieldRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/bti', btiRoutes); // 전국 교량·터널 현황 Open API 중계 (로그인 필요)

  /* ---------- 화면 ---------- */
  app.get('/', (req, res) => res.redirect(302, req.user ? homeFor(req.user.role) : '/login'));

  if (serveStatic) {
    const pub = config.publicDir;
    const page = (file) => (req, res) => res.sendFile(path.join(pub, file));
    const assets = { dotfiles: 'ignore', index: false };

    app.get('/login', (req, res, next) => (req.user ? res.redirect(302, homeFor(req.user.role)) : page('login/index.html')(req, res, next)));
    app.use('/login', express.static(path.join(pub, 'login'), assets));

    // 역할별 화면은 서버에서 역할을 확인한 뒤에만 내려보낸다.
    app.get(['/field', '/field/'], pageGate('field'), page('field/index.html'));
    app.use('/field', pageGate('field'), express.static(path.join(pub, 'field'), assets));
    app.get(['/admin', '/admin/'], pageGate('admin'), page('admin/index.html'));
    app.use('/admin', pageGate('admin'), express.static(path.join(pub, 'admin'), assets));

    // 전국 교량·터널 현황 조회 화면: 로그인한 사용자(작업자·관리자 모두)가 볼 수 있다.
    const loginGate = (req, res, next) => (req.user ? next() : res.redirect(302, '/login'));
    app.get(['/bti', '/bti/'], loginGate, page('bti/index.html'));
    app.use('/bti', loginGate, express.static(path.join(pub, 'bti'), assets));

    app.use('/shared', express.static(path.join(pub, 'shared'), assets));
    app.use('/assets', express.static(path.join(pub, 'assets'), assets));
    app.use('/vendor', express.static(path.join(pub, 'vendor'), assets));
  } else {
    // Cloudflare: Worker가 화면 파일을 내려주기 전에 이 주소로 로그인·역할을 확인한다. (외부에는 공개되지 않는다.)
    // need = guest(로그인 전 화면) | any(로그인한 모든 사용자) | field | admin
    app.get('/__gate', (req, res) => {
      const need = String(req.query.need || '');
      if (need === 'guest') return req.user ? res.redirect(302, homeFor(req.user.role)) : res.status(204).end();
      if (!req.user) return res.redirect(302, '/login');
      if (need === 'any' || req.user.role === need) return res.status(204).end();
      return res.redirect(302, homeFor(req.user.role));
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
