import { queryActivity, type ActivityCategory } from "../cache/queries.js";
import { table, bar, truncate } from "../utils/formatting.js";

export const activityTool = {
  name: "git_activity",
  description:
    "Analyze recent commit activity by category (features, bug fixes, refactoring, etc.). Shows what kinds of changes the team is focused on.",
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

export async function handleActivity(args: {
  days?: number;
}, cwd: string): Promise<string> {
  const days = args.days ?? 90;
  const categories = await queryActivity(cwd, days);

  if (categories.length === 0) {
    return `No commits found in the last ${days} days.`;
  }

  const totalCommits = categories.reduce((s, c) => s + c.commits, 0);
  let output = `## Team Activity Analysis — Last ${days} days\n\n`;

  output += "### Category Breakdown\n\n";
  const barWidth = 30;
  const maxCommits = categories[0]?.commits ?? 1;

  for (const cat of categories) {
    const pct = Math.round((cat.commits / totalCommits) * 100);
    output += `| **${cat.label}** | ${bar(cat.commits, maxCommits, barWidth)} | ${cat.commits} commits (${pct}%) |\n`;
  }

  output += `\n_Total: ${totalCommits} commits across ${categories.length} categories_\n\n`;

  for (const cat of categories) {
    if (cat.commits === 0) continue;

    output += `### ${cat.label} (${cat.commits} commits, +${cat.insertions} -${cat.deletions})\n\n`;

    if (cat.topFiles.length > 0) {
      output += table(
        ["File", "Commits"],
        cat.topFiles.map((f) => [truncate(f.file, 60), String(f.commits)]),
      );
      output += "\n\n";
    }

    if (cat.recentCommits.length > 0) {
      output += "_Recent:_ ";
      output += cat.recentCommits
        .map((c) => `\`${c.hash.slice(0, 7)}\` ${truncate(c.message, 50)}`)
        .join(" · ");
      output += "\n\n";
    }

    output += "---\n\n";
  }

  return output;
}
