import { queryCouplings } from "../cache/queries.js";
import { table, truncate } from "../utils/formatting.js";

export const couplingsTool = {
  name: "git_couplings",
  description:
    "Find files that are frequently committed together with the target file. Use to discover implicit dependencies.",
  inputSchema: {
    type: "object" as const,
    properties: {
      file_path: {
        type: "string",
        description: "File path to analyze co-change patterns for",
      },
      days: {
        type: "number",
        description: "Number of days to look back (default: 90)",
        default: 90,
      },
    },
    required: ["file_path"],
  },
};

export async function handleCouplings(args: {
  file_path: string;
  days?: number;
}, cwd: string): Promise<string> {
  const days = args.days ?? 90;
  const rows = await queryCouplings(cwd, args.file_path, days);

  if (rows.length === 0) {
    return `No co-change patterns found for \`${args.file_path}\` in the last ${days} days.`;
  }

  const maxCo = rows[0]?.co_commits ?? 1;

  const lines = rows.map((r, i) => [
    String(i + 1),
    truncate(r.file, 70),
    String(r.co_commits),
    `${Math.round((r.co_commits / maxCo) * 100)}%`,
  ]);

  return (
    `## Co-Change Couplings for \`${args.file_path}\`\n` +
    `_Files most frequently committed together (last ${days} days)_\n\n` +
    table(["#", "File", "Co-Commits", "Strength"], lines) +
    `\n\n_${rows.length} coupled files found_`
  );
}
