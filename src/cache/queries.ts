import type { Database as SqlJsDatabase } from "sql.js";
import { openDb, closeDb, queryAll, queryOne, run } from "./db.js";
import { git, getCurrentHead } from "../git/executor.js";
import { parseNumstatLog, type ParsedCommit } from "../git/parser.js";
import { daysAgo } from "../utils/time.js";

const STALE_MS = 10 * 60 * 1000;
const FULL_DUMP_DAYS = 3650;

export async function ensureCacheFresh(cwd: string): Promise<void> {
  const database = await openDb(cwd);
  const head = getCurrentHead(cwd);

  const lastHash = queryOne(database, "SELECT value FROM cache_meta WHERE key = :key", { ":key": "head" });
  const lastUpdate = queryOne(database, "SELECT value FROM cache_meta WHERE key = :key", { ":key": "last_update" });

  const now = Date.now();
  const stale = !lastUpdate || now - Number(lastUpdate.value) > STALE_MS;

  if (lastHash?.value === head && !stale) return;

  if (lastHash?.value && !stale) {
    await incrementalUpdate(database, cwd, String(lastHash.value), head);
  } else {
    await fullImport(database, cwd);
  }

  run(database, "INSERT OR REPLACE INTO cache_meta (key, value) VALUES (:key, :value)", { ":key": "head", ":value": head });
  run(database, "INSERT OR REPLACE INTO cache_meta (key, value) VALUES (:key, :value)", { ":key": "last_update", ":value": String(now) });

  closeDb();
}

async function fullImport(database: SqlJsDatabase, cwd: string): Promise<void> {
  run(database, "DELETE FROM commit_files", {});
  run(database, "DELETE FROM commits", {});

  const since = daysAgo(FULL_DUMP_DAYS);
  const raw = git(
    ["log", "--all", `--since=${since}`, "--format=%H|%an|%aI|%s", "--numstat"],
    cwd,
  );

  const commits = parseNumstatLog(raw);
  insertCommits(database, commits);
}

async function incrementalUpdate(
  database: SqlJsDatabase,
  cwd: string,
  from: string,
  to: string,
): Promise<void> {
  const range = `${from}..${to}`;
  const raw = git(
    ["log", range, "--format=%H|%an|%aI|%s", "--numstat"],
    cwd,
  );

  const commits = parseNumstatLog(raw);
  if (commits.length > 0) {
    insertCommits(database, commits);
  }
}

function insertCommits(
  database: SqlJsDatabase,
  commits: ParsedCommit[],
): void {
  for (const c of commits) {
    run(database, "INSERT OR IGNORE INTO commits (hash, author_name, date, message) VALUES (:hash, :author, :date, :message)", {
      ":hash": c.hash,
      ":author": c.author,
      ":date": c.date,
      ":message": c.message,
    });
    for (const f of c.files) {
      run(database, "INSERT OR IGNORE INTO commit_files (commit_hash, file_path, insertions, deletions) VALUES (:hash, :path, :ins, :del)", {
        ":hash": c.hash,
        ":path": f.path,
        ":ins": f.insertions,
        ":del": f.deletions,
      });
    }
  }
}

export async function queryChurn(
  cwd: string,
  days: number,
  topN: number,
  filePath?: string,
): Promise<Array<{ file: string; commits: number; insertions: number; deletions: number }>> {
  await ensureCacheFresh(cwd);
  const database = await openDb(cwd);
  const since = daysAgo(days);

  let sql = `
    SELECT
      cf.file_path AS file,
      COUNT(DISTINCT cf.commit_hash) AS commits,
      SUM(cf.insertions) AS insertions,
      SUM(cf.deletions) AS deletions
    FROM commit_files cf
    JOIN commits c ON c.hash = cf.commit_hash
    WHERE c.date >= :since
  `;
  const params: Record<string, string | number> = { ":since": since };

  if (filePath) {
    sql += ` AND cf.file_path LIKE :path`;
    params[":path"] = `%${filePath}%`;
  }

  sql += ` GROUP BY cf.file_path ORDER BY commits DESC LIMIT :top`;
  params[":top"] = topN;

  return queryAll(database, sql, params) as any[];
}

