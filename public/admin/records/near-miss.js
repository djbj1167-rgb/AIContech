// 아차사고: 등록·조회·수정
import { h } from '/shared/dom.js';
import { todayStr } from '/shared/format.js';

export const nearMiss = {
  type: 'near_miss',
  label: '아차사고',
  filters: [
    { name: 'q', label: '문서번호 또는 제목', placeholder: '검색어' },
    { name: 'category', label: '구분' },
    { name: 'incidentSite', label: '발생 장소' },
    { name: 'workType', label: '작업 종류' },
    { name: 'dateFrom', label: '작성일 시작', type: 'date' },
    { name: 'dateTo', label: '작성일 종료', type: 'date' },
  ],
  columns: [
    { label: '문서번호', cell: (r) => h`<b>${r.docNo}</b>` },
    { label: '제목', cell: (r) => r.title },
    { label: '구분', cell: (r) => r.category },
    { label: '발생 장소', cell: (r) => r.data.incidentSite },
    { label: '작업 종류', cell: (r) => r.workType },
    { label: '작성일', cell: (r) => r.docDate },
  ],
  docFields: [
    { name: 'docNo', label: '문서번호 (비우면 자동 부여)', max: 40 },
    { name: 'title', label: '제목', required: true, max: 200 },
    { name: 'category', label: '구분', max: 40, placeholder: '예: 낙하, 협착, 추락' },
    { name: 'docDate', label: '작성일', type: 'date', required: true },
    { name: 'data.incidentSite', label: '발생 장소', max: 120 },
    { name: 'workType', label: '작업 종류', max: 60 },
    { name: 'data.incidentType', label: '사고 유형', max: 60 },
    { name: 'company', label: '업체', max: 100 },
    { name: 'data.hazards', label: '위험 요인', type: 'textarea', wide: true, max: 2000 },
    { name: 'data.reductionMeasures', label: '위험 감소 대책', type: 'textarea', wide: true, max: 2000 },
  ],
  blank: () => ({ docDate: todayStr() }),
};
