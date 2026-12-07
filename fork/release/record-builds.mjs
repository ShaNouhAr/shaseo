#!/usr/bin/env node
// FORK(app-updates): records in fork/release/builds.json which commit each platform's published
// build comes from. Apps read it from main (raw.githubusercontent.com) and offer the update when it
// is newer than their own build. Run it after uploading the builds to the release, then commit and
// push builds.json.
//
// Usage: node fork/release/record-builds.mjs <commit> <platform>...
//        platforms: android windows linux macos ios web
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const file = path.join(root, "fork/release/builds.json");
const platforms = ["android", "windows", "linux", "macos", "ios", "web"];
const [commitArg, ...targets] = process.argv.slice(2);
if (!commitArg || !targets.length || targets.some((target) => !platforms.includes(target))) {
  console.error(`usage: record-builds.mjs <commit> <${platforms.join("|")}>...`);
  process.exit(1);
}

const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
const commit = git("rev-parse", "--short=9", `${commitArg}^{commit}`);
const committedAt = git("show", "-s", "--format=%cI", commit);
const version = JSON.parse(
  readFileSync(path.join(root, "packages/desktop/package.json"), "utf8"),
).version;
const download = `https://github.com/ShaNouhAr/shaseo/releases/download/v${version}`;
const urls = {
  android: `${download}/Shaseo-${version}-arm64-v8a.apk`,
  windows: `${download}/Shaseo-Setup-${version}-x64.exe`,
  // AppImage, deb and rpm: the release page lets the user pick.
  linux: "https://github.com/ShaNouhAr/shaseo/releases/latest",
  macos: "https://github.com/ShaNouhAr/shaseo/releases/latest",
  ios: "https://github.com/ShaNouhAr/shaseo/releases/latest",
};

const manifest = JSON.parse(readFileSync(file, "utf8"));
for (const target of targets)
  manifest.builds[target] = { commit, committedAt, ...(urls[target] ? { url: urls[target] } : {}) };
writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`recorded ${commit} (${committedAt}) for ${targets.join(", ")}`);