export async function queryCouplings(
  cwd: string,
  filePath: string,
  days: number,
): Promise<Array<{ file: string; co_commits: number }>> {
  await ensureCacheFresh(cwd);
  const database = await openDb(cwd);
  const since = daysAgo(days);

  return queryAll(
    database,
    `
    SELECT
      cf2.file_path AS file,
      COUNT(DISTINCT cf2.commit_hash) AS co_commits
    FROM commit_files cf1
    JOIN commit_files cf2 ON cf1.commit_hash = cf2.commit_hash
    JOIN commits c ON c.hash = cf1.commit_hash
    WHERE cf1.file_path LIKE :path
      AND cf2.file_path != cf1.file_path
      AND c.date >= :since
    GROUP BY cf2.file_path
    ORDER BY co_commits DESC
    LIMIT 30
    `,
    { ":path": `%${filePath}%`, ":since": since },
  ) as any[];
}

export async function queryFileHistory(
  cwd: string,
  filePath: string,
  days?: number,
): Promise<Array<{ hash: string; author: string; date: string; message: string; insertions: number; deletions: number }>> {
  await ensureCacheFresh(cwd);
  const database = await openDb(cwd);

  let sql = `
    SELECT DISTINCT
      c.hash,
      c.author_name AS author,
      c.date,
      c.message,
      COALESCE(cf.insertions, 0) AS insertions,
      COALESCE(cf.deletions, 0) AS deletions
    FROM commits c
    JOIN commit_files cf ON cf.commit_hash = c.hash
    WHERE cf.file_path LIKE :path
  `;
  const params: Record<string, string | number> = { ":path": `%${filePath}%` };

  if (days) {
    sql += ` AND c.date >= :since`;
    params[":since"] = daysAgo(days);
  }

  sql += ` ORDER BY c.date DESC LIMIT 100`;

  return queryAll(database, sql, params) as any[];
}

export async function queryContributors(
  cwd: string,
  days: number,
  topN: number,
  filePath?: string,
): Promise<Array<{ author: string; commits: number; insertions: number; deletions: number }>> {
  await ensureCacheFresh(cwd);
  const database = await openDb(cwd);
  const since = daysAgo(days);

  let sql = `
    SELECT
      c.author_name AS author,
      COUNT(DISTINCT c.hash) AS commits,
      SUM(cf.insertions) AS insertions,
      SUM(cf.deletions) AS deletions
    FROM commits c
    JOIN commit_files cf ON cf.commit_hash = c.hash
    WHERE c.date >= :since
  `;
  const params: Record<string, string | number> = { ":since": since };

  if (filePath) {
    sql += ` AND cf.file_path LIKE :path`;
    params[":path"] = `%${filePath}%`;
  }

  sql += ` GROUP BY c.author_name ORDER BY commits DESC LIMIT :top`;
  params[":top"] = topN;

  return queryAll(database, sql, params) as any[];
}

