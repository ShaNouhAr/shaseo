#!/usr/bin/env node
// FORK(sync): keeps this fork current with its two upstreams.
//
//   paseo  https://github.com/getpaseo/paseo       stable release tags (vX.Y.Z), fetched into
//                                                  refs/upstream-tags/paseo/* (their tag names
//                                                  collide with Otto's own v0.9.x tags)
//   otto   https://github.com/Draek2077/otto-code  branch main
//
// Usage (from the repository root, on a clean `main`):
//   node fork/sync-upstream.mjs status            what is new upstream (exit 10 when an update exists)
//   node fork/sync-upstream.mjs paseo [--to vX.Y.Z]   merge the latest (or given) stable Paseo release
//   node fork/sync-upstream.mjs otto              merge new commits from Otto's main
//   node fork/sync-upstream.mjs continue          finish a merge after conflicts were resolved by hand
//   node fork/sync-upstream.mjs abort             drop an unfinished sync and return to main
// Options: --no-checks (skip install/typecheck/tests), --no-build (skip the Docker image),
//          --push (push main to origin when everything passed)
//
// Exit codes: 0 done / up to date, 2 conflicts left for a human or an agent (see
// fork/UPDATE-AGENT.md), 10 `status` found an update, 1 any other failure.
// Everything specific to the fork is described in fork/README.md.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATE_FILE = path.join(root, ".git", "fork-sync.json");
const PASEO_TAG_NS = "refs/upstream-tags/paseo";
const OTTO_REF = "refs/remotes/otto/main";

import { FROZEN_PATHS } from "./frozen-paths.mjs";

const args = process.argv.slice(2);
const command = args[0] ?? "status";
const flag = (name) => args.includes(name);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};

// The running Otto watches this repository (it is an Otto project) and its background
// `git status` briefly holds .git/index.lock: a git command that meets it is retried.
function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function gitSpawn(gitArgs, { allowFail = false } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const result = spawnSync("git", gitArgs, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 512 * 1024 * 1024,
    });
    const stderr = result.stderr ?? "";
    if (result.status !== 0 && stderr.includes("index.lock") && attempt < 60) {
      sleepMs(250);
      continue;
    }
    if (result.status !== 0 && !allowFail) {
      throw new Error(`git ${gitArgs.join(" ")} failed (exit ${result.status}):\n${stderr.trim()}`);
    }
    return result;
  }
}

function git(...gitArgs) {
  return gitSpawn(gitArgs).stdout.trim();
}

function gitOk(...gitArgs) {
  return gitSpawn(gitArgs, { allowFail: true }).status === 0;
}

// machinist has no swap and once went down from parallel typechecks: every check is bounded.
// tsgo is a Go program (GOMEMLIMIT/GOMAXPROCS), tsc/vitest/npm are Node (heap cap).
const BOUNDED_ENV = {
  GOMEMLIMIT: "2GiB",
  GOMAXPROCS: "2",
  NODE_OPTIONS: "--max-old-space-size=3072",
};

function run(cmd, cmdArgs, { allowFail = false, bounded = false } = {}) {
  console.log(`\n$ ${cmd} ${cmdArgs.join(" ")}`);
  const env = bounded ? { ...process.env, ...BOUNDED_ENV } : process.env;
  const result = spawnSync(cmd, cmdArgs, { cwd: root, stdio: "inherit", env });
  if (result.status !== 0 && !allowFail) {
    throw new Error(`${cmd} ${cmdArgs.join(" ")} failed (exit ${result.status})`);
  }
  return result.status === 0;
}

function log(message) {
  console.log(`[fork-sync] ${message}`);
}

function readJson(file) {
  return JSON.parse(readFileSync(path.join(root, file), "utf8"));
}

