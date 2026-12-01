import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import defaultPolicy from './policy.json' with { type: 'json' };
import defaultCards from './training-cards.json' with { type: 'json' };

// Cloudflare Workers에서는 파일 경로가 없으므로 실패해도 넘어간다. (정책·교육 카드 JSON은 번들에 포함된다.)
let here = '/';
try { here = path.dirname(fileURLToPath(import.meta.url)); } catch { /* Workers */ }
export const ROOT = path.resolve(here, '..', '..');

// .env는 있으면 읽고, 이미 설정된 환경 변수는 덮어쓰지 않는다.
const envFile = path.join(ROOT, '.env');
try {
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
} catch { /* .env가 없거나 잘못되었으면 무시하고 기본값 사용 */ }

const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));


const geminiKey = (env.GEMINI_API_KEY || '').trim();
const requestedProvider = (env.AI_PROVIDER || '').trim().toLowerCase();
// 키가 있으면 gemini, 없으면 mock(테스트 응답). 명시한 값이 우선한다.
const aiProvider = requestedProvider || (geminiKey ? 'gemini' : 'mock');

export const config = {
  env: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',
  port: num(env.PORT, 3000),
  dbPath: path.resolve(ROOT, env.DB_PATH || 'data/app.db'),
  storageDir: path.resolve(ROOT, env.STORAGE_DIR || 'storage/files'),
  publicDir: path.join(ROOT, 'public'),
  cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production',
  // 프록시 단계 수. 운영(production)에서는 기본 1단계(호스팅 업체의 로드밸런서)로 본다.
  trustProxy: env.TRUST_PROXY ? Number(env.TRUST_PROXY) : env.NODE_ENV === 'production' ? 1 : 0,
  sessionTtlMs: num(env.SESSION_TTL_HOURS, 12) * 3600e3,
  tzOffsetHours: num(env.TZ_OFFSET_HOURS, 9),
  limits: {
    photoBytes: num(env.MAX_PHOTO_MB, 6) * 1024 * 1024,
    attachmentBytes: num(env.MAX_ATTACHMENT_MB, 10) * 1024 * 1024,
    submissionPhotos: 6,
    afterPhotos: 6,
  },
  ai: {
    provider: aiProvider,
    gemini: {
      apiKey: geminiKey,
      model: (env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
      baseUrl: (env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, ''),
      timeoutMs: num(env.GEMINI_TIMEOUT_MS, 60000),
    },
    maxAutoRetries: num(env.AI_AUTO_RETRIES, 1),
    concurrency: num(env.AI_CONCURRENCY, 2),
    promptVersion: 'draft-1',
  },
  // 환경 변수로 파일을 지정하면 그 파일을, 아니면 기본 파일(번들에 포함)을 쓴다.
  policy: env.POLICY_FILE ? readJson(path.resolve(ROOT, env.POLICY_FILE)) : defaultPolicy,
  training: env.TRAINING_CARDS_FILE ? readJson(path.resolve(ROOT, env.TRAINING_CARDS_FILE)) : defaultCards,
};

if (config.ai.provider === 'gemini' && !config.ai.gemini.apiKey) {
  throw new Error('AI_PROVIDER=gemini 이지만 GEMINI_API_KEY가 비어 있습니다. .env를 확인하세요.');
}
