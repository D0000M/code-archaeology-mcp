import { queryImpact } from "../cache/queries.js";
import { table, bar, truncate } from "../utils/formatting.js";

export const impactTool = {
  name: "git_impact",
  description:
    "Show files ranked by total lines changed (insertions + deletions). Use to find where the heaviest churn is happening.",
  inputSchema: {
    type: "object" as const,
    properties: {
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

export async function handleImpact(args: {
  days?: number;
  top?: number;
}, cwd: string): Promise<string> {
  const days = args.days ?? 90;
  const topN = args.top ?? 20;
  const rows = await queryImpact(cwd, days, topN);

  if (rows.length === 0) {
    return `No commits found in the last ${days} days.`;
  }

  const maxLines = rows[0]?.total_lines ?? 1;

  const lines = rows.map((r) => [
    truncate(r.file, 60),
    String(r.total_lines),
    bar(r.total_lines, maxLines),
    String(r.commits),
    `+${r.insertions} -${r.deletions}`,
  ]);

  return (
    `## Impact Analysis — Last ${days} days\n` +
    `_Files ranked by total lines changed_\n\n` +
    table(["File", "Total Lines", "Impact", "Commits", "+/-"], lines) +
    `\n\n_${rows.length} files shown_`
  );
}
