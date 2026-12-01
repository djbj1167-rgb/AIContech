# 시설물 안전 점검 플랫폼

교량·터널 현장 사진과 3D 위치를 접수하고, AI(Gemini)가 결함 분류와 위험성을 분석하면 관리자가 검토·조치하는 웹 애플리케이션입니다.

| 화면 | 주소 | 기능 |
|---|---|---|
| 작업자 | `/field` | 안전 교육, 판정 퀴즈, 사진·3D 위치 제출, 본인 접수 상태 확인 |
| 관리자 | `/admin` | 현장 현황, 안전 자료, AI 판정 검토(작업 중지), 조치 관리, 위험성 평가표 |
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

## 배포 (Railway)

Docker 이미지로 실행합니다. DB(SQLite)와 사진은 `/data`에 저장되므로 **영구 볼륨이 필수**입니다.

1. Railway에서 **New Project → Deploy from GitHub repo**로 이 저장소를 선택합니다.
2. 서비스의 **Volumes**에서 볼륨을 만들고 마운트 경로를 `/data`로 지정합니다.
3. **Variables**에 아래 값을 넣습니다.

| 변수 | 값 |
|---|---|
| `AUTO_SEED` | `true` (첫 실행 때 예시 계정·데이터 생성) |
| `SEED_ADMIN_PASSWORD` | 관리자 비밀번호 (10자 이상) |
| `SEED_FIELD_PASSWORD` | 작업자 비밀번호 (10자 이상) |
| `GEMINI_API_KEY` | Gemini API 키 (생략하면 테스트 응답) |
| `GEMINI_MODEL` | 선택. 기본값 `gemini-2.5-flash` |

4. **Settings → Networking → Generate Domain**으로 주소를 만듭니다. HTTPS로 접속됩니다.
5. 상태 확인 주소는 `/healthz`입니다.

운영 환경에서는 로그인 쿠키에 `Secure`가 켜지므로 반드시 HTTPS 주소로 접속해야 합니다.

## 알아 둘 점

- 위험성 등급 구간, 조치 기한, 작업 중지 기준 점수, 퀴즈 합격선, 학습 카드 문구는 **승인 전 예시 값**입니다. `server/config/policy.json`, `training-cards.json`에서 조정합니다.
- 사용자·현장을 관리하는 화면은 아직 없습니다. 계정과 현장은 `server/db/seed.js`의 예시 데이터로 만들어집니다.
- 샘플 결함 26건은 실제 사진 없이 절차적으로 만든 시각화로 표시됩니다.
