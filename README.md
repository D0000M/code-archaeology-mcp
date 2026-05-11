# code-archaeology-mcp

MCP server for git repository archaeology — analyze commit history, discover co-change patterns, categorize team activity, and trace file evolution.

> An [MCP](https://modelcontextprotocol.io) tool for [OpenCode](https://opencode.ai) and other MCP-compatible AI coding agents.

## Tools

| Tool | Description |
|------|-------------|
| `git_summary` | High-level repo overview: commits, contributors, busiest day |
| `git_activity` | Analyze recent work by category (features, fixes, refactors, etc.) using conventional commit classification |
| `git_churn` | Files ranked by commit frequency — find the most unstable modules |
| `git_couplings` | Files that are frequently committed together — discover implicit dependencies |
| `git_file_history` | Commit timeline for a specific file — trace its evolution |
| `git_contributors` | Who contributed the most to a file/directory — find domain experts |
| `git_impact` | Files ranked by total lines changed — where the heaviest edits happen |
| `git_commits` | Search commits by path, author, date range, or message pattern |

## Quick Start

### 1. Install & Build

```bash
cd code-archaeology-mcp
npm install
npm run build
```

### 2. Register in OpenCode

Add to `~/.config/opencode/opencode.json` (global) or `<project>/opencode.json`:

```json
{
  "mcp": {
    "code-archaeology": {
      "type": "local",
      "command": ["node", "/absolute/path/to/code-archaeology-mcp/dist/index.js"]
    }
  }
}
```

### 3. Use

Restart opencode, then prompt:

```
use git_activity for the last 30 days
use git_churn on the src/ directory
use git_couplings to find files coupled with src/auth.ts
use git_file_history for src/index.ts
use git_contributors under src/backend/
use git_impact for heaviest changed files
use git_commits searching for fix commits by author zhang
use git_summary for the last 90 days
```

## How It Works

```
┌──────────────┐     stdio      ┌─────────────────────┐
│  OpenCode    │ ◄────────────► │ code-archaeology-mcp │
│  (or other   │   JSON-RPC     │                     │
│   MCP client) │                │  ┌───────────────┐  │
└──────────────┘                │  │  SQLite cache  │  │
                                 │  │  (.git/...db)  │  │
                                 │  └───────┬───────┘  │
                                 │          │           │
                                 │  ┌───────▼───────┐  │
                                 │  │  git log      │  │
                                 │  │  (child proc) │  │
                                 │  └───────────────┘  │
                                 └─────────────────────┘
```

- **Cache**: First run imports `git log --all --numstat` into SQLite (`.git/code-archaeology-cache.db`). Subsequent calls do incremental updates. Cache auto-invalidates after 10 minutes.
- **Performance**: Small repos (<1000 commits) are instant. Large repos may take 10–30 seconds for the initial import, then sub-second for all subsequent queries.

## Configuration

### Cache location

The SQLite database is stored at `<repo>/.git/code-archaeology-cache.db`. Add to `.gitignore` if you prefer not to share it:

```gitignore
.git/code-archaeology-cache.db
```

### Tool permissions (optional)

Restrict which tools the LLM can use:

```json
{
  "tools": {
    "code-archaeology_git_*": false,
    "code-archaeology_git_summary": true,
    "code-archaeology_git_activity": true
  }
}
```

## Project Structure

```
src/
├── index.ts              # MCP server entry point
├── git/
│   ├── executor.ts       # Git command wrapper
│   └── parser.ts         # git log --numstat parser
├── cache/
│   ├── db.ts             # SQLite (sql.js) connection & schema
│   └── queries.ts        # All query functions
├── tools/
│   ├── activity.ts       # git_activity
│   ├── churn.ts          # git_churn
│   ├── commits.ts        # git_commits
│   ├── contributors.ts   # git_contributors
│   ├── couplings.ts      # git_couplings
│   ├── file_history.ts   # git_file_history
│   ├── impact.ts         # git_impact
│   └── summary.ts        # git_summary
└── utils/
    ├── formatting.ts     # Markdown table/bar formatters
    └── time.ts           # Date utilities
```

## License

MIT
