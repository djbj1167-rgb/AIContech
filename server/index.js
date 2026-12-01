import { createApp } from './app.js';
import { config } from './config/index.js';
import { closeDb, q } from './db/index.js';
import { purgeExpiredSessions } from './middleware/auth.js';
import { providerInfo, resumePendingAnalyses } from './services/ai/index.js';

const app = createApp();
const server = app.listen(config.port, () => {
  const resumed = resumePendingAnalyses();
  const users = q.get('SELECT COUNT(*) AS n FROM users').n;
  console.log(`시설물 안전 점검 플랫폼 http://localhost:${config.port}`);
  console.log(`  작업자 /field · 관리자 /admin · 로그인 /login`);
  console.log(`  AI: ${providerInfo.name}${providerInfo.isTest ? ' (테스트 응답, GEMINI_API_KEY 미설정)' : ` / ${providerInfo.model}`}`);
  if (resumed) console.log(`  중단된 AI 분석 ${resumed}건을 다시 시작했습니다.`);
  if (!users) console.log('  사용자가 없습니다. `npm run seed`로 예시 계정과 데이터를 만들 수 있습니다.');
});

setInterval(purgeExpiredSessions, 3600e3).unref();

const shutdown = () => {
  server.close(() => { closeDb(); process.exit(0); });
  setTimeout(() => process.exit(1), 5000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