function writeJson(file, value) {
  writeFileSync(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`);
}

function parseStable(tag) {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  return match ? match.slice(1).map(Number) : null;
}

function compare(a, b) {
  for (let i = 0; i < 3; i += 1) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

function fetchUpstreams() {
  log("fetching paseo and otto...");
  // Keep Paseo tags out of refs/tags: Otto and Paseo both used v0.9.x for different commits.
  git(
    "fetch",
    "--quiet",
    "--no-tags",
    "paseo",
    "+refs/heads/main:refs/remotes/paseo/main",
    `+refs/tags/*:${PASEO_TAG_NS}/*`,
  );
  git("fetch", "--quiet", "--no-tags", "otto", "+refs/heads/main:refs/remotes/otto/main");
}

function latestPaseoTag() {
  const tags = git("for-each-ref", "--format=%(refname:strip=3)", PASEO_TAG_NS)
    .split("\n")
    .map((tag) => ({ tag, version: parseStable(tag) }))
    .filter((entry) => entry.version);
  tags.sort((a, b) => compare(a.version, b.version));
  return tags.at(-1)?.tag;
}

function currentBase() {
  return readJson("scripts/otto/paseo-base.json");
}

function ensureCleanMain() {
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== "main") throw new Error(`run this from main (current branch: ${branch})`);
  if (git("status", "--porcelain", "--untracked-files=no")) {
    throw new Error("working tree has uncommitted changes; commit or stash them first");
  }
  if (existsSync(STATE_FILE)) {
    throw new Error("a sync is already in progress: `continue` it or `abort` it");
  }
}

function unmergedPaths() {
  const out = git("diff", "--name-only", "--diff-filter=U");
  return out ? out.split("\n") : [];
}

// ---------------------------------------------------------------- automatic resolutions

function freezePaths() {
  const restored = [];
  for (const target of FROZEN_PATHS) {
    const inHead = gitOk("cat-file", "-e", `HEAD:${target}`);
    // Drop whatever the merge staged under this path, then restore main's exact version.
    gitSpawn(["rm", "-r", "-q", "--cached", "--ignore-unmatch", "--", target], { allowFail: true });
    rmSync(path.join(root, target), { recursive: true, force: true });
    if (inHead) {
      git("checkout", "HEAD", "--", target);
      restored.push(target);
    }
  }
  if (restored.length) git("add", "-A", "--", ...restored);
}

const HUNK =
  /^<<<<<<< [^\n]*\n([\s\S]*?)^\|\|\|\|\|\|\| [^\n]*\n([\s\S]*?)^=======\n([\s\S]*?)^>>>>>>> [^\n]*\n/gm;
const KV = /^(\s*)"([^"]+)":\s*(.*?),?\s*$/;

function parseKv(block) {
  const items = [];
  let indent;
  for (const line of block.split("\n")) {
    if (!line.trim()) continue;
    const match = KV.exec(line);
    if (!match || /[{[]$/.test(match[3])) return null;
    indent = match[1];
    items.push([match[2], match[3]]);
  }
  return { items, indent };
}

// Three-way merge of package.json hunks made of `"key": value` lines. Internal @getpaseo/*
// dependencies and the version itself follow the fork version.
function mergeJsonKvHunks(file, version) {
  const full = path.join(root, file);
  const text = readFileSync(full, "utf8");
  let left = 0;
  const merged = text.replace(HUNK, (whole, oursBlock, baseBlock, theirsBlock, offset) => {
    const ours = parseKv(oursBlock);
    const base = parseKv(baseBlock);
    const theirs = parseKv(theirsBlock);
    if (!ours || !base || !theirs) {
      left += 1;
      return whole;
    }
    const o = new Map(ours.items);
    const b = new Map(base.items);
    const t = new Map(theirs.items);
    const keys = [...new Set([...ours.items, ...theirs.items].map(([key]) => key))];
    const result = [];
    for (const key of keys) {
      let value;
      if (o.has(key) && t.has(key)) {
        value =
          o.get(key) === b.get(key)
            ? t.get(key)
            : t.get(key) === b.get(key)
              ? o.get(key)
              : t.get(key);
      } else if (o.has(key)) {
        value = b.has(key) && b.get(key) === o.get(key) ? undefined : o.get(key);
      } else {
        value = b.has(key) && b.get(key) === t.get(key) ? undefined : t.get(key);
      }
      if (value === undefined) continue;
      if (key === "version") value = JSON.stringify(version);
      if (key.startsWith("@getpaseo/") && /^"[\^~]?\d+\.\d+\.\d+[^"]*"$/.test(value)) {
        value = `"${(o.get(key) ?? value).startsWith('"^') ? "^" : ""}${version}"`;
      }
      result.push([key, value]);
    }
    const indent = ours.indent ?? theirs.indent ?? base.indent ?? "    ";
    const after = text.slice(offset + whole.length).trimStart()[0];
    return result
      .map(([key, value], index) => {
        const last = index === result.length - 1 && (after === "}" || after === "]");
        return `${indent}"${key}": ${value}${last ? "" : ","}\n`;
      })
      .join("");
  });
  if (merged !== text) writeFileSync(full, merged);
  if (left === 0) {
    JSON.parse(merged); // still valid JSON, or throw before staging
    git("add", "--", file);
  }
  return left;
}

function autoResolve(version) {
  freezePaths();
  const unmerged = unmergedPaths();
  if (unmerged.includes("package-lock.json")) {
    // Regenerated from the merged package.json files during finalize.
    git("checkout", "--theirs", "--", "package-lock.json");
    git("add", "--", "package-lock.json");
  }
  for (const file of unmergedPaths().filter((f) => f.endsWith("package.json"))) {
    if (!existsSync(path.join(root, file))) continue;
    const left = mergeJsonKvHunks(file, version);
    if (left) log(`${file}: ${left} hunk(s) need a human/agent decision`);
  }
}

// ---------------------------------------------------------------- steps

function startMerge(state) {
  log(`branch ${state.branch} from main, merging ${state.ref}`);
  git("checkout", "-q", "-b", state.branch, "main");
  writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
  // A merge with conflicts exits non-zero too; gitSpawn only retries when the index was locked.
  const merge = gitSpawn(
    [
      "-c",
      "merge.conflictStyle=zdiff3",
      "-c",
      "merge.renameLimit=20000",
      "merge",
      "--no-ff",
      "--no-commit",
      state.ref,
    ],
    { allowFail: true },
  );
  if (merge.status !== 0 && !gitOk("rev-parse", "-q", "--verify", "MERGE_HEAD")) {
    throw new Error(`git merge failed:\n${merge.stdout}\n${merge.stderr}`);
  }
  autoResolve(state.version);
  const left = unmergedPaths();
  if (left.length) {
    log(`${left.length} file(s) still in conflict:`);
    for (const file of left) console.log(`  ${file}`);
    log(
      "Resolve them (rules: fork/UPDATE-AGENT.md), stage them, then run: node fork/sync-upstream.mjs continue",
    );
    process.exit(2);
  }
  finalize(state);
}

function stagedFilesWithMarkers() {
  const files = git("diff", "--cached", "--name-only", "--diff-filter=AM")
    .split("\n")
    .filter(Boolean)
    .filter((file) => existsSync(path.join(root, file)));
  return files.filter((file) => {
    const text = readFileSync(path.join(root, file), "utf8");
    return /^(<<<<<<<|>>>>>>>) /m.test(text) || /^\|\|\|\|\|\|\| /m.test(text);
  });
}

function recordPaseoBase(state) {
  const rootPkg = readJson("package.json");
  rootPkg.version = state.version;
  writeJson("package.json", rootPkg);
  run("node", ["scripts/sync-workspace-versions.mjs"]);
  writeJson("scripts/otto/paseo-base.json", { version: state.version, sha: state.sha });
  const identity = "packages/protocol/src/otto/identity.ts";
  const source = readFileSync(path.join(root, identity), "utf8");
  const next = source.replace(
    /OTTO_PASEO_BASE_VERSION = "[^"]+"/,
    `OTTO_PASEO_BASE_VERSION = "${state.version}"`,
  );
  if (next === source && !source.includes(`OTTO_PASEO_BASE_VERSION = "${state.version}"`)) {
    throw new Error(`could not update OTTO_PASEO_BASE_VERSION in ${identity}`);
  }
  writeFileSync(path.join(root, identity), next);
}

// The checks run in their own container, never in the Otto container that hosts this repository
// (8 GB for the daemon, its agents and whatever they run): an `npm ci` there once hit that limit
// and its OOM killer could have picked the daemon. The repository is bind-mounted at the same path.
const CHECK_IMAGE = "shaseo-checks:node24";
const CHECK_MEMORY = process.env.SHASEO_CHECK_MEMORY ?? "5g";
const CHECK_DOCKERFILE = `FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates python3 make g++ \\
 && rm -rf /var/lib/apt/lists/*
`;

function ensureCheckImage() {
  if (spawnSync("docker", ["image", "inspect", CHECK_IMAGE], { stdio: "ignore" }).status === 0)
    return;
  log(`building ${CHECK_IMAGE}`);
  const result = spawnSync("docker", ["build", "-q", "-t", CHECK_IMAGE, "-"], {
    input: CHECK_DOCKERFILE,
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (result.status !== 0) throw new Error(`could not build ${CHECK_IMAGE}`);
}

function runBoxed(cmd, cmdArgs) {
  if (!root.startsWith("/opt/stacks/")) {
    // Outside machinist's shared /opt/stacks the host path differs: run here, still bounded.
    run(cmd, cmdArgs, { bounded: true });
    return;
  }
  const cache = "/opt/stacks/.shaseo-build/npm-cache";
  const env = {
    ...BOUNDED_ENV,
    ONNXRUNTIME_NODE_INSTALL: "skip",
    ELECTRON_SKIP_BINARY_DOWNLOAD: "1",
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1",
    PUPPETEER_SKIP_DOWNLOAD: "1",
    npm_config_cache: "/npm-cache",
  };
  run("docker", [
    "run",
    "--rm",
    "--init",
    `--memory=${CHECK_MEMORY}`,
    `--memory-swap=${CHECK_MEMORY}`,
    "--cpus=3",
    "-v",
    `${root}:${root}`,
    "-v",
    `${cache}:/npm-cache`,
    "-w",
    root,
    ...Object.entries(env).flatMap(([key, value]) => ["-e", `${key}=${value}`]),
    CHECK_IMAGE,
    cmd,
    ...cmdArgs,
  ]);
}

function checks() {
  ensureCheckImage();
  runBoxed("npm", ["ci", "--no-audit", "--no-fund"]);
  run("npm", ["run", "otto:seams:check"]);
  run("node", ["fork/seams.mjs", "--check"]);
  runBoxed("npm", ["run", "build:server-deps"]);
  // typecheck:server, one workspace at a time; the CLI reads the server's emitted declarations,
  // so the server is compiled (tsc, declarations only) before the CLI is checked.
  for (const workspace of ["relay", "protocol", "client", "builtin-plugins", "server"]) {
    runBoxed("npm", ["run", "typecheck", `--workspace=@getpaseo/${workspace}`]);
  }
  runBoxed("npx", [
    "tsc",
    "-p",
    "packages/server/tsconfig.server.json",
    "--incremental",
    "false",
    "--emitDeclarationOnly",
  ]);
  runBoxed("npm", ["run", "typecheck", "--workspace=@getpaseo/cli"]);
  runBoxed("npm", ["run", "build", "--workspace=@getpaseo/expo-two-way-audio"]);
  runBoxed("npm", ["run", "typecheck", "--workspace=@getpaseo/app"]);
  runBoxed("npm", ["run", "typecheck", "--workspace=@getpaseo/desktop"]);
  runBoxed("npm", ["run", "test", "--workspace=@getpaseo/builtin-plugins", "--", "--maxWorkers=2"]);
}

function finalize(state) {
  const unmerged = unmergedPaths();
  if (unmerged.length) {
    throw new Error(`still unmerged:\n  ${unmerged.join("\n  ")}`);
  }
  const marked = stagedFilesWithMarkers();
  if (marked.length) throw new Error(`conflict markers left in:\n  ${marked.join("\n  ")}`);

  if (state.kind === "paseo") recordPaseoBase(state);
  log("refreshing package-lock.json");
  run("npm", ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"]);
  git("add", "-A");

  if (!flag("--no-checks")) checks();
  // Checks must not rewrite tracked files; anything they did change is shown, not committed.
  const drift = git("status", "--porcelain", "--untracked-files=no")
    .split("\n")
    .filter((line) => line && line[1] !== " ");
  if (drift.length) throw new Error(`checks modified tracked files:\n  ${drift.join("\n  ")}`);

  const message =
    state.kind === "paseo"
      ? `Merge Paseo ${state.tag} into the fork`
      : `Merge Otto upstream main (${state.sha.slice(0, 9)}) into the fork`;
  git("commit", "-q", "--no-verify", "-m", message);
  git("checkout", "-q", "main");
  git("merge", "-q", "--ff-only", state.branch);
  git("branch", "-q", "-d", state.branch);
  rmSync(STATE_FILE, { force: true });
  log(`main is now ${git("rev-parse", "--short", "HEAD")}: ${message}`);

  if (!flag("--no-build")) run("bash", ["fork/build-image.sh"]);
  if (flag("--push") && gitOk("remote", "get-url", "origin")) {
    run("git", ["push", "origin", "main"]);
  }
}

// ---------------------------------------------------------------- commands

function status() {
  fetchUpstreams();
  const base = currentBase();
  const latest = latestPaseoTag();
  const ottoNew = gitOk("rev-parse", "-q", "--verify", OTTO_REF)
    ? Number(git("rev-list", "--count", `main..${OTTO_REF}`))
    : 0;
  console.log(`Paseo base of the fork : v${base.version} (${base.sha.slice(0, 9)})`);
  console.log(`Latest stable Paseo    : ${latest ?? "?"}`);
  console.log(`New Otto commits       : ${ottoNew}`);
  const paseoBehind = latest && compare(parseStable(latest), parseStable(`v${base.version}`)) > 0;
  if (existsSync(STATE_FILE))
    console.log(`Sync in progress       : ${readFileSync(STATE_FILE, "utf8")}`);
  process.exit(paseoBehind || ottoNew > 0 ? 10 : 0);
}

function syncPaseo() {
  ensureCleanMain();
  fetchUpstreams();
  const tag = option("--to") ?? latestPaseoTag();
  if (!tag || !parseStable(tag)) throw new Error(`no stable Paseo tag found (${tag})`);
  const base = currentBase();
  if (compare(parseStable(tag), parseStable(`v${base.version}`)) <= 0) {
    log(`already on Paseo v${base.version}; nothing to do`);
    return;
  }
  const ref = `${PASEO_TAG_NS}/${tag}`;
  const sha = git("rev-parse", `${ref}^{commit}`);
  startMerge({ kind: "paseo", tag, ref, sha, version: tag.slice(1), branch: `sync/paseo-${tag}` });
}

function syncOtto() {
  ensureCleanMain();
  fetchUpstreams();
  const count = Number(git("rev-list", "--count", `main..${OTTO_REF}`));
  if (!count) {
    log("Otto upstream has nothing new");
    return;
  }
  const sha = git("rev-parse", OTTO_REF);
  const version = readJson("package.json").version;
  startMerge({ kind: "otto", ref: OTTO_REF, sha, version, branch: `sync/otto-${sha.slice(0, 9)}` });
}

function continueSync() {
  if (!existsSync(STATE_FILE)) throw new Error("no sync in progress");
  finalize(JSON.parse(readFileSync(STATE_FILE, "utf8")));
}

function abortSync() {
  const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : null;
  if (gitOk("rev-parse", "-q", "--verify", "MERGE_HEAD")) git("merge", "--abort");
  git("checkout", "-q", "main");
  if (state && gitOk("rev-parse", "-q", "--verify", `refs/heads/${state.branch}`)) {
    git("branch", "-q", "-D", state.branch);
  }
  rmSync(STATE_FILE, { force: true });
  log("sync aborted, back on main");
}

try {
  if (command === "status") status();
  else if (command === "paseo") syncPaseo();
  else if (command === "otto") syncOtto();
  else if (command === "continue") continueSync();
  else if (command === "abort") abortSync();
  else {
    console.error(`unknown command ${command}; see the header of fork/sync-upstream.mjs`);
    process.exit(1);
  }
} catch (error) {
  console.error(`[fork-sync] ERROR: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
