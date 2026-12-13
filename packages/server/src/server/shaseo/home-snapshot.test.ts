import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadPersistedConfig } from "../persisted-config.js";
import { SHASEO_HOME_SNAPSHOT_DIRNAME, ensureShaseoHomeSnapshot } from "./home-snapshot.js";

const roots: string[] = [];

function tempRoot(): string {
  const root = mkdtempSync(path.join(tmpdir(), "shaseo-home-snapshot-"));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const shaseo09Projects = [
  { projectId: "p1", kanban: { adapter: "github", boardId: "7" }, knowledgeLocation: "repo" },
];

describe("Shaseo 0.9 home snapshot", () => {
  it("copies Paseo-owned stores unchanged before the first load", () => {
    const home = tempRoot();
    writeFileSync(path.join(home, "config.json"), '{ "version": 1 }\n');
    mkdirSync(path.join(home, "projects"));
    writeFileSync(path.join(home, "projects", "projects.json"), JSON.stringify(shaseo09Projects));

    loadPersistedConfig(home);

    const backup = path.join(home, SHASEO_HOME_SNAPSHOT_DIRNAME, "projects", "projects.json");
    expect(JSON.parse(readFileSync(backup, "utf8"))).toEqual(shaseo09Projects);
  });

  it("takes the snapshot once", () => {
    const home = tempRoot();
    writeFileSync(path.join(home, "config.json"), '{ "version": 1 }\n');
    ensureShaseoHomeSnapshot(home);
    writeFileSync(path.join(home, "config.json"), '{ "version": 1, "later": true }\n');
    ensureShaseoHomeSnapshot(home);

    const backup = path.join(home, SHASEO_HOME_SNAPSHOT_DIRNAME, "config.json");
    expect(readFileSync(backup, "utf8")).toBe('{ "version": 1 }\n');
  });

  it("takes no snapshot of a new home", () => {
    const home = path.join(tempRoot(), "new-home");
    loadPersistedConfig(home);
    ensureShaseoHomeSnapshot(home);
    expect(existsSync(path.join(home, SHASEO_HOME_SNAPSHOT_DIRNAME))).toBe(false);
  });
});
