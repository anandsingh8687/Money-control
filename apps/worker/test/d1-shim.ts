// A D1Database stand-in on Node's built-in SQLite, so the Worker's handlers run against the real schema
// with no network and no Cloudflare runtime. Only what the Worker uses is implemented.

import { readdirSync, readFileSync } from "node:fs";
import type { DatabaseSync, StatementSync, SupportedValueType } from "node:sqlite";

// Loaded through process.getBuiltinModule because vitest's module runner does not know the node:sqlite
// specifier (it exists only with the node: prefix).
const { DatabaseSync: Database } = process.getBuiltinModule("node:sqlite");

type Row = Record<string, unknown>;
interface Result { results: Row[]; success: true; meta: { duration: number; changes: number; last_row_id: number; changed_db: boolean; rows_read: number; rows_written: number; size_after: number } }

const READS = /^\s*(select|with|pragma)\b|\breturning\b/i;

// D1 rejects undefined; the shim follows the test brief and binds it as null. Booleans bind as 0/1 as in D1.
const bindable = (v: unknown): SupportedValueType => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : (v as SupportedValueType));

const result = (results: Row[], changes = 0, lastRowId = 0): Result => ({
  results, success: true,
  meta: { duration: 0, changes, last_row_id: lastRowId, changed_db: changes > 0, rows_read: results.length, rows_written: changes, size_after: 0 },
});

class Statement {
  constructor(private readonly db: D1Shim, private readonly sql: string, private readonly args: SupportedValueType[] = []) {}

  bind(...args: unknown[]): Statement {
    return new Statement(this.db, this.sql, args.map(bindable));
  }

  /** Runs synchronously; batch() relies on that to keep its transaction whole. */
  execute(): Result {
    const s = this.db.compiled(this.sql);
    if (READS.test(this.sql)) return result((s.all(...this.args) as Row[]).map((r) => ({ ...r })));
    const r = s.run(...this.args);
    return result([], Number(r.changes), Number(r.lastInsertRowid));
  }

  async first<T = Row>(column?: string): Promise<T | null> {
    const row = this.db.compiled(this.sql).get(...this.args) as Row | undefined;
    if (!row) return null;
    if (column === undefined) return { ...row } as T;
    if (!(column in row)) throw new Error(`D1_ERROR: no such column: ${column}`);
    return row[column] as T;
  }

  async all(): Promise<Result> { return this.execute(); }
  async run(): Promise<Result> { return this.execute(); }
}

export class D1Shim {
  readonly sqlite: DatabaseSync;
  private readonly cache = new Map<string, StatementSync>();

  constructor() {
    this.sqlite = new Database(":memory:");
    const dir = new URL("../migrations/", import.meta.url);
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) this.sqlite.exec(readFileSync(new URL(f, dir), "utf8"));
  }

  compiled(sql: string): StatementSync {
    let s = this.cache.get(sql);
    if (!s) { s = this.sqlite.prepare(sql); this.cache.set(sql, s); }
    return s;
  }

  prepare(sql: string): Statement {
    return new Statement(this, sql);
  }

  /** Like D1: the statements run in order inside one transaction, and all fail if one does. */
  async batch(statements: Statement[]): Promise<Result[]> {
    this.sqlite.exec("BEGIN");
    try {
      const out = statements.map((s) => s.execute());
      this.sqlite.exec("COMMIT");
      return out;
    } catch (e) {
      this.sqlite.exec("ROLLBACK");
      throw e;
    }
  }

  async exec(sql: string): Promise<{ count: number; duration: number }> {
    this.sqlite.exec(sql);
    return { count: sql.split(";").filter((s) => s.trim()).length, duration: 0 };
  }
}
