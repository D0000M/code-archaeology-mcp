#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { getRepoRoot } from "./git/executor.js";
import { closeDb } from "./cache/db.js";

import { churnTool, handleChurn } from "./tools/churn.js";
import { couplingsTool, handleCouplings } from "./tools/couplings.js";
import { fileHistoryTool, handleFileHistory } from "./tools/file_history.js";
import { contributorsTool, handleContributors } from "./tools/contributors.js";
import { commitsTool, handleCommits } from "./tools/commits.js";
import { impactTool, handleImpact } from "./tools/impact.js";
import { summaryTool, handleSummary } from "./tools/summary.js";
import { activityTool, handleActivity } from "./tools/activity.js";

const tools = [
  churnTool,
  couplingsTool,
  fileHistoryTool,
  contributorsTool,
  commitsTool,
  impactTool,
  summaryTool,
  activityTool,
] as const;

const server = new Server(
  {
    name: "code-archaeology-mcp",
    version: "0.1.0",
  },
  {
    capabilities: {
      tools: {},
    },
  },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: tools.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
  })),
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  let cwd: string;
  try {
    cwd = getRepoRoot(process.cwd());
  } catch {
    return {
      content: [
        {
          type: "text",
          text: "Error: not inside a git repository. Run this tool from within a git repo.",
        },
      ],
      isError: true,
    };
  }

  try {
    let result: string;
    const a = (args ?? {}) as Record<string, unknown>;

    switch (name) {
      case "git_churn":
        result = await handleChurn(a as Parameters<typeof handleChurn>[0], cwd);
        break;
      case "git_couplings":
        result = await handleCouplings(a as Parameters<typeof handleCouplings>[0], cwd);
        break;
      case "git_file_history":
        result = await handleFileHistory(a as Parameters<typeof handleFileHistory>[0], cwd);
        break;
      case "git_contributors":
        result = await handleContributors(a as Parameters<typeof handleContributors>[0], cwd);
        break;
      case "git_commits":
        result = await handleCommits(a as Parameters<typeof handleCommits>[0], cwd);
        break;
      case "git_impact":
        result = await handleImpact(a as Parameters<typeof handleImpact>[0], cwd);
        break;
      case "git_summary":
        result = await handleSummary(a as Parameters<typeof handleSummary>[0], cwd);
        break;
      case "git_activity":
        result = await handleActivity(a as Parameters<typeof handleActivity>[0], cwd);
        break;
      default:
        return {
          content: [{ type: "text", text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }

    return { content: [{ type: "text", text: result }] };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      content: [{ type: "text", text: `Error: ${msg}` }],
      isError: true,
    };
  }
});

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});

process.on("SIGINT", () => {
  closeDb();
  process.exit(0);
});

process.on("SIGTERM", () => {
  closeDb();
  process.exit(0);
});
