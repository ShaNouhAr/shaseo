import { join, resolve } from "node:path";
import { lstatSync, readFileSync, statSync } from "node:fs";
import { z } from "zod";
import { SHASEO_WORKTREE_METADATA_DIRECTORY } from "@getpaseo/protocol/shaseo/identity";
import { writePrivateFileAtomicSync } from "../../private-files.js";

// Keep version 0.9's branch-keyed record: a plain checkout shares its gitdir across branches.
const Document = z
  .object({
    version: z.literal(1),
    byBranch: z.record(
      z.string(),
      z.object({ ref: z.string().min(1), source: z.enum(["user", "inferred"]) }).passthrough(),
    ),
  })
  .passthrough();
// Paseo 0.18 resolves the worktree metadata path asynchronously; this store stays synchronous,
// so it reads the Git directory itself (a directory, or a linked worktree's "gitdir:" file).
function gitDir(root: string): string {
  const dotGit = join(root, ".git");
  try {
    if (statSync(dotGit).isDirectory()) return dotGit;
    const match = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, "utf8"));
    if (match) return resolve(root, match[1]!.trim());
  } catch {
    // Not a Git checkout: fall back to the conventional location.
  }
  return dotGit;
}
function file(root: string) {
  return join(gitDir(root), SHASEO_WORKTREE_METADATA_DIRECTORY, "diff-base.json");
}
function read(root: string) {
  const target = file(root);
  try {
    const info = lstatSync(target);
    if (!info.isFile() || info.isSymbolicLink() || info.size > 1024 * 1024)
      throw new Error("The saved comparison branches could not be read.");
    return Document.parse(JSON.parse(readFileSync(target, "utf8")));
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return { version: 1 as const, byBranch: {} };
    throw error;
  }
}
export function readComparisonBase(root: string, branch: string | null): string | null {
  if (!branch) return null;
  return read(root).byBranch[branch]?.ref ?? null;
}
export function writeComparisonBase(root: string, branch: string, ref: string) {
  const current = read(root);
  writePrivateFileAtomicSync(
    file(root),
    JSON.stringify(
      {
        ...current,
        byBranch: {
          ...current.byBranch,
          [branch]: { ...current.byBranch[branch], ref, source: "user" },
        },
      },
      null,
      2,
    ) + "\n",
  );
}
