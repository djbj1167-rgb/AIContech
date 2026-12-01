// 안전 자료 공통 처리: 목록·상세·생성·수정·항목·댓글·첨부·내보내기. 모든 조회는 현장 권한 범위로 제한된다.
import { config } from '../../config/index.js';
import { q, tx, nextId, json } from '../../db/index.js';
import { toCsv } from '../../lib/csv.js';
import { badRequest, conflict, notFound } from '../../lib/errors.js';
import { ATTACHMENT_MIMES, cleanFilename, sniffMime } from '../../lib/files.js';
import { dateStr, int, likeTerm, oneOf, str } from '../../lib/validate.js';
import { assertSiteAccess } from '../../middleware/auth.js';
import { listHistory, logEvent } from '../history.js';
import { POLICY_VERSION, bandOf, scoreOf } from '../risk.js';
import { scopeSites } from '../sites.js';
import { fileView, insertFileRow, listFiles, removeBlobs, writeBlob } from '../storage.js';
import { AUTHOR_GROUPS, RECORD_TYPES, normalizeItem } from './types.js';

export const typeDef = (type) => {
  const def = RECORD_TYPES[type];
  if (!def) throw badRequest('알 수 없는 안전 자료 유형입니다.', 'validation');
  return def;
};

export const isAssessment = (type) => type === 'initial_assessment' || type === 'ongoing_assessment';

export function recordTypeInfo() {
  return Object.values(RECORD_TYPES).map((d) => ({
    type: d.type, label: d.label, categories: d.categories ?? null, attachmentCategories: d.attachmentCategories,
  }));
}

/* ---------------- 검색 조건 ---------------- */

function makeWhere(siteIds) {
  const parts = [];
  const params = [];
  return {
    parts,
    params,
    siteIn() { parts.push(`r.site_id IN (${siteIds.map(() => '?').join(',')})`); params.push(...siteIds); },
    eq(col, v) { parts.push(`${col} = ?`); params.push(v); },
    cmp(expr, v) { parts.push(`${expr} = ?`); params.push(v); },
    like(expr, term) { parts.push(`${expr} LIKE ? ESCAPE '\\'`); params.push(likeTerm(term)); },
    raw(sql, ...p) { parts.push(sql); params.push(...p); },
  };
}

function validateFilters(f) {
  const out = { ...f };
  for (const k of ['dateFrom', 'dateTo']) out[k] = f[k] ? dateStr(f[k], k) : '';
  for (const k of ['year', 'month', 'round']) if (f[k]) out[k] = int(f[k], k, { min: 1, max: 3000 });
  return out;
}

function listRows(user, type, rawFilters) {
  const def = typeDef(type);
  const f = validateFilters(rawFilters);
  const siteIds = scopeSites(user, f.siteId);
  if (!siteIds.length) return [];
  const w = makeWhere(siteIds);
  w.siteIn();
  w.eq('r.type', type);
  if (f.q) {
    const t = likeTerm(f.q);
    w.raw("(r.doc_no LIKE ? ESCAPE '\\' OR r.title LIKE ? ESCAPE '\\')", t, t);
  }
  if (f.category) w.eq('r.category', f.category);
  if (f.workType) w.like('r.work_type', f.workType);
  if (f.company) w.like('r.company', f.company);
  if (f.dateFrom) w.raw('r.doc_date >= ?', f.dateFrom);
  if (f.dateTo) w.raw('r.doc_date <= ?', f.dateTo);
  def.filters?.(f, w);
  return q.all(
    `SELECT r.*, si.name AS site_name, u.name AS author_name,
            (SELECT COUNT(*) FROM record_items i WHERE i.record_id = r.id) AS item_count,
            (SELECT COUNT(*) FROM files x WHERE x.ref_type = 'record' AND x.ref_id = r.id) AS file_count
       FROM records r JOIN sites si ON si.id = r.site_id LEFT JOIN users u ON u.id = r.author_id
      WHERE ${w.parts.join(' AND ')} ORDER BY r.doc_date DESC, r.created_at DESC LIMIT 500`,
    ...w.params,
  );
}

const summaryOf = (r) => ({
  id: r.id,
  siteId: r.site_id,
  siteName: r.site_name,
  type: r.type,
  docNo: r.doc_no,
  title: r.title,
  company: r.company || '',
  category: r.category || '',
  workType: r.work_type || '',
  docDate: r.doc_date,
  status: r.status,
  actionStatus: r.action_status,
  authorName: r.author_name || '',
  authorCategory: r.author_category,
  data: json.parse(r.data, {}),
  itemCount: r.item_count,
  fileCount: r.file_count,
  updatedAt: r.updated_at,
});

export function listRecords(user, type, filters) {
  const rows = listRows(user, type, filters).map(summaryOf);
  return { count: rows.length, records: rows };
}

