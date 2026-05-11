export interface ParsedCommit {
  hash: string;
  author: string;
  date: string;
  message: string;
  files: ParsedFile[];
}

export interface ParsedFile {
  path: string;
  insertions: number;
  deletions: number;
}

const COMMIT_RE = /^[a-f0-9]{40}\|/;
const NUMSTAT_RE = /^(\d+|-)\t(\d+|-)\t/;

export function parseNumstatLog(raw: string): ParsedCommit[] {
  const commits: ParsedCommit[] = [];
  let current: ParsedCommit | null = null;

  for (const line of raw.split("\n")) {
    if (line === "") continue;

    if (COMMIT_RE.test(line)) {
      const parts = line.split("|");
      if (parts.length < 4) continue;
      current = {
        hash: parts[0],
        author: parts[1],
        date: parts[2],
        message: parts.slice(3).join("|"),
        files: [],
      };
      commits.push(current);
    } else if (current && NUMSTAT_RE.test(line)) {
      const cols = line.split("\t");
      if (cols.length < 3) continue;
      if (cols[0] === "-" && cols[1] === "-") continue;
      current.files.push({
        path: cols[2],
        insertions: parseInt(cols[0], 10) || 0,
        deletions: parseInt(cols[1], 10) || 0,
      });
    }
  }

  return commits;
}
