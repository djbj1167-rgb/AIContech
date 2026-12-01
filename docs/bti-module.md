> 이 문서는 별도로 받은 Netlify용 모듈 설명서입니다. 이 저장소에서는 Netlify Function 대신 Express 라우트(`server/routes/bti.routes.js`, `/api/bti`)와 `public/shared/bti-client.js`로 합쳐져 있고, Railway 서버가 함께 배포합니다. Netlify 설정과 `.env` 관련 설명은 이 저장소에서는 해당하지 않으며, 변수 `BTI_SERVICE_KEY`는 Railway Variables에 넣으면 됩니다. 필드·시도 코드 표는 그대로 사용할 수 있습니다.

# 전국 교량·터널 현황 API 연동 모듈

국토교통부 「전국 교량 및 터널 현황정보」 Open API(공공데이터포털)를 웹 페이지에서 바로 쓸 수 있게 만든 모듈입니다.
시도 코드만 넘기면 해당 지역의 교량·고가차도·터널·지하차도 목록을 위치, 안전등급, 점검일, 준공연도, 내진설계 여부와 함께 받아옵니다.

- 인증키는 **서버 환경변수에만** 두고, 브라우저에는 노출되지 않습니다.
- 브라우저에서 공공데이터포털을 직접 부르면 CORS로 막히므로, Netlify Function이 중간에서 대신 요청합니다.
- 프레임워크 의존성이 없습니다 (순수 JS, ES Module).

## 폴더 구성

```
netlify/functions/bti.mjs   API 중계 함수 (/api/bti) — 인증키를 붙여 공공데이터포털에 요청
src/bti-client.js           브라우저용 클라이언트 — 지역별 조회, 페이지 병합, 정규화, 캐시
index.html                  사용 예제 (시도 선택 → 등급 낮은 순 목록)
netlify.toml                Netlify 배포 설정
.env.example                환경변수 예시
```

## 설정 방법

### 1. 인증키 발급
1. [공공데이터포털](https://www.data.go.kr)에 로그인합니다.
2. **국토교통부_전국 교량 및 터널 현황정보**를 검색해 **활용신청**을 누릅니다. 자동 승인됩니다.
3. 마이페이지 → 데이터 활용 → 해당 API에서 **일반 인증키**를 복사합니다.

### 2. Netlify에 배포
1. 이 폴더를 깃허브 저장소로 올립니다.
2. Netlify → **Add new site → Import an existing project**에서 저장소를 연결합니다.
3. **Site configuration → Environment variables**에 `BTI_SERVICE_KEY` = 발급받은 키를 추가합니다.
4. 배포한 뒤 사이트 주소로 들어가면 예제 페이지가 뜹니다.

> 드래그 앤 드롭 배포는 Function을 빌드하지 않습니다. 반드시 깃허브 연결(또는 Netlify CLI `netlify deploy`)로 배포하세요.

### 로컬 실행
```bash
npm i -g netlify-cli
cp .env.example .env   # .env 에 실제 키 입력 (깃에 올라가지 않음)
netlify dev            # http://localhost:8888
```

## 다른 프로젝트에 붙이기

1. `netlify/functions/bti.mjs`와 `src/bti-client.js`를 복사합니다.
2. 환경변수 `BTI_SERVICE_KEY`를 설정합니다.
3. 아래처럼 호출합니다.

```js
import { fetchRegion, sortByRisk, REGIONS, GRADE_COLOR, GRADE_DESC } from './bti-client.js';

// 서울시가 관리하는 교량·터널 (요청 2~3회, 빠름)
const seoul = await fetchRegion('11');

// 국도·고속도로 등 국가 관리 시설까지 포함 (첫 조회 시 30회 안팎 요청, 이후 캐시)
const gangwon = await fetchRegion('42', {
  includeNational: true,
  onProgress: ({ done, total, page, pages }) => console.log(`${done + 1}/${total} 묶음, ${page}/${pages}쪽`),
});

sortByRisk(gangwon).slice(0, 10);   // 등급 낮은 순 → 오래된 순
```

Netlify가 아닌 서버(Express, Vercel 등)를 쓴다면 `bti.mjs`의 로직을 그대로 옮기고, 클라이언트에 `fetchRegion(code, { endpoint: '/your/path' })`로 주소를 넘기면 됩니다.

### 시도 코드

| 코드 | 시도 | 코드 | 시도 | 코드 | 시도 |
|---|---|---|---|---|---|
| 11 | 서울 | 31 | 울산 | 44 | 충남 |
| 26 | 부산 | 36 | 세종 | 45 | 전북 |
| 27 | 대구 | 41 | 경기 | 46 | 전남 |
| 28 | 인천 | 42 | 강원 | 47 | 경북 |
| 29 | 광주 | 43 | 충북 | 48 | 경남 |
| 30 | 대전 | | | 50 | 제주 |

### 반환 객체 주요 필드

| 필드 | 설명 |
|---|---|
| `name`, `category` | 시설명, `bridge` / `overpass` / `tunnel` / `underpass` |
| `sido`, `sgg`, `address` | 시도, 시군구, 지번주소 |
| `lat`, `lng`, `start`, `end` | 중심 좌표, 시점·종점 `[lng, lat]` |
| `grade` | 최종 안전점검 등급 `A`~`E`, 미등록은 `N` |
| `checkDate`, `checkType` | 최종 점검일, 점검 종류 |
| `openYear` | 준공연도 |
| `seismic`, `seismicOk` | 내진설계 적용 내용, 내진성능 확보 여부 |
| `length`, `width`, `height`, `lanes`, `structure` | 제원 |
| `org`, `orgTel` | 관리기관, 연락처 |
| `raw` | API 원본 항목 |

### `/api/bti` 직접 호출

```
/api/bti?op=bridge&manType=2&manOwn=11&page=1   서울 지자체 관리 교량 1쪽
/api/bti?op=tunnel&manType=1&page=1             국토청 관리 터널 1쪽
```
`op`(bridge·tunnel), `year`(기본 2025), `page`, `rows`(최대 1000), `manType`, `manOwn`, `manManage`, `roadType`를 받습니다. 숫자가 아닌 값은 버립니다.

## 알아둘 점

- **조회 구조:** 시도별로 바로 거를 수 있는 것은 **지자체 관리 시설**(`manType=2`, `manOwn=시도코드`)뿐입니다. 국도·고속도로 등은 시도 필터가 없어 전국을 받은 뒤 `sidoNm`으로 거릅니다.
- **호출 한도:** 개발계정은 하루 5,000회입니다. 같은 요청은 CDN에서 1시간 동안 캐시해 호출을 줄입니다. 더 필요하면 공공데이터포털에서 운영계정을 신청하세요.
- **기준연도:** 2025년 기준 데이터가 최신입니다(2026은 아직 0건). 새 연도가 나오면 `year`만 바꾸면 됩니다.
- **제공 범위:** 이 API는 시설물 단위의 종합 등급과 제원만 제공합니다. 부재별 균열·결함 같은 세부 점검 결과는 포함되지 않습니다.
- **출처 표기:** 화면에 "국토교통부 「전국 교량 및 터널 현황정보」" 출처를 표시해 주세요.
