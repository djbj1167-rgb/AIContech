// 안전 자료 유형별 정의: 입력 검증, 검색 조건, 목록 열, 첨부 분류.
// 필수 항목과 허가서 상세 양식은 승인 전이므로 현재는 요구사항에 명시된 필드만 다룬다.
import { badRequest } from '../../lib/errors.js';
import { bool, dateStr, int, obj, oneOf, str } from '../../lib/validate.js';
import { SCALE_MAX } from '../risk.js';

export const AUTHOR_GROUPS = [
  { key: 'site_supervisor', label: '현장소장·팀장' },
  { key: 'safety_manager', label: '안전·보건 담당자' },
];
const AUTHOR_KEYS = AUTHOR_GROUPS.map((g) => g.key);

const common = (body, { dateRequired = true } = {}) => ({
  doc_no: str(body.docNo, '문서번호', { max: 40 }),
  title: str(body.title, '제목', { required: true, max: 200 }),
  company: str(body.company, '업체', { max: 100 }) || null,
  doc_date: dateStr(body.docDate, '작성일', { required: dateRequired }),
});

/* ---------------- 아차사고 ---------------- */
const nearMiss = {
  type: 'near_miss',
  label: '아차사고',
  prefix: 'NM',
  attachmentCategories: [
    { key: 'near_miss_photo', label: '현장 사진' },
    { key: 'other', label: '기타' },
  ],
  normalize(body) {
    return {
      ...common(body),
      category: str(body.category, '구분', { max: 40 }) || null,
      work_type: str(body.workType, '작업 종류', { max: 60 }) || null,
      status: null,
      action_status: null,
      author_category: null,
      data: {
        incidentSite: str(body.incidentSite, '발생 장소', { max: 120 }),
        incidentType: str(body.incidentType, '사고 유형', { max: 60 }),
        hazards: str(body.hazards, '위험 요인', { max: 2000 }),
        reductionMeasures: str(body.reductionMeasures, '위험 감소 대책', { max: 2000 }),
      },
    };
  },
  filters(f, w) {
    if (f.incidentSite) w.like("json_extract(r.data, '$.incidentSite')", f.incidentSite);
  },
  columns: [
    ['문서번호', (r) => r.docNo], ['제목', (r) => r.title], ['구분', (r) => r.category], ['발생 장소', (r) => r.data.incidentSite],
    ['작업 종류', (r) => r.workType], ['사고 유형', (r) => r.data.incidentType], ['작성일', (r) => r.docDate],
    ['위험 요인', (r) => r.data.hazards], ['위험 감소 대책', (r) => r.data.reductionMeasures],
  ],
};

/* ---------------- 안전작업허가서 ---------------- */
const text = (v, name, max) => str(v, name, { max });

const workPermit = {
  type: 'work_permit',
  label: '안전작업허가서',
  prefix: 'WP',
  attachmentCategories: [
    { key: 'permit_request', label: '허가 요청 첨부' },
    { key: 'permit_completion', label: '작업 완료 첨부' },
    { key: 'other', label: '기타' },
  ],
  /** 요청과 작업 완료를 같은 문서 ID 아래에 저장한다. 승인 절차는 미정이라 다루지 않는다. */
  normalize(body, existing) {
    const data = obj(body.data, 'data', { required: false });
    const rq = obj(data.request, '허가 요청', { required: false });
    const cp = data.completion ? obj(data.completion, '작업 완료', { required: false }) : null;
    const request = {
      workContent: text(rq.workContent, '작업 내용', 2000),
      workLocation: text(rq.workLocation, '작업 위치', 200),
      workFrom: dateStr(rq.workFrom, '작업 시작일') || '',
      workTo: dateStr(rq.workTo, '작업 종료일') || '',
      headcount: int(rq.headcount, '작업 인원', { min: 0, max: 9999, required: false }),
      hazards: text(rq.hazards, '위험 요인', 2000),
      safetyMeasures: text(rq.safetyMeasures, '안전 조치', 2000),
      requestedBy: text(rq.requestedBy, '요청자', 60),
    };
    if (request.workFrom && request.workTo && request.workTo < request.workFrom) {
      throw badRequest('작업 종료일은 시작일보다 빠를 수 없습니다.', 'validation');
    }
    if (!request.workContent) throw badRequest('작업 내용을 입력하세요.', 'validation');
    let completion = null;
    if (cp && Object.values(cp).some((v) => v !== '' && v !== null && v !== undefined)) {
      completion = {
        completedOn: dateStr(cp.completedOn, '작업 완료일', { required: true }),
        result: text(cp.result, '작업 결과', 2000),
        notes: text(cp.notes, '특이사항', 2000),
        confirmedBy: text(cp.confirmedBy, '확인자', 60),
      };
    } else if (existing?.data?.completion && data.completion === undefined) {
      completion = existing.data.completion;
    }
    return {
      ...common(body),
      category: null,
      work_type: str(body.workType, '작업 종류', { max: 60 }) || null,
      status: completion ? 'completed' : 'requested',
      action_status: null,
      author_category: null,
      data: { request, completion },
    };
  },
  filters(f, w) {
    if (f.status) w.eq('r.status', f.status);
  },
  columns: [
    ['문서번호', (r) => r.docNo], ['제목', (r) => r.title], ['업체', (r) => r.company], ['작업 종류', (r) => r.workType],
    ['요청일', (r) => r.docDate], ['상태', (r) => (r.status === 'completed' ? '작업 완료' : '허가 요청')],
    ['작업 내용', (r) => r.data.request?.workContent], ['작업 위치', (r) => r.data.request?.workLocation],
    ['완료일', (r) => r.data.completion?.completedOn],
  ],
};

