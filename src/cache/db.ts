import initSqlJs, { type Database as SqlJsDatabase } from "sql.js";
import path from "node:path";
import fs from "node:fs";

let db: SqlJsDatabase | null = null;
let dbRepoRoot: string | null = null;

let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;

async function getSQL() {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  return SQL;
}

export function getDbPath(repoRoot: string): string {
  return path.join(repoRoot, ".git", "code-archaeology-cache.db");
}

export async function openDb(repoRoot: string): Promise<SqlJsDatabase> {
  if (db && dbRepoRoot === repoRoot) return db;
  closeDb();

  const sql = await getSQL();
  const dbPath = getDbPath(repoRoot);
  const dir = path.dirname(dbPath);

  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new sql.Database(buffer);
  } else {
    db = new sql.Database();
  }

  dbRepoRoot = repoRoot;
  ensureSchema(db);
  return db;
}

export function closeDb(): void {
  if (dbRepoRoot && db) {
    const dbPath = getDbPath(dbRepoRoot);
    try {
      const data = db.export();
      const buffer = Buffer.from(data);
      fs.writeFileSync(dbPath, buffer);
    } catch {}
    db.close();
    db = null;
    dbRepoRoot = null;
  }
}

function ensureSchema(database: SqlJsDatabase): void {
  database.run("PRAGMA journal_mode = OFF");
  database.run(`
    CREATE TABLE IF NOT EXISTS commits (
      hash        TEXT PRIMARY KEY,
      author_name TEXT NOT NULL,
      date        TEXT NOT NULL,
      message     TEXT NOT NULL
    )
  `);
  database.run(`
    CREATE TABLE IF NOT EXISTS commit_files (
      commit_hash TEXT NOT NULL,
      file_path   TEXT NOT NULL,
      insertions  INTEGER NOT NULL DEFAULT 0,
      deletions   INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (commit_hash, file_path)
    )
  `);
  database.run(
    `CREATE INDEX IF NOT EXISTS idx_commit_files_path ON commit_files(file_path)`,
  );
  database.run(
    `CREATE INDEX IF NOT EXISTS idx_commit_files_hash ON commit_files(commit_hash)`,
  );
  database.run(
    `CREATE INDEX IF NOT EXISTS idx_commits_date ON commits(date)`,
  );
  database.run(`
    CREATE TABLE IF NOT EXISTS cache_meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);
}

export function queryAll(
  database: SqlJsDatabase,
  sql: string,
  params: Record<string, string | number>,
): Array<Record<string, string | number>> {
  const stmt = database.prepare(sql);
  try {
    stmt.bind(params);
    const rows: Array<Record<string, string | number>> = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as Record<string, string | number>);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

export function queryOne(
  database: SqlJsDatabase,
  sql: string,
  params: Record<string, string | number>,
): Record<string, string | number> | undefined {
  const rows = queryAll(database, sql, params);
  return rows[0];
}

export function run(
  database: SqlJsDatabase,
  sql: string,
  params: Record<string, string | number>,
): void {
  const stmt = database.prepare(sql);
  try {
    stmt.bind(params);
    stmt.step();
  } finally {
    stmt.free();
  }
}
