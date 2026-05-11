import { querySummary } from "../cache/queries.js";
import { table, truncate } from "../utils/formatting.js";

export const summaryTool = {
  name: "git_summary",
  description:
    "Show a high-level overview of repository activity: total commits, active contributors, top files, busiest day.",
  inputSchema: {
    type: "object" as const,
    properties: {
      days: {
        type: "number",
        description: "Number of days to look back (default: 90)",
        default: 90,
      },
    },
  },
};

export async function handleSummary(args: {
  days?: number;
}, cwd: string): Promise<string> {
  const days = args.days ?? 90;
  const summary = await querySummary(cwd, days);

  let output = `## Repository Summary — Last ${days} days\n\n`;

  output += `| Metric | Value |\n| --- | --- |\n`;
  output += `| Total Commits | ${summary.totalCommits} |\n`;
  output += `| Active Contributors | ${summary.activeContributors} |\n`;
  output += `| Files Touched | ${summary.totalFiles} |\n`;
  output += `| Busiest Day | ${summary.busiestDay} |\n`;

  if (summary.topFiles.length > 0) {
    output += `\n### Most Changed Files\n\n`;
    const lines = summary.topFiles.map((f) => [
      truncate(f.file, 60),
      String(f.commits),
    ]);
    output += table(["File", "Commits"], lines);
  }

  return output;
}
