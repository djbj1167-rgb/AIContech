import { q, json } from '../db/index.js';

export function logEvent({ entity, entityId, siteId = null, event, actorId = null, detail = null }) {
  q.run(
    'INSERT INTO history(entity, entity_id, site_id, event, actor_id, detail, at) VALUES (?,?,?,?,?,?,?)',
    entity, entityId, siteId, event, actorId, detail ? JSON.stringify(detail) : null, Date.now(),
  );
}

export function listHistory(entity, entityId) {
  return q.all(
    `SELECT h.id, h.event, h.detail, h.at, h.actor_id AS actorId, u.name AS actorName
       FROM history h LEFT JOIN users u ON u.id = h.actor_id
      WHERE h.entity = ? AND h.entity_id = ? ORDER BY h.id`,
    entity, entityId,
  ).map((r) => ({ ...r, detail: json.parse(r.detail) }));
}
