/**
 * A D1-shaped database on Node's built-in SQLite (D1 is SQLite), so the real SQL of the sync endpoint runs in the tests
 * without Cloudflare or an account.
 */
import { readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Like, D1Statement } from '../../worker/handler';

class Stmt implements D1Statement {
  constructor(
    private readonly db: DatabaseSync,
    readonly sql: string,
    readonly values: SQLInputValue[] = [],
  ) {}
  bind(...values: unknown[]): D1Statement {
    return new Stmt(this.db, this.sql, values as SQLInputValue[]);
  }
  async run(): Promise<unknown> {
    return this.db.prepare(this.sql).run(...this.values);
  }
  async first<T>(): Promise<T | null> {
    return (this.db.prepare(this.sql).get(...this.values) as T | undefined) ?? null;
  }
  rows(): Record<string, unknown>[] {
    return this.db.prepare(this.sql).all(...this.values) as Record<string, unknown>[];
  }
}

export interface TestDb extends D1Like {
  raw: DatabaseSync;
}

export function createTestDb(): TestDb {
  const raw = new DatabaseSync(':memory:');
  raw.exec(readFileSync(new URL('../../worker/schema.sql', import.meta.url), 'utf8'));
  return {
    raw,
    prepare: (sql) => new Stmt(raw, sql),
    async batch(statements) {
      raw.exec('BEGIN');
      try {
        const out = statements.map((s) => {
          const st = s as Stmt;
          if (/^\s*SELECT/i.test(st.sql)) return { results: st.rows() };
          raw.prepare(st.sql).run(...st.values);
          return { results: [] };
        });
        raw.exec('COMMIT');
        return out as never;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    },
  };
}