export async function queryCommits(
  cwd: string,
  opts: {
    filePath?: string;
    author?: string;
    days?: number;
    messagePattern?: string;
    max: number;
  },
): Promise<Array<{ hash: string; author: string; date: string; message: string }>> {
  await ensureCacheFresh(cwd);
  const database = await openDb(cwd);

  const conditions: string[] = [];
  const params: Record<string, string | number> = {};

  if (opts.filePath) {
    conditions.push("cf.file_path LIKE :filepath");
    params[":filepath"] = `%${opts.filePath}%`;
  }
  if (opts.author) {
    conditions.push("c.author_name LIKE :author");
    params[":author"] = `%${opts.author}%`;
  }
  if (opts.days) {
    conditions.push("c.date >= :since");
    params[":since"] = daysAgo(opts.days);
  }
  if (opts.messagePattern) {
    conditions.push("c.message LIKE :msg");
    params[":msg"] = `%${opts.messagePattern}%`;
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const join = opts.filePath ? "JOIN commit_files cf ON cf.commit_hash = c.hash" : "";
  const sql = `
    SELECT DISTINCT
      c.hash,
      c.author_name AS author,
      c.date,
      c.message
    FROM commits c
    ${join}
    ${where}
    ORDER BY c.date DESC
    LIMIT :max
  `;
  params[":max"] = opts.max;

  return queryAll(database, sql, params) as any[];
}

export async function queryImpact(
  cwd: string,
  days: number,
  topN: number,
): Promise<Array<{ file: string; total_lines: number; insertions: number; deletions: number; commits: number }>> {
  await ensureCacheFresh(cwd);
  const database = await openDb(cwd);
  const since = daysAgo(days);

  return queryAll(
    database,
    `
    SELECT
      cf.file_path AS file,
      SUM(cf.insertions + cf.deletions) AS total_lines,
      SUM(cf.insertions) AS insertions,
      SUM(cf.deletions) AS deletions,
      COUNT(DISTINCT cf.commit_hash) AS commits
    FROM commit_files cf
    JOIN commits c ON c.hash = cf.commit_hash
    WHERE c.date >= :since
    GROUP BY cf.file_path
    ORDER BY total_lines DESC
    LIMIT :top
    `,
    { ":since": since, ":top": topN },
  ) as any[];
}

export async function querySummary(
  cwd: string,
  days: number,
): Promise<{
  totalCommits: number;
  activeContributors: number;
  totalFiles: number;
  topFiles: Array<{ file: string; commits: number }>;
  busiestDay: string;
}> {
  await ensureCacheFresh(cwd);
  const database = await openDb(cwd);
  const since = daysAgo(days);

  const totalCommits = queryOne(
    database,
    "SELECT COUNT(*) AS cnt FROM commits WHERE date >= :since",
    { ":since": since },
  ) as { cnt: number };

  const activeContributors = queryOne(
    database,
    "SELECT COUNT(DISTINCT author_name) AS cnt FROM commits WHERE date >= :since",
    { ":since": since },
  ) as { cnt: number };

  const totalFiles = queryOne(
    database,
    `SELECT COUNT(DISTINCT cf.file_path) AS cnt
     FROM commit_files cf
     JOIN commits c ON c.hash = cf.commit_hash
     WHERE c.date >= :since`,
    { ":since": since },
  ) as { cnt: number };

  const topFiles = queryAll(
    database,
    `
    SELECT cf.file_path AS file, COUNT(DISTINCT cf.commit_hash) AS commits
    FROM commit_files cf
    JOIN commits c ON c.hash = cf.commit_hash
    WHERE c.date >= :since
    GROUP BY cf.file_path
    ORDER BY commits DESC
    LIMIT 10
    `,
    { ":since": since },
  ) as Array<{ file: string; commits: number }>;

  const busiestDay = queryOne(
    database,
    `
    SELECT date(c.date) AS day, COUNT(*) AS cnt
    FROM commits c
    WHERE c.date >= :since
    GROUP BY day
    ORDER BY cnt DESC
    LIMIT 1
    `,
    { ":since": since },
  ) as { day: string; cnt: number } | undefined;

  return {
    totalCommits: totalCommits?.cnt ?? 0,
    activeContributors: activeContributors?.cnt ?? 0,
    totalFiles: totalFiles?.cnt ?? 0,
    topFiles,
    busiestDay: busiestDay
      ? `${busiestDay.day} (${busiestDay.cnt} commits)`
      : "n/a",
  };
}

export interface ActivityCategory {
  category: string;
  label: string;
  commits: number;
  insertions: number;
  deletions: number;
  topFiles: Array<{ file: string; commits: number }>;
  recentCommits: Array<{ hash: string; author: string; date: string; message: string }>;
}

const CATEGORY_RULES: Array<{ category: string; label: string; prefixes: string[]; keywords: string[] }> = [
  { category: "feat",      label: "Feature",     prefixes: ["feat:", "feature:", "add:", "added:", "introduce:"],             keywords: ["add ", "new ", "introduce ", "implement "] },
  { category: "fix",       label: "Bug Fix",     prefixes: ["fix:", "bug:", "bugfix:", "hotfix:", "patch:"],                      keywords: ["fix ", "bug", "crash", "broken", "regression", "resolve "] },
  { category: "refactor",  label: "Refactor",    prefixes: ["refactor:", "clean:", "tidy:", "simplify:", "cleanup:"],               keywords: ["refactor", "clean up", "simplify", "reorganize", "extract "] },
  { category: "docs",      label: "Docs",        prefixes: ["docs:", "doc:", "document:", "readme:"],                             keywords: ["document", "readme", "comment"] },
  { category: "test",      label: "Test",        prefixes: ["test:", "spec:", "tests:", "specs:"],                                 keywords: ["test", "spec", "coverage"] },
  { category: "chore",     label: "Chore",       prefixes: ["chore:", "build:", "ci:", "deps:", "dep:", "bump:", "release:"],     keywords: ["bump", "update dependency", "upgrade ", "ci ", "workflow"] },
  { category: "perf",      label: "Perf",        prefixes: ["perf:", "performance:", "optimize:", "speed:"],                       keywords: ["performance", "optimize", "faster", "slow", "speed up"] },
  { category: "style",     label: "Style",       prefixes: ["style:", "format:", "lint:", "linting:", "prettier:"],                keywords: ["format", "lint", "whitespace", "indent"] },
  { category: "revert",    label: "Revert",      prefixes: ["revert:", "undo:"],                                                   keywords: ["revert", "rollback"] },
];

function classifyCommit(message: string): { category: string; label: string } {
  const lower = message.toLowerCase().trim();
  for (const rule of CATEGORY_RULES) {
    for (const prefix of rule.prefixes) {
      if (lower.startsWith(prefix)) return { category: rule.category, label: rule.label };
    }
  }
  for (const rule of CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) return { category: rule.category, label: rule.label };
    }
  }
  return { category: "other", label: "Other" };
}