/* ---------------- 위험성 평가 (최초·수시) ---------------- */
function assessmentDef({ type, label, prefix, categories, ongoing }) {
  return {
    type,
    label,
    prefix,
    categories,
    attachmentCategories: ongoing
      ? [
        { key: 'work_schedule', label: '작업 일정' },
        { key: 'attendee', label: '참석자 기록' },
        { key: 'signature_photo', label: '서명부 사진' },
        { key: 'other', label: '기타' },
      ]
      : [
        { key: 'work_schedule', label: '작업 일정' },
        { key: 'worker_participation', label: '근로자 참여 기록' },
        { key: 'other', label: '기타' },
      ],
    normalize(body) {
      const data = obj(body.data, 'data', { required: false });
      const from = dateStr(data.managementFrom, '관리 기간 시작');
      const to = dateStr(data.managementTo, '관리 기간 종료');
      if (from && to && to < from) throw badRequest('관리 기간 종료일은 시작일보다 빠를 수 없습니다.', 'validation');
      const d = {
        managementFrom: from || '',
        managementTo: to || '',
        majorWork: str(data.majorWork, '주요 공종', { max: 120 }),
      };
      if (ongoing) {
        d.year = int(data.year, '평가 연도', { min: 2000, max: 2100 });
        d.month = int(data.month, '평가 월', { min: 1, max: 12 });
        d.round = int(data.round, '평가 회차', { min: 1, max: 99 });
      }
      return {
        ...common(body),
        category: oneOf(body.category, '평가 구분', categories),
        work_type: null,
        status: null,
        action_status: null,
        author_category: null,
        data: d,
      };
    },
    filters(f, w) {
      if (ongoing) {
        if (f.year) w.cmp("json_extract(r.data, '$.year')", Number(f.year));
        if (f.month) w.cmp("json_extract(r.data, '$.month')", Number(f.month));
        if (f.round) w.cmp("json_extract(r.data, '$.round')", Number(f.round));
      }
      if (f.priority === 'true') w.raw('EXISTS (SELECT 1 FROM record_items i WHERE i.record_id = r.id AND i.priority = 1)');
    },
    columns: [
      ['문서번호', (r) => r.docNo], ['제목', (r) => r.title], ['구분', (r) => r.category], ['업체', (r) => r.company],
      ['관리 기간', (r) => [r.data.managementFrom, r.data.managementTo].filter(Boolean).join(' ~ ')],
      ...(ongoing ? [['회차', (r) => (r.data.year ? `${r.data.year}-${r.data.month} ${r.data.round}회` : '')]] : []),
      ['주요 공종', (r) => r.data.majorWork], ['항목 수', (r) => r.itemCount], ['작성일', (r) => r.docDate],
    ],
  };
}

const initialAssessment = assessmentDef({ type: 'initial_assessment', label: '최초 위험성 평가', prefix: 'IA', categories: ['최초', '정기'], ongoing: false });
const ongoingAssessment = assessmentDef({ type: 'ongoing_assessment', label: '수시 위험성 평가', prefix: 'OA', categories: ['상시', '수시'], ongoing: true });

/* ---------------- 추가 위험 요인 ---------------- */
export const ACTION_STATUS = { none: '미조치', in_progress: '조치중', done: '조치 완료' };
export const ISSUE_STATUS = { draft: '작성중', issued: '발행' };

