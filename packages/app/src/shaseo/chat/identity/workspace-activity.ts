import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import { isWorkspaceRootAgent } from "@/subagents/policies";
import { deriveSidebarStateBucket, type SidebarStateBucket } from "@/utils/sidebar-agent-state";

export interface WorkspaceAgentActivity {
  agentId: string;
  status: WorkspaceDescriptor["status"];
  enteredAt: Date | null;
  hasActiveChat?: boolean;
}
const PRIORITY: readonly SidebarStateBucket[] = [
  "needs_input",
  "failed",
  "attention",
  "running",
  // Paseo v0.21: waiting on background work or other agents is busy, below a running turn.
  "waiting",
  "done",
];
export function workspaceStatusPriority(status: SidebarStateBucket): number {
  return PRIORITY.indexOf(status);
}
function activityStatus(agent: Agent): SidebarStateBucket {
  let status = agent.status;
  // Paseo v0.21: a turn that is starting or closing counts as running too.
  if (agent.turn.phase !== "idle") status = "running";
  else if (status === "running") status = "idle";
  return deriveSidebarStateBucket({
    status,
    backgroundWork: agent.backgroundWork, // Paseo v0.18: background work keeps a workspace active.
    waitingOn: agent.waitingOn, // Paseo v0.21: the daemon's count of what the agent waits on.
    pendingPermissionCount: agent.pendingPermissions.length,
    requiresAttention: agent.requiresAttention,
    attentionReason: agent.attentionReason,
  });
}
function replaces(
  current: WorkspaceAgentActivity | undefined,
  status: SidebarStateBucket,
  enteredAt: Date,
): boolean {
  if (!current) return true;
  const rank = workspaceStatusPriority(status) - workspaceStatusPriority(current.status);
  return rank < 0 || (rank === 0 && (current.enteredAt === null || enteredAt > current.enteredAt));
}
function reuse(
  old: WorkspaceAgentActivity | undefined,
  value: WorkspaceAgentActivity,
): WorkspaceAgentActivity {
  if (
    old?.agentId === value.agentId &&
    old.status === value.status &&
    Boolean(old.hasActiveChat) === Boolean(value.hasActiveChat)
  )
    return old;
  return value;
}

// Paseo v0.20: a working agent bumps `updatedAt` on every usage update, so with two of them in one
// workspace the latest one alternates. Only an attention event is a new entry time.
function keepEntryTime(
  old: WorkspaceAgentActivity | undefined,
  value: WorkspaceAgentActivity,
  agents: ReadonlyMap<string, Agent>,
): WorkspaceAgentActivity {
  if (
    old?.status !== value.status ||
    old.agentId === value.agentId ||
    agents.get(value.agentId)?.attentionTimestamp
  )
    return value;
  return { ...value, enteredAt: old.enteredAt };
}

/** Presentation aggregation over Paseo's canonical agents, without changing their lifecycle or read state. */
export function buildWorkspaceAgentActivityIndex(
  agents: ReadonlyMap<string, Agent>,
  previous?: ReadonlyMap<string, WorkspaceAgentActivity>,
): Map<string, WorkspaceAgentActivity> {
  const next = new Map<string, WorkspaceAgentActivity>();
  const running = new Set<string>();
  for (const agent of agents.values()) {
    const parent = agent.parentAgentId ? agents.get(agent.parentAgentId) : undefined;
    if (
      agent.archivedAt ||
      agent.background || // Paseo v0.18: background agents do not drive the workspace status.
      !agent.workspaceId ||
      !isWorkspaceRootAgent(agent, parent)
    )
      continue;
    const status = activityStatus(agent);
    if (status === "running") running.add(agent.workspaceId);
    const enteredAt = agent.attentionTimestamp ?? agent.updatedAt;
    if (!replaces(next.get(agent.workspaceId), status, enteredAt)) continue;
    next.set(agent.workspaceId, { agentId: agent.id, status, enteredAt });
  }
  for (const [id, activity] of next) {
    // Omit false so pre-existing presentation snapshots stay structurally stable.
    const hasActiveChat = running.has(id);
    const value = hasActiveChat ? { ...activity, hasActiveChat: true } : activity;
    const old = previous?.get(id);
    next.set(id, reuse(old, keepEntryTime(old, value, agents)));
  }
  if (previous?.size === next.size && [...next].every(([id, value]) => previous.get(id) === value))
    return previous instanceof Map ? previous : new Map(previous);
  return next;
}
