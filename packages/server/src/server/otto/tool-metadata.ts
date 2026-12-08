// OTTO(tool-metadata): Paseo 0.20 gives every agent tool a group, a catalog scope and the daemon
// permission it needs. Otto's tools keep the catalogs they were already in ("both": agent sessions
// and the top-level MCP). Reads need workspace.read, everything else workspace.write, and running
// schedules or workflows automation.manage, like Paseo's own schedule tools.
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import type { PaseoToolGroup, PaseoToolScope } from "../agent/tools/types.js";

export interface OttoToolMetadata {
  readonly group: PaseoToolGroup;
  readonly scope: PaseoToolScope;
  readonly permission: DaemonPermission;
}

const READ_TOOL = /^(list_|read_|get_|inspect_|review_|lint_|kanban_get_|kanban_list_)|_catalog$/;

export function ottoToolMetadata(
  name: string,
  options: { group?: PaseoToolGroup; readOnly?: boolean; automation?: boolean } = {},
): OttoToolMetadata {
  const leaf = name.slice(name.lastIndexOf(".") + 1);
  const readOnly = options.readOnly ?? READ_TOOL.test(leaf);
  let permission: DaemonPermission = readOnly ? "workspace.read" : "workspace.write";
  if (options.automation && !readOnly) permission = "automation.manage";
  return { group: options.group ?? "orchestration", scope: "both", permission };
}

/** Otto tools registered through Paseo's own `registerTool`, which reads this table by name. */
export const OTTO_REGISTERED_TOOL_METADATA = {
  remember_lesson: ottoToolMetadata("remember_lesson"),
  review_lessons: ottoToolMetadata("review_lessons"),
  revise_lesson: ottoToolMetadata("revise_lesson"),
  move_chat_to_workspace: ottoToolMetadata("move_chat_to_workspace"),
  show_widget: ottoToolMetadata("show_widget"),
  widget_contract: ottoToolMetadata("widget_contract", { readOnly: true }),
  suggest_task: ottoToolMetadata("suggest_task"),
  dismiss_task: ottoToolMetadata("dismiss_task"),
} as const satisfies Record<string, OttoToolMetadata>;

export type OttoRegisteredToolName = keyof typeof OTTO_REGISTERED_TOOL_METADATA;