/** 선택한 문서(ids)만, 사용자의 현장 권한 범위 안에서 CSV로 내보낸다. */
export function exportCsv(user, type, filters, ids) {
  const def = typeDef(type);
  let rows = listRows(user, type, filters).map(summaryOf);
  if (ids?.length) rows = rows.filter((r) => ids.includes(r.id));
  const head = ['현장', ...def.columns.map((c) => c[0])];
  return toCsv(head, rows.map((r) => [r.siteName, ...def.columns.map((c) => c[1](r))]));
}

/* ---------------- 상세 ---------------- */

const gradeOf = (score) => bandOf(score)?.label ?? null;

function itemView(i, comments) {
  return {
    id: i.id, seq: i.seq, workType: i.work_type || '', location: i.location || '', subject: i.subject || '', hazards: i.hazards || '',
    incidentType: i.incident_type || '', frequency: i.frequency, severity: i.severity, score: i.score, grade: i.grade,
    priority: Boolean(i.priority), reductionMeasures: i.reduction_measures || '', residualFrequency: i.residual_frequency,
    residualSeverity: i.residual_severity, residualScore: i.residual_score, residualGrade: i.residual_grade,
    headcount: i.headcount, assignee: i.assignee || '', verifier: i.verifier || '', workFrom: i.work_from || '', workTo: i.work_to || '',
    policyVersion: i.policy_version, comments,
  };
}

function hazardAiView(r) {
  const original = json.parse(r.original_output, null);
  return {
    id: r.id, status: r.status, provider: r.provider, model: r.model, isTest: Boolean(r.is_test),
    original, errorMessage: r.error_message, createdAt: r.created_at,
  };
}

export function getRecordRow(id) {
  const r = q.get(
    `SELECT r.*, si.name AS site_name, u.name AS author_name FROM records r
       JOIN sites si ON si.id = r.site_id LEFT JOIN users u ON u.id = r.author_id WHERE r.id = ?`,
    id,
  );
  if (!r) throw notFound('문서를 찾을 수 없습니다.');
  return r;
}

export function recordDetail(user, id) {
  const r = getRecordRow(id);
  assertSiteAccess(user, r.site_id);
  const def = typeDef(r.type);
  const comments = q.all(
    `SELECT c.*, u.name AS author_name FROM record_comments c JOIN users u ON u.id = c.author_id WHERE c.record_id = ? ORDER BY c.id`,
    id,
  ).map((c) => ({ id: c.id, itemId: c.item_id, group: c.author_group, authorName: c.author_name, body: c.body, createdAt: c.created_at }));
  const items = isAssessment(r.type)
    ? q.all('SELECT * FROM record_items WHERE record_id = ? ORDER BY seq', id).map((i) => itemView(i, comments.filter((c) => c.itemId === i.id)))
    : [];
  const out = {
    ...summaryOf({ ...r, item_count: items.length, file_count: 0 }),
    createdAt: r.created_at,
    attachmentCategories: def.attachmentCategories,
    attachments: listFiles('record', id).map(fileView),
    items,
    history: listHistory('record', id),
  };
  if (r.type === 'additional_hazard') {
    out.aiResults = q.all('SELECT * FROM hazard_ai_results WHERE record_id = ? ORDER BY id DESC', id).map(hazardAiView);
    out.aiReviews = q.all(
      'SELECT h.*, u.name AS reviewer_name FROM hazard_reviews h JOIN users u ON u.id = h.reviewer_id WHERE h.record_id = ? ORDER BY h.id DESC', id,
    ).map((h) => ({ id: h.id, aiResultId: h.ai_result_id, reviewerName: h.reviewer_name, outcome: h.outcome, rationale: h.rationale, createdAt: h.created_at }));
  }
  return out;
}

/* ---------------- 생성·수정 ---------------- */

const FIELDS = ['doc_no', 'title', 'company', 'category', 'work_type', 'doc_date', 'status', 'action_status', 'author_category'];

function uniqueDocNo(siteId, type, docNo, exceptId = null) {
  const hit = q.get('SELECT id FROM records WHERE site_id = ? AND type = ? AND doc_no = ?', siteId, type, docNo);
  if (hit && hit.id !== exceptId) throw conflict(`문서번호 ${docNo}이(가) 이미 있습니다.`, 'duplicate_doc_no');
}

