import { queryCommits } from "../cache/queries.js";
import { table, truncate } from "../utils/formatting.js";

export const commitsTool = {
  name: "git_commits",
  description:
    "Search commits by file path, author, date range, or message pattern.",
  inputSchema: {
    type: "object" as const,
    properties: {
      path: {
        type: "string",
        description: "Filter commits touching files under this path",
      },
      author: {
        type: "string",
        description: "Filter by author name (partial match)",
      },
      days: {
        type: "number",
        description: "Number of days to look back",
      },
      message: {
        type: "string",
        description: "Filter by commit message (partial match)",
      },
      max: {
        type: "number",
        description: "Maximum commits to return (default: 30)",
        default: 30,
      },
    },
  },
};

export async function handleCommits(args: {
  path?: string;
  author?: string;
  days?: number;
  message?: string;
  max?: number;
}, cwd: string): Promise<string> {
  const rows = await queryCommits(cwd, {
    filePath: args.path,
    author: args.author,
    days: args.days,
    messagePattern: args.message,
    max: args.max ?? 30,
  });

  if (rows.length === 0) {
    const filters: string[] = [];
    if (args.path) filters.push(`path=\`${args.path}\``);
    if (args.author) filters.push(`author=\`${args.author}\``);
    if (args.days) filters.push(`last ${args.days} days`);
    if (args.message) filters.push(`message contains \`${args.message}\``);
    return `No commits found matching: ${filters.join(", ")}.`;
  }

  const lines = rows.map((r) => [
    r.hash.slice(0, 8),
    r.date.slice(0, 10),
    r.author,
    truncate(r.message, 72),
  ]);

  return (
    `## Commits\n\n` +
    table(["Hash", "Date", "Author", "Message"], lines) +
    `\n\n_${rows.length} commits shown_`
  );
}
