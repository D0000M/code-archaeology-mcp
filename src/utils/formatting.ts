export function table(headers: string[], rows: string[][]): string {
  if (rows.length === 0) return "_No results._";

  const headerLine = `| ${headers.join(" | ")} |`;
  const sepLine = `|${headers.map(() => "---").join("|")}|`;
  const dataLines = rows.map((r) => `| ${r.join(" | ")} |`);

  return [headerLine, sepLine, ...dataLines].join("\n");
}

export function pad(n: number, width: number): string {
  return String(n).padStart(width);
}

export function bar(value: number, max: number, width: number = 20): string {
  if (max === 0) return "▏".repeat(width);
  const filled = Math.round((value / max) * width);
  return "█".repeat(filled) + "░".repeat(width - filled);
}

export function truncate(s: string, maxLen: number): string {
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 3) + "...";
}
