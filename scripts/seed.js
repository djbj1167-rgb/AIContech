// 사용법: npm run seed            (사용자가 없을 때만 예시 데이터 생성)
//         npm run seed -- --reset (데이터베이스 파일을 지우고 다시 생성)
import fs from 'node:fs';

const reset = process.argv.includes('--reset');
const { config } = await import('../server/config/index.js');

if (config.isProd && (!process.env.SEED_ADMIN_PASSWORD || !process.env.SEED_FIELD_PASSWORD)) {
  console.error('운영 환경에서는 SEED_ADMIN_PASSWORD, SEED_FIELD_PASSWORD를 지정해야 합니다.');
  process.exit(1);
}
if (reset) {
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(config.dbPath + suffix, { force: true });
}

const { seedDatabase } = await import('../server/db/seed.js');
const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'admin1234!';
const fieldPassword = process.env.SEED_FIELD_PASSWORD || 'field1234!';
const r = seedDatabase({ adminPassword, fieldPassword });

if (r.skipped) {
  console.log('이미 사용자가 있어 건너뛰었습니다. 처음부터 다시 만들려면 `npm run seed -- --reset`을 사용하세요.');
} else {
  console.log('예시 데이터를 만들었습니다.');
  console.log('  관리자: admin (전체 현장), admin-a (가양대교만)');
  console.log('  작업자: worker1 · worker3 (가양대교), worker2 (북악터널)');
  if (!process.env.SEED_ADMIN_PASSWORD) console.log(`  개발용 기본 비밀번호: 관리자 ${adminPassword} / 작업자 ${fieldPassword} (운영에서는 사용하지 마세요)`);
}
