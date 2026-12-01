// 테스트 공통: 임시 DB·저장소로 서버를 띄우고, 쿠키를 유지하는 간단한 클라이언트를 제공한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

export async function startTestServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fsp-test-'));
  process.env.DB_PATH = path.join(dir, 'app.db');
  process.env.STORAGE_DIR = path.join(dir, 'files');
  process.env.AI_PROVIDER = 'mock';
  process.env.GEMINI_API_KEY = '';
  process.env.NODE_ENV = 'test';

  const { createApp } = await import('../app.js');
  const dbm = await import('../db/index.js');
  const { seedDatabase } = await import('../db/seed.js');
  seedDatabase({ adminPassword: 'test-admin-pw', fieldPassword: 'test-field-pw' });

  const server = createApp().listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    q: dbm.q,
    async close() {
      await new Promise((r) => server.close(r));
      dbm.closeDb();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

export class Client {
  constructor(base) { this.base = base; this.cookie = ''; }

  async raw(method, url, { body, headers = {}, rawBody } = {}) {
    const h = { ...headers };
    if (this.cookie) h.cookie = this.cookie;
    let payload;
    if (rawBody !== undefined) { payload = rawBody; h['content-type'] = 'application/octet-stream'; }
    else if (body !== undefined) { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
    const res = await fetch(this.base + url, { method, headers: h, body: payload, redirect: 'manual' });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    return res;
  }

  async json(method, url, body) {
    const res = await this.raw(method, url, { body });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data, res };
  }

  get = (url) => this.json('GET', url);
  post = (url, body) => this.json('POST', url, body ?? {});
  put = (url, body) => this.json('PUT', url, body ?? {});
  patch = (url, body) => this.json('PATCH', url, body ?? {});

  async login(loginId, password) {
    const r = await this.post('/api/auth/login', { loginId, password });
    if (r.status !== 200) throw new Error(`로그인 실패 ${loginId}: ${r.status} ${JSON.stringify(r.data)}`);
    return r.data;
  }
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitAnalysis(client, id, role = 'field') {
  for (let i = 0; i < 60; i++) {
    const url = role === 'field' ? `/api/field/submissions/${id}` : `/api/admin/submissions/${id}`;
    const r = await client.get(url);
    const s = r.data.submission;
    const st = role === 'field' ? s.analysis.status : s.analysisStatus;
    if (st !== 'pending' && st !== 'running') return s;
    await sleep(50);
  }
  throw new Error('분석이 끝나지 않았습니다.');
}

export const newRequestId = () => `req-${Math.random().toString(36).slice(2, 12)}`;

export const bridgeLocation = { element: '거더 G1', pos: [6, 7.3, -3.26], dir: [0, 0.1, -1] };
