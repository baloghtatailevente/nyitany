'use strict';
const fs = require('fs');
const path = require('path');
const { Pool, types } = require('pg');

// DATE maradjon 'ÉÉÉÉ-HH-NN' szöveg (ne csússzon el időzóna miatt), a numeric és bigint legyen szám.
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(20, (v) => parseInt(v, 10));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://nyitany:nyitany@localhost:5432/nyitany',
  max: Number(process.env.DB_POOL_SIZE || 10),
});

function wrap(runner) {
  return {
    q: async (text, params = []) => (await runner.query(text, params)).rows,
    one: async (text, params = []) => (await runner.query(text, params)).rows[0] || null,
    run: async (text, params = []) => (await runner.query(text, params)).rowCount,
  };
}

const db = wrap(pool);

/** Tranzakció: fn(t) megkapja ugyanazt a q/one/run felületet. */
db.tx = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(wrap(client));
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* a kapcsolat már hibás */ }
    throw err;
  } finally {
    client.release();
  }
};

/** Séma futtatása induláskor, újrapróbálva, amíg az adatbázis elérhetővé nem válik. */
db.migrate = async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query(sql);
      return;
    } catch (err) {
      if (attempt >= 30) throw err;
      console.log(`Az adatbázis még nem érhető el (${err.code || err.message}), újrapróbálás...`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
};

db.end = () => pool.end();

module.exports = db;
