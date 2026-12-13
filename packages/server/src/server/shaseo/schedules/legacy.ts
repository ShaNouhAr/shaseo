import { createHash } from "node:crypto";
import {
  type ScheduleRun as PaseoScheduleRun,
  type StoredSchedule as PaseoSchedule,
} from "@getpaseo/protocol/schedule/types";
import { isPaseoSchedule, type ShaseoStoredSchedule } from "@getpaseo/plugin/shaseo/schedules";
import type { ScheduleMutation, ScheduleRun } from "./types.js";
import { ScheduleError } from "./files.js";

export function scheduleRevision(schedule: ShaseoStoredSchedule): string {
  return createHash("sha256").update(JSON.stringify(schedule)).digest("hex");
}
export function assertScheduleMutation(
  current: ShaseoStoredSchedule,
  mutation?: ScheduleMutation,
): void {
  if (current.shaseo?.transfer?.phase === "pending")
    throw new ScheduleError(
      "busy",
      "This Schedule has an unfinished storage transfer. Inspect its receipt and reconcile both origins before another action.",
    );
  if (!mutation) return;
  if ("legacyOnly" in mutation) {
    requirePaseoSchedule(current);
    // COMPAT(shaseoScheduleProjectControl): added v0.10.0; remove after 2027-05-08 with legacy Schedule mutations.
    if (current.shaseo?.scope.projectId)
      throw new ScheduleError(
        "unsupported",
        "Use an updated Shaseo client to manage this project-owned Schedule at its exact origin.",
      );
    // COMPAT(shaseoScheduleRepairGuard): added v0.10.0; remove after 2027-05-08 with legacy Schedule mutations.
    if (current.shaseo?.repairReason)
      throw new ScheduleError(
        "unsupported",
        "Use an updated Shaseo client to inspect and review this paused Schedule before running it.",
      );
    return;
  }
  if (current.id !== mutation.ref.id || scheduleRevision(current) !== mutation.expectedRevision)
    throw new ScheduleError("conflict", "Schedule changed. Reload before applying this action.");
  if (mutation.requireIdle && current.runs.some((run) => run.status === "running"))
    throw new ScheduleError(
      "busy",
      "Wait for or cancel the active Schedule run before changing its settings.",
    );
  const origin = current.shaseo;
  if (
    origin &&
    (origin.scope.hostId !== mutation.ref.scope.hostId ||
      origin.scope.projectId !== mutation.ref.scope.projectId ||
      origin.location !== mutation.ref.location ||
      origin.storeKey !== mutation.ref.storeKey)
  )
    throw new ScheduleError(
      "conflict",
      "Schedule storage origin changed. Reload before applying this action.",
    );
}
/** Protocol boundary only: never convert an extended target to a fake agent/prompt.
 * COMPAT(shaseoScheduleLegacyWire): added v0.10.0; remove after 2027-05-08 when legacy Schedule RPCs retire. */
export function requirePaseoSchedule(schedule: ShaseoStoredSchedule): PaseoSchedule {
  if (!isPaseoSchedule(schedule))
    throw new Error("Use an updated Shaseo client to manage this Schedule target.");
  return {
    id: schedule.id,
    name: schedule.name,
    prompt: schedule.prompt,
    cadence: schedule.cadence,
    target: schedule.target,
    status: schedule.status,
    createdAt: schedule.createdAt,
    updatedAt: schedule.updatedAt,
    nextRunAt: schedule.nextRunAt,
    lastRunAt: schedule.lastRunAt,
    pausedAt: schedule.pausedAt,
    expiresAt: schedule.expiresAt,
    maxRuns: schedule.maxRuns,
    runs: legacyScheduleRuns(schedule.runs),
  };
}

export function legacyScheduleRuns(runs: ScheduleRun[]): PaseoScheduleRun[] {
  return runs.map((run) => ({
    id: run.id,
    scheduledFor: run.scheduledFor,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    status: run.status,
    agentId: run.agentId,
    output: run.output,
    error: run.error,
    ...(run.workspaceId !== undefined ? { workspaceId: run.workspaceId } : {}),
  }));
}
