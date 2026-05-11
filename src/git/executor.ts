import { execFileSync } from "node:child_process";

export function git(args: string[], cwd: string): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf-8",
    maxBuffer: 100 * 1024 * 1024,
  }).trimEnd();
}

export function getRepoRoot(cwd: string): string {
  return git(["rev-parse", "--show-toplevel"], cwd);
}

export function getCurrentHead(cwd: string): string {
  return git(["rev-parse", "HEAD"], cwd);
}
