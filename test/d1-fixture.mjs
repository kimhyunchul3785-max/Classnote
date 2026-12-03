import { DatabaseSync } from 'node:sqlite';

// Runs the worker's SQL on SQLite. The async reads deliberately allow other
// requests to interleave, as they do between calls to a remote D1 binding.
export function createTestDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys=ON;');
  class Statement {
    constructor(sql, params = []) {
      this.sql = sql;
      this.params = params;
    }
    bind(...params) {
      return new Statement(this.sql, params);
    }
    execute() {
      const stmt = sqlite.prepare(this.sql);
      const results = stmt.all(...this.params);
      const changed = /^\s*(?:INSERT|UPDATE|DELETE|REPLACE)/i.test(this.sql)
        ? sqlite.prepare('SELECT changes() AS n').get().n : 0;
      return { success:true, results, meta:{changed_db:changed > 0, changes:changed, rows_written:changed, rows_read:results.length} };
    }
    async all() { return this.execute(); }
    async run() { return this.execute(); }
    async first(column) {
      const row = this.execute().results[0];
      return row ? (column === undefined ? row : row[column] ?? null) : null;
    }
    async raw() { return this.execute().results.map(row => Object.values(row)); }
  }
  const db = {
    prepare: sql => new Statement(sql),
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(stmt => stmt.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    async exec(sql) { sqlite.exec(sql); return {count:1,duration:0}; },
    withSession() { return db; },
    close() { sqlite.close(); },
  };
  return db;
}