export async function queryActivity(
  cwd: string,
  days: number,
): Promise<ActivityCategory[]> {
  await ensureCacheFresh(cwd);
  const database = await openDb(cwd);
  const since = daysAgo(days);

  const commits = queryAll(
    database,
    `
    SELECT c.hash, c.author_name AS author, c.date, c.message
    FROM commits c
    WHERE c.date >= :since
    ORDER BY c.date DESC
    `,
    { ":since": since },
  ) as Array<{ hash: string; author: string; date: string; message: string }>;

  const catMap = new Map<string, {
    commits: number;
    insertions: number;
    deletions: number;
    recentCommits: Array<{ hash: string; author: string; date: string; message: string }>;
    fileCommitMap: Map<string, number>;
  }>();

  for (const c of commits) {
    const cls = classifyCommit(c.message);

    let entry = catMap.get(cls.category);
    if (!entry) {
      entry = {
        commits: 0,
        insertions: 0,
        deletions: 0,
        recentCommits: [],
        fileCommitMap: new Map(),
      };
      catMap.set(cls.category, entry);
    }

    entry.commits++;

    const files = queryAll(
      database,
      `SELECT file_path AS file, insertions, deletions FROM commit_files WHERE commit_hash = :hash`,
      { ":hash": c.hash },
    ) as Array<{ file: string; insertions: number; deletions: number }>;

    for (const f of files) {
      entry.insertions += Number(f.insertions) || 0;
      entry.deletions += Number(f.deletions) || 0;
      const prev = entry.fileCommitMap.get(f.file) || 0;
      entry.fileCommitMap.set(f.file, prev + 1);
    }

    if (entry.recentCommits.length < 5) {
      entry.recentCommits.push(c);
    }
  }

  const categories: ActivityCategory[] = [];
  for (const [cat, data] of catMap) {
    const rule = CATEGORY_RULES.find(r => r.category === cat);
    const sorted = [...data.fileCommitMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([file, cnt]) => ({ file, commits: cnt }));
    categories.push({
      category: cat,
      label: rule?.label || "Other",
      commits: data.commits,
      insertions: data.insertions,
      deletions: data.deletions,
      topFiles: sorted,
      recentCommits: data.recentCommits,
    });
  }

  categories.sort((a, b) => b.commits - a.commits);
  return categories;
}
