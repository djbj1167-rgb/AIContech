import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');

// .env는 있으면 읽고, 이미 설정된 환경 변수는 덮어쓰지 않는다.
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  try { process.loadEnvFile(envFile); } catch { /* 잘못된 .env는 무시하고 기본값 사용 */ }
}

const env = process.env;
const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

const policyFile = env.POLICY_FILE ? path.resolve(ROOT, env.POLICY_FILE) : path.join(here, 'policy.json');
const cardsFile = env.TRAINING_CARDS_FILE ? path.resolve(ROOT, env.TRAINING_CARDS_FILE) : path.join(here, 'training-cards.json');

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
  policy: readJson(policyFile),
  training: readJson(cardsFile),
};

if (config.ai.provider === 'gemini' && !config.ai.gemini.apiKey) {
  throw new Error('AI_PROVIDER=gemini 이지만 GEMINI_API_KEY가 비어 있습니다. .env를 확인하세요.');
}