export function createRecord(user, type, body) {
  const def = typeDef(type);
  const siteId = str(body.siteId, '현장', { required: true, max: 40 });
  assertSiteAccess(user, siteId);
  const f = def.normalize(body);
  const id = tx(() => {
    const newId = nextId('DOC', 5);
    let docNo = f.doc_no;
    if (!docNo) {
      // 자동 번호는 이미 쓰인 번호(직접 입력 포함)를 건너뛴다.
      do { docNo = nextId(def.prefix); } while (q.get('SELECT 1 AS x FROM records WHERE site_id = ? AND type = ? AND doc_no = ?', siteId, type, docNo));
    }
    uniqueDocNo(siteId, type, docNo);
    const now = Date.now();
    q.run(
      `INSERT INTO records(id, site_id, type, doc_no, title, company, category, work_type, doc_date, status, action_status, author_id, author_category, data, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      newId, siteId, type, docNo, f.title, f.company, f.category, f.work_type, f.doc_date, f.status, f.action_status, user.id, f.author_category, JSON.stringify(f.data), now, now,
    );
    logEvent({ entity: 'record', entityId: newId, siteId, event: 'record_created', actorId: user.id, detail: { docNo, title: f.title } });
    return newId;
  });
  return recordDetail(user, id);
}

export function updateRecord(user, id, body) {
  const r = getRecordRow(id);
  assertSiteAccess(user, r.site_id);
  const def = typeDef(r.type);
  const existing = { data: json.parse(r.data, {}) };
  const f = def.normalize(body, existing);
  tx(() => {
    const docNo = f.doc_no || r.doc_no;
    uniqueDocNo(r.site_id, r.type, docNo, id);
    const before = { ...Object.fromEntries(FIELDS.map((k) => [k, r[k]])), data: json.parse(r.data, {}) };
    const next = { ...f, doc_no: docNo };
    const changed = FIELDS.filter((k) => (before[k] ?? null) !== (next[k] ?? null));
    if (JSON.stringify(before.data) !== JSON.stringify(f.data)) changed.push('data');
    q.run(
      `UPDATE records SET doc_no = ?, title = ?, company = ?, category = ?, work_type = ?, doc_date = ?, status = ?, action_status = ?, author_category = ?, data = ?, updated_at = ? WHERE id = ?`,
      docNo, f.title, f.company, f.category, f.work_type, f.doc_date, f.status, f.action_status, f.author_category, JSON.stringify(f.data), Date.now(), id,
    );
    if (changed.length) {
      const detail = { changed };
      if (r.type === 'additional_hazard' && before.action_status !== next.action_status) detail.actionStatus = { from: before.action_status, to: next.action_status };
      if (r.type === 'work_permit' && before.status !== next.status) detail.status = { from: before.status, to: next.status };
      logEvent({ entity: 'record', entityId: id, siteId: r.site_id, event: 'record_updated', actorId: user.id, detail });
    }
  });
  return recordDetail(user, id);
}

/* ---------------- 위험성 평가 항목·댓글 ---------------- */

function assessmentRecord(user, id) {
  const r = getRecordRow(id);
  assertSiteAccess(user, r.site_id);
  if (!isAssessment(r.type)) throw badRequest('위험성 평가 문서만 항목을 가집니다.', 'validation');
  return r;
}

export function saveItem(user, recordId, itemId, body) {
  const r = assessmentRecord(user, recordId);
  const ongoing = r.type === 'ongoing_assessment';
  const f = normalizeItem(body, ongoing);
  const score = f.frequency ? scoreOf(f.frequency, f.severity) : null;
  const residual = f.residual_frequency ? scoreOf(f.residual_frequency, f.residual_severity) : null;
  const vals = { ...f, score, grade: gradeOf(score), residual_score: residual, residual_grade: gradeOf(residual) };
  tx(() => {
    const now = Date.now();
    if (itemId) {
      const cur = q.get('SELECT id FROM record_items WHERE id = ? AND record_id = ?', itemId, recordId);
      if (!cur) throw notFound('평가 항목을 찾을 수 없습니다.');
      q.run(
        `UPDATE record_items SET work_type=?, location=?, subject=?, hazards=?, incident_type=?, frequency=?, severity=?, score=?, grade=?, priority=?,
                reduction_measures=?, residual_frequency=?, residual_severity=?, residual_score=?, residual_grade=?, headcount=?, assignee=?, verifier=?,
                work_from=?, work_to=?, policy_version=?, updated_at=? WHERE id=?`,
        vals.work_type, vals.location, vals.subject, vals.hazards, vals.incident_type, vals.frequency, vals.severity, vals.score, vals.grade, vals.priority,
        vals.reduction_measures, vals.residual_frequency, vals.residual_severity, vals.residual_score, vals.residual_grade, vals.headcount, vals.assignee, vals.verifier,
        vals.work_from, vals.work_to, POLICY_VERSION, now, itemId,
      );
      logEvent({ entity: 'record', entityId: recordId, siteId: r.site_id, event: 'item_updated', actorId: user.id, detail: { itemId, score } });
    } else {
      const seq = (q.get('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM record_items WHERE record_id = ?', recordId)).n;
      const newId = nextId('ITM', 6);
      q.run(
        `INSERT INTO record_items(id, record_id, seq, work_type, location, subject, hazards, incident_type, frequency, severity, score, grade, priority,
                reduction_measures, residual_frequency, residual_severity, residual_score, residual_grade, headcount, assignee, verifier, work_from, work_to,
                policy_version, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        newId, recordId, seq, vals.work_type, vals.location, vals.subject, vals.hazards, vals.incident_type, vals.frequency, vals.severity, vals.score, vals.grade, vals.priority,
        vals.reduction_measures, vals.residual_frequency, vals.residual_severity, vals.residual_score, vals.residual_grade, vals.headcount, vals.assignee, vals.verifier,
        vals.work_from, vals.work_to, POLICY_VERSION, now, now,
      );
      logEvent({ entity: 'record', entityId: recordId, siteId: r.site_id, event: 'item_added', actorId: user.id, detail: { itemId: newId, score } });
    }
    q.run('UPDATE records SET updated_at = ? WHERE id = ?', now, recordId);
  });
  return recordDetail(user, recordId);
}

