# 시설물 안전 점검 플랫폼

교량·터널 현장 사진과 3D 위치를 접수하고, AI(Gemini)가 결함 분류와 위험성을 분석하면 관리자가 검토·조치하는 웹 애플리케이션입니다.

| 화면 | 주소 | 기능 |
|---|---|---|
| 작업자 | `/field` | 안전 교육, 판정 퀴즈, 사진·3D 위치 제출, 본인 접수 상태 확인 |
| 관리자 | `/admin` | 현장 현황, 안전 자료, AI 판정 검토(작업 중지), 조치 관리, 위험성 평가표 |
| 교량·터널 현황 | `/bti` | 국토교통부 「전국 교량 및 터널 현황정보」 조회 (시도별, 안전등급 낮은 순). 로그인 필요 |
| 공통 서버 | `/api/*` | 로그인, 현장별 접근 권한, 사진 저장, AI 분석, 접수·조치 이력 |

## 폴더 구조

```
server/            공통 서버 (Node.js + Express, SQLite)
  config/          환경 설정, 정책 값(policy.json), 교육 카드, 3D 모델 정보
  db/              스키마, 예시 데이터
  middleware/      인증·권한, 보안 헤더, 오류 처리
  routes/          auth, files, common + field/ + admin/
  services/        업무 규칙 (risk, submissions, reviews, actions, records/, ai/ ...)
  tests/           API 통합 테스트
public/
  login/           로그인 화면
  field/           작업자 화면
  admin/           관리자 화면 (records/ = 안전 자료)
  shared/          공통 코드 (api, dom, three/ = 3D)
  assets/css/      스타일
  vendor/          three.min.js
scripts/           seed.js, check-refs.mjs, start-prod.mjs
```

## 로컬 실행

Node.js 22.13 이상이 필요합니다. (Windows PowerShell에서는 `npm` 대신 `npm.cmd`)

```
npm install
npm run seed -- --reset   # 예시 계정·데이터 생성
npm start                 # http://localhost:3000
```

예시 계정(개발용): `admin` / `admin1234!`, `worker1` / `field1234!` 등. 자세한 목록은 `npm run seed` 출력을 보세요.

- `npm test`: API 통합 테스트
- `npm run check`: import 경로·이름·문법 정적 점검

## Gemini AI 설정

`.env`에 `GEMINI_API_KEY`(와 필요하면 `GEMINI_MODEL`)를 넣으면 실제 Gemini로 분석합니다. 비워 두면 '테스트 응답'(mock)이 나오며, 화면에 항상 그렇게 표시됩니다. 설정 항목은 `.env.example`을 참고하세요.

## 배포 (Cloudflare Workers)

Cloudflare Workers 한 곳에 올립니다. 화면은 Workers Assets, 서버와 DB는 Durable Object(SQLite)가 맡습니다. 사진도 같은 DB에 저장하므로 별도 저장소(R2)가 필요 없습니다. 자세한 순서와 구조는 [docs/cloudflare.md](docs/cloudflare.md)를 보세요.

1. Cloudflare 대시보드 → **Workers & Pages → Create → Import a repository**에서 이 저장소를 연결합니다. Worker 이름은 `safety-platform`(wrangler.jsonc의 name)이고, 빌드 명령은 비우고 배포 명령은 `npx wrangler deploy`입니다.
2. 배포된 Worker의 **Settings → Variables and Secrets**에 **Secret**으로 다음 값을 추가합니다. (코드·저장소에는 넣지 않습니다.)

| 이름 | 값 |
|---|---|
| `SEED_ADMIN_PASSWORD` | 관리자 비밀번호 (10자 이상) |
| `SEED_FIELD_PASSWORD` | 작업자 비밀번호 (10자 이상) |
| `GEMINI_API_KEY` | Gemini API 키 (생략하면 테스트 응답) |
| `BTI_SERVICE_KEY` | 공공데이터포털 인증키 (생략하면 /bti 화면만 동작하지 않음) |

3. 첫 실행 때 사용자가 없으면 예시 계정과 데이터를 자동으로 만듭니다(`AUTO_SEED`). 주소는 `https://safety-platform.<계정>.workers.dev`이고 상태 확인은 `/healthz`입니다.

## 전국 교량·터널 현황 (국토교통부 Open API)

공공데이터포털의 「전국 교량 및 터널 현황정보」를 조회하는 기능입니다. 시도 코드를 넘기면 교량·고가차도·터널·지하차도의 위치, 안전등급(A~E), 점검일, 준공연도, 내진설계 여부를 받아옵니다. 자세한 사용법은 [docs/bti-module.md](docs/bti-module.md)를 보세요.

- 화면: `/bti` (로그인한 사용자). 서버 중계: `/api/bti` (로그인 필요, 같은 요청은 서버에서 1시간 캐시). 클라이언트: `public/shared/bti-client.js`
- 인증키는 서버 환경변수 `BTI_SERVICE_KEY`에만 둡니다. 공공데이터포털에서 **국토교통부_전국 교량 및 터널 현황정보**를 활용신청하면 자동 승인되고, 마이페이지에서 일반 인증키를 복사할 수 있습니다. 배포 환경의 비밀 값(secret)에만 추가하고, 저장소에는 올리지 마세요.
- 개발계정은 하루 5,000회 호출 한도가 있습니다. 화면에 "국토교통부 「전국 교량 및 터널 현황정보」" 출처를 표시합니다.

## 알아 둘 점

- 위험성 등급 구간, 조치 기한, 작업 중지 기준 점수, 퀴즈 합격선, 학습 카드 문구는 **승인 전 예시 값**입니다. `server/config/policy.json`, `training-cards.json`에서 조정합니다.
- 사용자·현장을 관리하는 화면은 아직 없습니다. 계정과 현장은 `server/db/seed.js`의 예시 데이터로 만들어집니다.
- 샘플 결함 26건은 실제 사진 없이 절차적으로 만든 시각화로 표시됩니다.