const additionalHazard = {
  type: 'additional_hazard',
  label: '추가 위험 요인',
  prefix: 'AH',
  attachmentCategories: [
    { key: 'instruction', label: '지시 사진' },
    { key: 'corrective', label: '조치 사진' },
    { key: 'other', label: '기타' },
  ],
  normalize(body) {
    const data = obj(body.data, 'data', { required: false });
    const ins = obj(data.instruction, '지시', { required: false });
    const act = obj(data.action, '조치', { required: false });
    const recipients = Array.isArray(data.recipients) ? data.recipients : [];
    if (recipients.length > 30) throw badRequest('수신자는 30명까지 입력할 수 있습니다.', 'validation');
    const actionStatus = oneOf(body.actionStatus ?? 'none', '조치 상태', Object.keys(ACTION_STATUS));
    const action = {
      date: dateStr(act.date, '조치일') || '',
      actor: text(act.actor, '조치자', 60),
      detail: text(act.detail, '조치 내용', 2000),
    };
    if (actionStatus !== 'none' && !action.date) throw badRequest('조치 상태를 지정하려면 조치일을 입력하세요.', 'validation');
    return {
      ...common(body),
      category: null,
      work_type: null,
      status: oneOf(body.issueStatus ?? 'draft', '발행 상태', Object.keys(ISSUE_STATUS)),
      action_status: actionStatus,
      author_category: oneOf(body.authorCategory ?? 'safety_manager', '작성자 구분', AUTHOR_KEYS),
      data: {
        instruction: {
          content: text(ins.content, '지시 내용', 3000),
          location: text(ins.location, '지시 위치', 200),
        },
        recipients: recipients.map((r, i) => {
          const o = obj(r, `수신자 ${i + 1}`);
          return { name: text(o.name, '수신자 이름', 60), company: text(o.company, '수신자 업체', 100), position: text(o.position, '수신자 직책', 60) };
        }).filter((r) => r.name),
        action,
      },
    };
  },
  filters(f, w) {
    if (f.actionStatus) w.eq('r.action_status', f.actionStatus);
    if (f.issueStatus) w.eq('r.status', f.issueStatus);
    if (f.authorCategory) w.eq('r.author_category', f.authorCategory);
  },
  columns: [
    ['문서번호', (r) => r.docNo], ['제목', (r) => r.title], ['업체', (r) => r.company], ['지시일', (r) => r.docDate],
    ['발행 상태', (r) => ISSUE_STATUS[r.status]], ['조치 상태', (r) => ACTION_STATUS[r.actionStatus]],
    ['작성자 구분', (r) => AUTHOR_GROUPS.find((g) => g.key === r.authorCategory)?.label],
    ['지시 내용', (r) => r.data.instruction?.content], ['조치 내용', (r) => r.data.action?.detail],
  ],
};

export const RECORD_TYPES = {
  near_miss: nearMiss,
  work_permit: workPermit,
  initial_assessment: initialAssessment,
  ongoing_assessment: ongoingAssessment,
  additional_hazard: additionalHazard,
};

/* ---------------- 위험성 평가 항목 ---------------- */
export function normalizeItem(body, ongoing) {
  const freq = int(body.frequency, '빈도', { min: 1, max: SCALE_MAX, required: false });
  const sev = int(body.severity, '강도', { min: 1, max: SCALE_MAX, required: false });
  const rf = int(body.residualFrequency, '잔여 빈도', { min: 1, max: SCALE_MAX, required: false });
  const rs = int(body.residualSeverity, '잔여 강도', { min: 1, max: SCALE_MAX, required: false });
  if ((freq === null) !== (sev === null)) throw badRequest('빈도와 강도는 함께 입력하세요.', 'validation');
  if ((rf === null) !== (rs === null)) throw badRequest('잔여 빈도와 잔여 강도는 함께 입력하세요.', 'validation');
  const from = dateStr(body.workFrom, '작업 시작일');
  const to = dateStr(body.workTo, '작업 종료일');
  if (from && to && to < from) throw badRequest('작업 종료일은 시작일보다 빠를 수 없습니다.', 'validation');
  return {
    work_type: str(body.workType, '작업 종류', { max: 80 }) || null,
    location: str(body.location, '위치', { max: 120 }) || null,
    subject: str(body.subject, '대상', { max: 120 }) || null,
    hazards: str(body.hazards, '위험 요인', { max: 2000 }) || null,
    incident_type: str(body.incidentType, '사고 유형', { max: 60 }) || null,
    frequency: freq,
    severity: sev,
    priority: bool(body.priority, '우선 관리') ? 1 : 0,
    reduction_measures: ongoing ? str(body.reductionMeasures, '위험 감소 대책', { max: 2000 }) || null : null,
    residual_frequency: ongoing ? rf : null,
    residual_severity: ongoing ? rs : null,
    headcount: ongoing ? int(body.headcount, '작업 인원', { min: 0, max: 9999, required: false }) : null,
    assignee: ongoing ? str(body.assignee, '감소 대책 담당자', { max: 60 }) || null : null,
    verifier: ongoing ? str(body.verifier, '확인자', { max: 60 }) || null : null,
    work_from: ongoing ? from : null,
    work_to: ongoing ? to : null,
  };
}
