// 안전작업허가서: 허가 요청과 작업 완료를 한 문서에서 함께 등록·조회한다.
// 상세 양식과 승인 절차는 승인 전이라 요구사항에 있는 항목만 둔다.
import { h } from '/shared/dom.js';
import { todayStr } from '/shared/format.js';

const STATUS = [['requested', '허가 요청'], ['completed', '작업 완료']];

export const workPermit = {
  type: 'work_permit',
  label: '안전작업허가서',
  filters: [
    { name: 'q', label: '문서번호 또는 제목' },
    { name: 'status', label: '상태', type: 'select', blank: '전체', options: STATUS },
    { name: 'company', label: '업체' },
    { name: 'workType', label: '작업 종류' },
    { name: 'dateFrom', label: '요청일 시작', type: 'date' },
    { name: 'dateTo', label: '요청일 종료', type: 'date' },
  ],
  columns: [
    { label: '문서번호', cell: (r) => h`<b>${r.docNo}</b>` },
    { label: '제목', cell: (r) => r.title },
    { label: '업체', cell: (r) => r.company },
    { label: '작업 종류', cell: (r) => r.workType },
    { label: '요청일', cell: (r) => r.docDate },
    { label: '상태', cell: (r) => h`<span class="badge" style="background:${r.status === 'completed' ? '#16a34a' : '#0b74c9'}">${r.status === 'completed' ? '작업 완료' : '허가 요청'}</span>` },
  ],
  docFields: [
    { name: 'docNo', label: '문서번호 (비우면 자동 부여)', max: 40 },
    { name: 'title', label: '제목', required: true, max: 200 },
    { name: 'docDate', label: '요청일', type: 'date', required: true },
    { name: 'company', label: '업체', max: 100 },
    { name: 'workType', label: '작업 종류', max: 60 },
    { name: 'data.request.requestedBy', label: '요청자', max: 60 },
    { name: 'data.request.workContent', label: '작업 내용', type: 'textarea', wide: true, required: true, max: 2000 },
    { name: 'data.request.workLocation', label: '작업 위치', max: 200 },
    { name: 'data.request.headcount', label: '작업 인원', type: 'number', min: 0 },
    { name: 'data.request.workFrom', label: '작업 시작일', type: 'date' },
    { name: 'data.request.workTo', label: '작업 종료일', type: 'date' },
    { name: 'data.request.hazards', label: '위험 요인', type: 'textarea', wide: true, max: 2000 },
    { name: 'data.request.safetyMeasures', label: '안전 조치', type: 'textarea', wide: true, max: 2000 },
    { name: 'data.completion.completedOn', label: '작업 완료일 (완료 기록 시 입력)', type: 'date' },
    { name: 'data.completion.confirmedBy', label: '완료 확인자', max: 60 },
    { name: 'data.completion.result', label: '작업 결과', type: 'textarea', wide: true, max: 2000 },
    { name: 'data.completion.notes', label: '특이사항', type: 'textarea', wide: true, max: 2000 },
  ],
  blank: () => ({ docDate: todayStr() }),
};
