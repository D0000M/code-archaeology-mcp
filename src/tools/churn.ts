import { queryChurn } from "../cache/queries.js";
import { table, bar, truncate } from "../utils/formatting.js";

export const churnTool = {
  name: "git_churn",
  description:
    "Show files ranked by commit frequency in the last N days. Use to find the most actively modified modules.",
  inputSchema: {
    type: "object" as const,
    properties: {
      path: {
        type: "string",
        description: "Filter to files under this directory (optional)",
      },
      days: {
        type: "number",
        description: "Number of days to look back (default: 90)",
        default: 90,
      },
      top: {
        type: "number",
        description: "Number of top files to show (default: 20)",
        default: 20,
      },
    },
  },
};

export async function handleChurn(args: {
  path?: string;
  days?: number;
  top?: number;
}, cwd: string): Promise<string> {
  const days = args.days ?? 90;
  const topN = args.top ?? 20;
  const rows = await queryChurn(cwd, days, topN, args.path);

  if (rows.length === 0) {
    return `No commits found in the last ${days} days${args.path ? ` under \`${args.path}\`` : ""}.`;
  }

  const maxCommits = rows[0]?.commits ?? 1;
  const scope = args.path ? ` under \`${args.path}\`` : "";

  const lines = rows.map((r) => [
    truncate(r.file, 60),
    String(r.commits),
    bar(r.commits, maxCommits),
    `+${r.insertions} -${r.deletions}`,
  ]);

  return `## Git Churn — Last ${days} days${scope}\n\n` +
    table(["File", "Commits", "Frequency", "+/-"], lines) +
    `\n\n_${rows.length} files shown_`;
}
