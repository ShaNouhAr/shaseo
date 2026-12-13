// SHASEO(tool-metadata): Paseo 0.20 gives every agent tool a group, a catalog scope and the daemon
// permission it needs. Shaseo's tools keep the catalogs they were already in ("both": agent sessions
// and the top-level MCP). Reads need workspace.read, everything else workspace.write, and running
// schedules or workflows automation.manage, like Paseo's own schedule tools.
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import type { PaseoToolGroup, PaseoToolScope } from "../agent/tools/types.js";

export interface ShaseoToolMetadata {
  readonly group: PaseoToolGroup;
  readonly scope: PaseoToolScope;
  readonly permission: DaemonPermission;
}

const READ_TOOL = /^(list_|read_|get_|inspect_|review_|lint_|kanban_get_|kanban_list_)|_catalog$/;

export function shaseoToolMetadata(
  name: string,
  options: { group?: PaseoToolGroup; readOnly?: boolean; automation?: boolean } = {},
): ShaseoToolMetadata {
  const leaf = name.slice(name.lastIndexOf(".") + 1);
  const readOnly = options.readOnly ?? READ_TOOL.test(leaf);
  let permission: DaemonPermission = readOnly ? "workspace.read" : "workspace.write";
  if (options.automation && !readOnly) permission = "automation.manage";
  return { group: options.group ?? "orchestration", scope: "both", permission };
}

/** Shaseo tools registered through Paseo's own `registerTool`, which reads this table by name. */
export const SHASEO_REGISTERED_TOOL_METADATA = {
  remember_lesson: shaseoToolMetadata("remember_lesson"),
  review_lessons: shaseoToolMetadata("review_lessons"),
  revise_lesson: shaseoToolMetadata("revise_lesson"),
  move_chat_to_workspace: shaseoToolMetadata("move_chat_to_workspace"),
  show_widget: shaseoToolMetadata("show_widget"),
  widget_contract: shaseoToolMetadata("widget_contract", { readOnly: true }),
  suggest_task: shaseoToolMetadata("suggest_task"),
  dismiss_task: shaseoToolMetadata("dismiss_task"),
} as const satisfies Record<string, ShaseoToolMetadata>;

export type ShaseoRegisteredToolName = keyof typeof SHASEO_REGISTERED_TOOL_METADATA;
