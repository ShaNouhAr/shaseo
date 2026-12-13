import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import type { Logger } from "pino";
// SHASEO(schedules): internal extended records never change the legacy wire target union.
import { ShaseoStoredSchedule as StoredScheduleSchema } from "@getpaseo/plugin/shaseo/schedules";
import type {
  ScheduleTarget,
  StoredSchedule,
  ScheduleMutation,
} from "../shaseo/schedules/types.js";
import { assertScheduleMutation } from "../shaseo/schedules/legacy.js";
// SHASEO(store-continuity): preserve dormant schedule fields and skip unsupported saved targets.
import {
  parseShaseoStoredSchedule,
  writeShaseoStoredSchedule,
} from "../shaseo/schedule-continuity.js";
import { isPathInsideRoot } from "../../utils/path.js";

const SCHEDULE_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export class InvalidScheduleIdError extends Error {
  constructor(id: string) {
    super(`Invalid schedule id: ${JSON.stringify(id)}`);
    this.name = "InvalidScheduleIdError";
  }
}

export function isValidScheduleId(id: string): boolean {
  return typeof id === "string" && SCHEDULE_ID_PATTERN.test(id);
}

function generateScheduleId(): string {
  return randomBytes(4).toString("hex");
}

type ScheduleUpdater = (schedule: StoredSchedule) => StoredSchedule | Promise<StoredSchedule>;

interface ScheduleNameTargetUpsert {
  create: () => Omit<StoredSchedule, "id"> | Promise<Omit<StoredSchedule, "id">>;
  update: ScheduleUpdater;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(source)
        .sort()
        .map((key) => [key, canonicalize(source[key])]),
    );
  }
  return value;
}

function normalizeScheduleName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Schedule name is required");
  }
  return trimmed;
}

function normalizeOptionalScheduleName(name: string | null): string | null {
  if (name === null) {
    return null;
  }
  const trimmed = name.trim();
  return trimmed ? trimmed : null;
}

function targetIdentity(target: ScheduleTarget): unknown {
  if (target.type === "agent") {
    return {
      type: target.type,
      agentId: target.agentId,
    };
  }

  // SHASEO(schedules): keep each explicit non-agent target's complete identity.
  if (target.type !== "new-agent") return target;

  // Archive on finish decides what happens after a run, not what runs, so a
  // repeated create that only changes it refreshes the existing schedule.
  const { archiveOnFinish: _archiveOnFinish, ...config } = target.config;
  return {
    type: target.type,
    config,
  };
}

export function nameTargetIdentityKey(name: string, target: ScheduleTarget): string {
  // SHASEO(schedules): share Paseo's existing upsert identity with the project registry.
  return JSON.stringify(
    canonicalize({
      name: normalizeScheduleName(name),
      target: targetIdentity(target),
    }),
  );
}