export function deleteItem(user, recordId, itemId) {
  const r = assessmentRecord(user, recordId);
  tx(() => {
    const cur = q.get('SELECT id FROM record_items WHERE id = ? AND record_id = ?', itemId, recordId);
    if (!cur) throw notFound('평가 항목을 찾을 수 없습니다.');
    q.run('DELETE FROM record_comments WHERE item_id = ?', itemId);
    q.run("UPDATE files SET item_id = NULL WHERE ref_type = 'record' AND item_id = ?", itemId);
    q.run('DELETE FROM record_items WHERE id = ?', itemId);
    q.run('UPDATE records SET updated_at = ? WHERE id = ?', Date.now(), recordId);
    logEvent({ entity: 'record', entityId: recordId, siteId: r.site_id, event: 'item_deleted', actorId: user.id, detail: { itemId } });
  });
  return recordDetail(user, recordId);
}

export function addComment(user, recordId, itemId, body) {
  const r = assessmentRecord(user, recordId);
  const item = q.get('SELECT id FROM record_items WHERE id = ? AND record_id = ?', itemId, recordId);
  if (!item) throw notFound('평가 항목을 찾을 수 없습니다.');
  const group = oneOf(body.group, '작성자 구분', AUTHOR_GROUPS.map((g) => g.key));
  const text = str(body.body, '의견', { required: true, max: 1000 });
  tx(() => {
    q.run('INSERT INTO record_comments(record_id, item_id, author_id, author_group, body, created_at) VALUES (?,?,?,?,?,?)', recordId, itemId, user.id, group, text, Date.now());
    logEvent({ entity: 'record', entityId: recordId, siteId: r.site_id, event: 'comment_added', actorId: user.id, detail: { itemId, group } });
  });
  return recordDetail(user, recordId);
}

/* ---------------- 첨부 ---------------- */

export function addAttachment(user, recordId, { category, itemId, name, buf }) {
  const r = getRecordRow(recordId);
  assertSiteAccess(user, r.site_id);
  const def = typeDef(r.type);
  const cat = oneOf(category, '첨부 분류', def.attachmentCategories.map((c) => c.key));
  if (!buf?.length) throw badRequest('빈 파일은 올릴 수 없습니다.', 'invalid_file');
  if (buf.length > config.limits.attachmentBytes) throw badRequest(`첨부 파일은 ${Math.round(config.limits.attachmentBytes / 1048576)}MB 이하여야 합니다.`, 'file_too_large');
  const mime = sniffMime(buf);
  if (!mime || !ATTACHMENT_MIMES.includes(mime)) throw badRequest('JPEG, PNG, WebP 이미지와 PDF만 올릴 수 있습니다.', 'invalid_file');
  if (itemId) {
    const item = q.get('SELECT id FROM record_items WHERE id = ? AND record_id = ?', itemId, recordId);
    if (!item) throw notFound('평가 항목을 찾을 수 없습니다.');
  }
  const fileName = cleanFilename(name, 'attachment');
  const blob = writeBlob(r.site_id, buf, mime);
  try {
    tx(() => {
      insertFileRow({ siteId: r.site_id, uploaderId: user.id, refType: 'record', refId: recordId, itemId: itemId || null, category: cat, name: fileName, mime, blob });
      q.run('UPDATE records SET updated_at = ? WHERE id = ?', Date.now(), recordId);
      logEvent({ entity: 'record', entityId: recordId, siteId: r.site_id, event: 'attachment_added', actorId: user.id, detail: { name: fileName, category: cat } });
    });
  } catch (e) {
    removeBlobs([blob.storageKey]);
    throw e;
  }
  return recordDetail(user, recordId);
}
