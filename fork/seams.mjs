#!/usr/bin/env node
// FORK(seams): lists the fork's own patch set, i.e. every `FORK(<seam>)` marker, grouped by
// seam. With --check, fails when a seam used in the code is not documented in fork/README.md.
//
// Usage: node fork/seams.mjs [--check] [--verbose]

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = process.argv.includes("--check");
const VERBOSE = process.argv.includes("--verbose");
const MARKER = /FORK\(([a-z0-9-]+)\)/g;

const files = execFileSync("git", ["grep", "-l", "-I", "-E", "FORK\\([a-z0-9-]+\\)", "--", "."], {
  cwd: root,
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);

const bySeam = new Map();
for (const file of files) {
  const text = readFileSync(path.join(root, file), "utf8");
  for (const match of text.matchAll(MARKER)) {
    const seam = match[1];
    if (!bySeam.has(seam)) bySeam.set(seam, new Set());
    bySeam.get(seam).add(file);
  }
}

const readme = readFileSync(path.join(root, "fork/README.md"), "utf8");
const undocumented = [...bySeam.keys()].filter((seam) => !readme.includes(`FORK(${seam})`));

console.log(`Fork seams: ${bySeam.size}, files carrying a FORK marker: ${files.length}`);
for (const [seam, seamFiles] of [...bySeam].sort((a, b) => b[1].size - a[1].size)) {
  console.log(`  ${seam.padEnd(22)} ${seamFiles.size} file(s)`);
  if (VERBOSE) for (const file of [...seamFiles].sort()) console.log(`      ${file}`);
}

if (undocumented.length) {
  console.error(`\nSeams missing from fork/README.md: ${undocumented.join(", ")}`);
  if (CHECK) process.exit(1);
}
