// Cloudflare Durable Object의 SQLite(ctx.storage.sql) 위에 node:sqlite(DatabaseSync)와 같은 모양의 얇은 어댑터를 만든다.
// Durable Object의 SQLite도 동기 API라서 기존 서비스 코드(q.get/q.all/q.run, tx)를 그대로 쓸 수 있다.

const norm = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'bigint' ? Number(v) : v);

export function createCfDb(storage) {
  const sql = storage.sql;
  return {
    /** 여러 문장을 한 번에 실행한다. PRAGMA와 트랜잭션 문은 Durable Object가 직접 처리하므로 무시한다. */
    exec(text) {
      const body = text.replace(/PRAGMA[^;]*;/gi, '').trim();
      if (!body || /^(BEGIN|COMMIT|ROLLBACK)\b/i.test(body)) return;
      sql.exec(body).toArray();
    },
    prepare(text) {
      const isInsert = /^\s*INSERT\b/i.test(text);
      return {
        get: (...p) => sql.exec(text, ...p.map(norm)).toArray()[0],
        all: (...p) => sql.exec(text, ...p.map(norm)).toArray(),
        run: (...p) => {
          const cur = sql.exec(text, ...p.map(norm));
          cur.toArray();
          const lastInsertRowid = isInsert ? sql.exec('SELECT last_insert_rowid() AS id').one().id : 0;
          return { changes: cur.rowsWritten, lastInsertRowid };
        },
      };
    },
    /** 콜백 전체를 하나의 트랜잭션으로 묶는다. 예외가 나면 되돌린다. 콜백 안에서 await 하지 말 것. */
    transactionSync: (fn) => storage.transactionSync(fn),
    close() {},
  };
}
