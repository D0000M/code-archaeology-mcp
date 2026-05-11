import { queryContributors } from "../cache/queries.js";
import { table, bar } from "../utils/formatting.js";

export const contributorsTool = {
  name: "git_contributors",
  description:
    "Show contributor rankings (by commits, insertions, deletions). Use to find who has the most knowledge about a module.",
  inputSchema: {
    type: "object" as const,
    properties: {
      path: {
        type: "string",
        description: "Filter to contributors of files under this directory (optional)",
      },
      days: {
        type: "number",
        description: "Number of days to look back (default: 90)",
        default: 90,
      },
      top: {
        type: "number",
        description: "Number of top contributors to show (default: 10)",
        default: 10,
      },
    },
  },
};

export async function handleContributors(args: {
  path?: string;
  days?: number;
  top?: number;
}, cwd: string): Promise<string> {
  const days = args.days ?? 90;
  const topN = args.top ?? 10;
  const rows = await queryContributors(cwd, days, topN, args.path);

  if (rows.length === 0) {
    return `No contributors found in the last ${days} days${args.path ? ` under \`${args.path}\`` : ""}.`;
  }

  const maxCommits = rows[0]?.commits ?? 1;
  const scope = args.path ? ` under \`${args.path}\`` : "";

  const lines = rows.map((r) => [
    r.author,
    String(r.commits),
    bar(r.commits, maxCommits),
    `+${r.insertions} -${r.deletions}`,
  ]);

  return (
    `## Contributors — Last ${days} days${scope}\n\n` +
    table(["Author", "Commits", "Activity", "+/-"], lines) +
    `\n\n_${rows.length} contributors shown_`
  );
}
