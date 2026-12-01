// 운영 시작 스크립트. AUTO_SEED=true이고 사용자가 한 명도 없으면 예시 계정·데이터를 만든 뒤 서버를 띄운다.
// 비밀번호는 환경 변수(SEED_ADMIN_PASSWORD, SEED_FIELD_PASSWORD)로만 받고, 없으면 시작하지 않는다.
const { q } = await import('../server/db/index.js');

if (process.env.AUTO_SEED === 'true') {
  const users = q.get('SELECT COUNT(*) AS n FROM users').n;
  if (users === 0) {
    const adminPassword = process.env.SEED_ADMIN_PASSWORD;
    const fieldPassword = process.env.SEED_FIELD_PASSWORD;
    if (!adminPassword || !fieldPassword || adminPassword.length < 10 || fieldPassword.length < 10) {
      console.error('AUTO_SEED=true 이려면 SEED_ADMIN_PASSWORD, SEED_FIELD_PASSWORD(각 10자 이상)가 필요합니다.');
      process.exit(1);
    }
    const { seedDatabase } = await import('../server/db/seed.js');
    seedDatabase({ adminPassword, fieldPassword });
    console.log('예시 계정과 데이터를 만들었습니다. (admin, admin-a, worker1~3)');
  }
}

await import('../server/index.js');
