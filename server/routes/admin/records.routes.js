import { Router } from 'express';
import { queryStrings, rawBody } from '../../lib/http.js';
import { badRequest } from '../../lib/errors.js';
import { dateKey } from '../../lib/time.js';
import {
  addAttachment, addComment, createRecord, deleteItem, exportCsv, listRecords, recordDetail, recordTypeInfo, saveItem, typeDef, updateRecord,
} from '../../services/records/index.js';
import { requestHazardAi, saveHazardReview } from '../../services/records/hazard.js';
import { AUTHOR_GROUPS, ACTION_STATUS, ISSUE_STATUS } from '../../services/records/types.js';

export const recordRoutes = Router();

const FILTER_KEYS = [
  'siteId', 'q', 'category', 'workType', 'company', 'dateFrom', 'dateTo', 'incidentSite', 'status', 'year', 'month', 'round',
  'priority', 'actionStatus', 'issueStatus', 'authorCategory',
];

const typeParam = (req) => {
  const t = typeof req.query.type === 'string' ? req.query.type : '';
  typeDef(t);
  return t;
};

/** 화면의 선택 목록에 쓰는 유형·분류 정보 */
recordRoutes.get('/meta', (req, res) => {
  res.json({
    types: recordTypeInfo(),
    authorGroups: AUTHOR_GROUPS,
    actionStatus: ACTION_STATUS,
    issueStatus: ISSUE_STATUS,
  });
});

recordRoutes.get('/', (req, res) => {
  res.json(listRecords(req.user, typeParam(req), queryStrings(req.query, FILTER_KEYS)));
});

recordRoutes.get('/export.csv', (req, res) => {
  const type = typeParam(req);
  const ids = typeof req.query.ids === 'string' && req.query.ids ? req.query.ids.split(',').slice(0, 500) : null;
  const csv = exportCsv(req.user, type, queryStrings(req.query, FILTER_KEYS), ids);
  const name = `${typeDef(type).label}_${dateKey()}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(csv);
});

recordRoutes.post('/', (req, res) => {
  const type = typeof req.body?.type === 'string' ? req.body.type : '';
  typeDef(type);
  res.status(201).json({ record: createRecord(req.user, type, req.body) });
});

recordRoutes.get('/:id', (req, res) => {
  res.json({ record: recordDetail(req.user, req.params.id) });
});

recordRoutes.put('/:id', (req, res) => {
  res.json({ record: updateRecord(req.user, req.params.id, req.body ?? {}) });
});

/* 위험성 평가 항목과 의견 */
recordRoutes.post('/:id/items', (req, res) => {
  res.status(201).json({ record: saveItem(req.user, req.params.id, null, req.body ?? {}) });
});

recordRoutes.put('/:id/items/:itemId', (req, res) => {
  res.json({ record: saveItem(req.user, req.params.id, req.params.itemId, req.body ?? {}) });
});

recordRoutes.delete('/:id/items/:itemId', (req, res) => {
  res.json({ record: deleteItem(req.user, req.params.id, req.params.itemId) });
});

recordRoutes.post('/:id/items/:itemId/comments', (req, res) => {
  res.status(201).json({ record: addComment(req.user, req.params.id, req.params.itemId, req.body ?? {}) });
});

/** 첨부 업로드: 본문은 파일 원본(application/octet-stream), 분류와 이름은 쿼리로 전달한다. */
recordRoutes.post('/:id/attachments', rawBody, (req, res) => {
  const { category, itemId, name } = queryStrings(req.query, ['category', 'itemId', 'name']);
  if (!Buffer.isBuffer(req.body)) throw badRequest('파일 본문이 필요합니다. (application/octet-stream)', 'invalid_file');
  res.status(201).json({ record: addAttachment(req.user, req.params.id, { category, itemId, name, buf: req.body }) });
});

/* 추가 위험 요인 AI 검토 */
recordRoutes.post('/:id/ai-review', async (req, res) => {
  res.status(201).json({ record: await requestHazardAi(req.user, req.params.id) });
});

recordRoutes.post('/:id/hazard-review', (req, res) => {
  res.status(201).json({ record: saveHazardReview(req.user, req.params.id, req.body ?? {}) });
});
