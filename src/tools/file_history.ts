import { queryFileHistory } from "../cache/queries.js";
import { table, truncate } from "../utils/formatting.js";

export const fileHistoryTool = {
  name: "git_file_history",
  description:
    "Show the commit timeline for a specific file. Use to trace how a file has evolved over time.",
  inputSchema: {
    type: "object" as const,
    properties: {
      file_path: {
        type: "string",
        description: "File path to trace history for",
      },
      days: {
        type: "number",
        description: "Number of days to look back (default: unlimited)",
      },
    },
    required: ["file_path"],
  },
};

export async function handleFileHistory(args: {
  file_path: string;
  days?: number;
}, cwd: string): Promise<string> {
  const rows = await queryFileHistory(cwd, args.file_path, args.days);

  if (rows.length === 0) {
    return `No commit history found for \`${args.file_path}\`${args.days ? ` in the last ${args.days} days` : ""}.`;
  }

  const lines = rows.map((r) => [
    r.hash.slice(0, 8),
    r.author,
    r.date.slice(0, 10),
    truncate(r.message, 60),
    `+${r.insertions} -${r.deletions}`,
  ]);

  const scope = args.days ? ` (last ${args.days} days)` : "";

  return (
    `## File History — \`${args.file_path}\`${scope}\n\n` +
    table(["Commit", "Author", "Date", "Message", "+/-"], lines) +
    `\n\n_${rows.length} commits shown_`
  );
}
