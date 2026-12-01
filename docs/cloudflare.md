# Cloudflare 배포 구조

```
브라우저 ─▶ Worker (cloudflare/worker.js)
              ├─ 화면·정적 파일: public/ (Workers Assets). /field, /admin, /bti, /login 은 먼저 로그인·역할을 확인
              └─ /api/*, /healthz, / : Durable Object(AppDO) 안의 Express 앱 (server/app.js)
                                       └─ DB: Durable Object SQLite (동기 API)
```

## 기존 Node 서버와 달라진 점
- `server/db/index.js`: Workers에서는 `node:sqlite` 대신 Durable Object SQLite 어댑터(`server/db/cf-sqlite.js`)를 씁니다. 로컬(Node)에서는 예전과 같이 `node:sqlite`를 씁니다.
- `server/services/storage.js`: Workers에서는 사진·첨부를 디스크 대신 `blob_chunks` 표에 1MB 조각으로 저장합니다.
- `server/config/index.js`, `server/db/seed.js`: 정책·교육 카드·샘플 JSON을 파일 읽기 대신 import로 불러옵니다.
- `server/app.js`: `createApp({ serveStatic: false })`이면 화면을 서버가 내려주지 않고, Worker가 호출하는 `/__gate`(로그인·역할 확인)만 제공합니다.

## 알아 둘 점
- 이 구조는 인스턴스 하나(Durable Object `main`)가 모든 요청을 처리합니다. 시연·소규모 사용에 맞습니다.
- Worker 무료 플랜의 Durable Object(SQLite)는 저장 5GB까지 쓸 수 있습니다.
- Secret을 추가·변경하면 새 버전이 배포되면서 서버가 다시 시작됩니다. 사용자가 없을 때만 예시 데이터를 만들기 때문에, 처음 배포 뒤에 SEED_* Secret을 넣으면 그 시점에 계정이 만들어집니다.
- 사진 한 장은 6MB, 첨부는 10MB 이하로 제한됩니다.
- 로컬 개발은 그대로 `npm install`, `npm run seed -- --reset`, `npm start`입니다.