function isSameTarget(left: ScheduleTarget, right: ScheduleTarget): boolean {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

function matchesNameAndTarget(
  schedule: StoredSchedule,
  name: string,
  target: ScheduleTarget,
): boolean {
  const scheduleName = normalizeOptionalScheduleName(schedule.name);
  return (
    schedule.status !== "completed" &&
    scheduleName !== null &&
    scheduleName === normalizeScheduleName(name) &&
    nameTargetIdentityKey(scheduleName, schedule.target) === nameTargetIdentityKey(name, target)
  );
}

function parseStoredSchedule(
  content: string,
): { success: true; data: StoredSchedule } | { success: false; error: unknown } {
  let json: unknown;
  try {
    json = JSON.parse(content);
    const data = parseShaseoStoredSchedule(json);
    if (!isValidScheduleId(data.id)) {
      return { success: false, error: new InvalidScheduleIdError(data.id) };
    }
    return { success: true, data };
  } catch (error) {
    return { success: false, error };
  }
}

async function readScheduleFile(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export class ScheduleStore {
  private readonly resolvedDir: string;
  private readonly scheduleMutations = new Map<string, Promise<unknown>>();
  private readonly identityMutations = new Map<string, Promise<unknown>>();
  private reportedInvalidFiles = new Set<string>();

  constructor(
    private readonly dir: string,
    private readonly logger: Logger,
    private readonly onChange?: (schedule: StoredSchedule, change: "write" | "delete") => void,
  ) {
    this.resolvedDir = resolve(dir);
  }

  private filePath(id: string): string {
    if (!isValidScheduleId(id)) {
      throw new InvalidScheduleIdError(id);
    }
    const resolvedPath = resolve(this.resolvedDir, `${id}.json`);
    if (
      !isPathInsideRoot(this.resolvedDir, resolvedPath) ||
      dirname(resolvedPath) !== this.resolvedDir ||
      basename(resolvedPath) !== `${id}.json`
    ) {
      throw new InvalidScheduleIdError(id);
    }
    return resolvedPath;
  }

  private async ensureDir(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
  }

  // The service lists schedules on every tick, so a file that is not a valid schedule is
  // reported when it first appears rather than once per second.
  async list(): Promise<StoredSchedule[]> {
    await this.ensureDir();
    const entries = await readdir(this.dir, { withFileTypes: true });
    const files = await Promise.all(
      entries
        .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
        .map(async (entry) => {
          const filePath = join(this.dir, entry.name);
          const content = await readScheduleFile(filePath);
          return content === null ? null : { filePath, parsed: parseStoredSchedule(content) };
        }),
    );
    const schedules: StoredSchedule[] = [];
    const invalidFiles = new Set<string>();
    for (const file of files) {
      if (!file) {
        continue;
      }
      const { filePath, parsed } = file;
      if (parsed.success) {
        schedules.push(parsed.data);
        continue;
      }
      invalidFiles.add(filePath);
      if (!this.reportedInvalidFiles.has(filePath)) {
        this.logger.error({ err: parsed.error, filePath }, "Skipping invalid schedule file");
      }
    }
    this.reportedInvalidFiles = invalidFiles;
    return schedules.sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  }

  async get(id: string): Promise<StoredSchedule | null> {
    const filePath = this.filePath(id);
    await this.ensureDir();
    const content = await readScheduleFile(filePath);
    if (content === null) {
      return null;
    }
    const schedule = parseShaseoStoredSchedule(JSON.parse(content)); // SHASEO(store-continuity)
    if (!isValidScheduleId(schedule.id)) {
      throw new InvalidScheduleIdError(schedule.id);
    }
    return schedule;
  }

  async create(schedule: Omit<StoredSchedule, "id">): Promise<StoredSchedule> {
    const created = StoredScheduleSchema.parse({ ...schedule, id: generateScheduleId() });
    return this.serializeScheduleMutation(created.id, async () => {
      await this.write(created);
      return created;
    });
  }

  async update(
    id: string,
    updater: ScheduleUpdater,
    mutation?: ScheduleMutation,
  ): Promise<StoredSchedule | null> {
    // SHASEO(schedules): optional revision/legacy-bound mutation.
    this.filePath(id);
    return this.serializeScheduleMutation(id, async () => {
      const current = await this.get(id);
      if (!current) {
        return null;
      }
      assertScheduleMutation(current, mutation); // SHASEO(schedules)
      const next = await updater(current);
      if (next === current) {
        return current;
      }
      if (next.id !== id) {
        throw new Error(`Schedule update cannot change id: ${id}`);
      }
      const updated = StoredScheduleSchema.parse(next);
      await this.write(updated);
      return updated;
    });
  }

  async upsertByNameAndTarget(
    name: string,
    target: ScheduleTarget,
    options: ScheduleNameTargetUpsert,
  ): Promise<StoredSchedule> {
    const identity = nameTargetIdentityKey(name, target);
    return this.serializeIdentityMutation(identity, async () => {
      while (true) {
        const matches = (await this.list()).filter((schedule) =>
          matchesNameAndTarget(schedule, name, target),
        );
        const existing =
          matches.find((schedule) => isSameTarget(schedule.target, target)) ?? matches[0];
        if (!existing) {
          const created = StoredScheduleSchema.parse({
            ...(await options.create()),
            id: generateScheduleId(),
          });
          if (!matchesNameAndTarget(created, name, target)) {
            throw new Error("Created schedule does not match requested identity");
          }
          return this.serializeScheduleMutation(created.id, async () => {
            await this.write(created);
            return created;
          });
        }

        const updated = await this.updateMatchedSchedule(existing.id, name, target, options.update);
        if (updated) {
          return updated;
        }
      }
    });
  }

  private async write(schedule: StoredSchedule): Promise<void> {
    const filePath = this.filePath(schedule.id);
    await this.ensureDir();
    await writeShaseoStoredSchedule(filePath, schedule); // SHASEO(store-continuity)
    this.onChange?.(schedule, "write");
  }

  async delete(
    id: string,
    assertDeletable?: (schedule: StoredSchedule | null) => void,
    mutation?: ScheduleMutation, // SHASEO(schedules)
  ): Promise<void> {
    const filePath = this.filePath(id);
    await this.serializeScheduleMutation(id, async () => {
      if (mutation) {
        // SHASEO(schedules): guard before deleting; no extra read on the original path.
        const current = await this.get(id);
        if (!current) throw new Error("Schedule no longer exists.");
        assertScheduleMutation(current, mutation);
      }
      const content = await readScheduleFile(filePath);
      const parsed = content === null ? null : parseStoredSchedule(content);
      const schedule = parsed?.success ? parsed.data : null;
      assertDeletable?.(schedule);
      await rm(filePath, { force: true });
      if (schedule) {
        this.onChange?.(schedule, "delete");
      }
    });
  }

  private async serializeScheduleMutation<T>(
    scheduleId: string,
    mutation: () => Promise<T>,
  ): Promise<T> {
    return this.serializeMutation(this.scheduleMutations, scheduleId, mutation);
  }

  private async serializeIdentityMutation<T>(
    identity: string,
    mutation: () => Promise<T>,
  ): Promise<T> {
    return this.serializeMutation(this.identityMutations, identity, mutation);
  }

  private async serializeMutation<T>(
    promises: Map<string, Promise<unknown>>,
    key: string,
    mutation: () => Promise<T>,
  ): Promise<T> {
    const previous = promises.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(mutation);
    promises.set(key, next);
    try {
      return await next;
    } finally {
      if (promises.get(key) === next) {
        promises.delete(key);
      }
    }
  }

  private async updateMatchedSchedule(
    id: string,
    name: string,
    target: ScheduleTarget,
    updater: ScheduleUpdater,
  ): Promise<StoredSchedule | null> {
    return this.serializeScheduleMutation(id, async () => {
      const current = await this.get(id);
      if (!current || !matchesNameAndTarget(current, name, target)) {
        return null;
      }
      const next = await updater(current);
      if (next.id !== id) {
        throw new Error(`Schedule update cannot change id: ${id}`);
      }
      const updated = StoredScheduleSchema.parse(next);
      if (!matchesNameAndTarget(updated, name, target)) {
        throw new Error("Updated schedule does not match requested identity");
      }
      await this.write(updated);
      return updated;
    });
  }
}
