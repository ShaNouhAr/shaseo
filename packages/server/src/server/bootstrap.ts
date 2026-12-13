import { initialRoster } from "@getpaseo/protocol/shaseo/starter-roster"; // SHASEO(agent-teams)
import { createSpeechService, type SpeechService } from "./speech/speech-runtime.js"; // FORK(speech-off)
import { activityPluginId } from "@getpaseo/protocol/shaseo/activity"; // SHASEO(activity)
import { ActivityStore } from "./shaseo/activity/store.js"; // SHASEO(activity)
import { metadataRoster } from "./shaseo/agent-profiles/author.js"; // SHASEO(agent-teams)
import {
  SHASEO_APP_BASE_URL,
  SHASEO_PASEO_BASE_VERSION,
  SHASEO_URL_SCHEME,
} from "@getpaseo/protocol/shaseo/identity";
import { createRealpathAwarePathMatcher } from "../utils/path.js";
import { unarchiveWorkspaceAgents } from "./workspace-archive-service.js";
import { createRestartRecovery } from "./agent/restart-recovery/index.js";
import { sendPromptToAgent, unarchiveAgentState } from "./agent/agent-prompt.js";
import { createChangeRequestWatches } from "./agent/change-request-watches/index.js";
import { createIdleRuntimeCleanup } from "./agent/idle-runtime-cleanup/index.js";
import {
  createFinishSubscriptions,
  createFinishObservation,
  createJsonFinishSubscriptionStore,
} from "./agent/finish-subscriptions/index.js";
import {
  agentMessageQueueSchema,
  createSqliteAgentMessageQueueStore,
  type AgentMessageDelivery,
  type AgentMessageQueueStore,
} from "./agent/agent-messages/index.js";
import type { AgentQueueBackend } from "./session/agent-queue-source.js";
import { createWorkspaceRuntimeStore } from "./workspace-runtime-store/index.js";
import type { PluginRegistries } from "@getpaseo/protocol/plugin-registry";
import { describeHookWorkspace } from "./plugins/lifecycle/index.js";
import express from "express";
import { createServer as createHTTPServer, type IncomingMessage, type ServerResponse } from "http";
import { constants, existsSync, unlinkSync } from "fs";
import { mkdir, open, stat } from "fs/promises"; // SHASEO(history): retain existing timeline files at startup.
import {
  getCachedHostMachineKind,
  primeHostMachineKind,
  type HostMachineKind,
} from "./host-machine-kind.js";
import { createNativeHostBrowser } from "./shaseo/browser/host/native.js"; // SHASEO(browser-host): lazy page/runtime ownership.
import { SHASEO_BROWSER_HOST_ID } from "./shaseo/browser/host/service.js"; // SHASEO(browser-host)
import { getHostName } from "./host-name.js";
import { applyWindowsNoDefaultCurrentDirectoryInExePath } from "./paseo-env.js";
import path from "node:path";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import type { Logger } from "pino";
import { z } from "zod";

import {
  createDaemonListeners,
  parseListenString,
  formatListenTarget,
  splitListen,
  type ListenTarget,
  type TailscaleNetwork,
} from "./listeners.js";
export { parseListenString, formatListenTarget, type ListenTarget } from "./listeners.js";
import {
  createLoopbackAgentEndpoint,
  isLoopbackRemoteAddress,
  type LoopbackAgentEndpoint,
} from "./loopback-agent-endpoint.js";

function resolveBoundListenTarget(
  listenTarget: ListenTarget,
  httpServer: ReturnType<typeof createHTTPServer>,
): ListenTarget {
  if (listenTarget.type !== "tcp") {
    return listenTarget;
  }

  const address = httpServer.address();
  if (!address || typeof address === "string") {
    throw new Error("HTTP server did not expose a TCP address after listening");
  }

  return {
    type: "tcp",
    host: listenTarget.host,
    port: address.port,
  };
}

export async function fanOutReconciledWorkspaceUpdates(input: {
  sessions: Iterable<{
    syncWorkspaceGitObserversForExternalWorkspaceIds(workspaceIds: Iterable<string>): Promise<void>;
    emitWorkspaceUpdatesForExternalWorkspaceIds(workspaceIds: Iterable<string>): Promise<void>;
  }>;
  workspaceIds: readonly string[];
  logger: Pick<Logger, "warn">;
}): Promise<void> {
  await Promise.all(
    Array.from(input.sessions, async (session) => {
      try {
        await session.syncWorkspaceGitObserversForExternalWorkspaceIds(input.workspaceIds);
      } catch (error) {
        input.logger.warn(
          { err: error },
          "Failed to sync workspace Git observers after reconciliation",
        );
      }
      try {
        await session.emitWorkspaceUpdatesForExternalWorkspaceIds(input.workspaceIds);
      } catch (error) {
        input.logger.warn({ err: error }, "Failed to emit workspace updates after reconciliation");
      }
    }),
  );
}

import { VoiceAssistantWebSocketServer, isDaemonOriginAllowed } from "./websocket-server.js";
import { WorkspaceSetupRuntime } from "./workspace-setup-runtime.js";
import { createWorkspaceLabelService } from "./workspace-labels/index.js";
import { createChangeRequestRouter } from "../services/change-request-router.js";
import { createForgeService } from "../services/forge-registry.js";
import { createForgeResolver } from "../services/forge-resolver.js";
import { createGitHubService } from "../services/github-service.js";
import { createPaseoWorktree as createRegisteredPaseoWorktree } from "./paseo-worktree-service.js";
import { createWorkspaceProvisioningService } from "./session/workspace-provisioning/workspace-provisioning-service.js";
import { createPaseoWorktreeWorkflow } from "./worktree-session.js";
import { DownloadTokenStore } from "./file-download/token-store.js";
import { formatAttachmentContentDisposition } from "./file-download/content-disposition.js";
import type { OpenAiSpeechProviderConfig } from "./speech/providers/openai/config.js";
import type { LocalSpeechProviderConfig } from "./speech/providers/local/config.js";
import type { RequestedSpeechProviders } from "./speech/speech-types.js";
import { invokeShaseoBuiltin, type ShaseoBuiltinRoute } from "./shaseo/plugin-rpc.js"; // SHASEO(feature-host)
import { TerminalHost } from "./shaseo/terminal/host.js"; // SHASEO(terminal)
import { EditorHost } from "./shaseo/editor/service.js"; // SHASEO(editor)
import { TerminalEditorHost } from "./shaseo/editor/terminal.js"; // SHASEO(editor)
import { releaseArchivedEditorWorkspace } from "./shaseo/editor/workspace-lifecycle.js"; // SHASEO(editor)
import { createSpeechSettingsOwner } from "./speech/speech-settings.js";
import { AgentManager } from "./agent/agent-manager.js";
import {
  createStoredAgentTimeline,
  timelineSchema,
  type AgentTimeline,
} from "./agent/timeline/index.js";
import { openDaemonDatabase, type DaemonDatabase } from "./database/index.js";
import { AgentStorage } from "./agent/agent-storage.js";
import { ChatSearchService } from "./shaseo/history/search/service.js"; // SHASEO(chat-search)
import { ChatShareService } from "./fork/chat-share/service.js"; // FORK(chat-share)
import { createOfflineHistoryReader } from "./shaseo/history/search/offline-history.js"; // SHASEO(chat-search)
import { stopObservedSubagent } from "./shaseo/observed-subagents/host.js"; // SHASEO(observed-subagents)
import { dispatchSuggestion } from "./shaseo/suggested-tasks/host.js"; // SHASEO(suggested-tasks)
import { listSearchChats } from "./shaseo/history/search/host.js"; // SHASEO(chat-search)
import { attachAgentStoragePersistence } from "./persistence-hooks.js";
import { createAgentMcpServer } from "./agent/mcp-server.js";
import {
  createPaseoToolCatalog,
  createPaseoAgentToolManifest,
  type PaseoToolHostDependencies,
} from "./agent/tools/paseo-tools.js";
import type { PaseoToolRuntimeContext } from "./agent/tools/types.js";
import { createAgentProviderRuntime } from "./agent/provider-runtime.js";
import { PROVIDER_BACKGROUND_REFRESH_INTERVAL_MS } from "./agent/provider-refresh-schedule.js";
import { bootstrapWorkspaceRegistries } from "./workspace-registry-bootstrap.js";
import { WorkspaceReconciliationService } from "./workspace-reconciliation-service.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
  type WorkspaceArchiveContext,
} from "./workspace-registry.js";
import { CheckoutDiffManager } from "./checkout-diff-manager.js";
import { ScheduleService } from "./schedule/service.js";
import { DaemonConfigStore, type MutableDaemonConfig } from "./daemon-config-store.js";
import {
  resolveDaemonToolsFromConfigOptions,
  resolveDaemonToolsFromMutableConfig,
  type ResolvedDaemonToolsConfig,
} from "./tools-config.js";
import { createOrchestrationSkills } from "./orchestration-skills/index.js";
import {
  resolveReloadableConfig,
  resolveListenAddress,
  type ResolvedDaemonSettings,
  type CliConfigOverrides,
} from "./config.js";
import { isPaseoToolPolicyEnabled, resolvePaseoToolPolicy } from "./agent/paseo-tool-policy.js";
import { BrowserToolsBroker } from "./browser-tools/broker.js";
import { DaemonConfigBrowserToolsPolicy } from "./browser-tools/policy.js";
import { WorkspaceGitServiceImpl } from "./workspace-git-service.js";
import { fileHistoryHost } from "./shaseo/workspace-git/file-history-host.js"; // SHASEO(file-history)
import { releaseMovedViewAuthor } from "./shaseo/workspace-git/view-authoring.js"; // SHASEO(workspace-lifecycle)
import { createShaseoWorkspaceLifecycle } from "./shaseo/workspace-git/lifecycle.js"; // SHASEO(workspace-lifecycle)
import { WorkspaceGitHost, initialGitFetchPolicy } from "./shaseo/workspace-git/host.js"; // SHASEO(git-fetch)
import { GitFetchSettingsStore } from "./shaseo/workspace-git/settings.js"; // SHASEO(git-fetch)
import { resolveWorkspaceIdForPath } from "./resolve-workspace-id-for-path.js";
import {
  archiveByScope,
  archivePersistedWorkspaceRecord,
  killTerminalsForWorkspace,
  type ActiveWorkspaceRef,
} from "./workspace-archive-service.js";
import { WorkspaceArchiveOperations } from "./workspace-archive-operations.js";
import { setupAutoArchiveOnMerge } from "./auto-archive-on-merge/index.js";
import { wrapSessionMessage, type SessionOutboundMessage } from "./messages.js";
import type { TerminalManager } from "../terminal/terminal-manager.js";
import { startWorkerTerminalManager } from "../terminal/worker-terminal-manager.js";
import { withTerminalCreateHook } from "../terminal/terminal-create-hook.js";
import { applyTerminalAgentHookSetting } from "../terminal/agent-hooks/terminal-agent-hook-setting.js";
import { daemonKeyFingerprint, loadOrCreateDaemonKeyPair } from "./daemon-keypair.js";
import { createRelayRuntime, type RelayRuntime } from "./relay-runtime.js";
import { admitSecuredRelaySocket } from "./websocket/secure-relay-ingress.js";
import type { PushNotifications, PushNotificationSender } from "./push/index.js";
import { getOrCreateServerId } from "./server-id.js";
import { resolveDaemonVersion } from "./daemon-version.js";
import type { AgentClient, AgentProvider } from "./agent/agent-sdk-types.js";
import type {
  AgentProfile,
  AgentSkillSelection,
  FirstAgentContext,
  PluginSource,
  TerminalProfile,
} from "@getpaseo/protocol/messages";
import type {
  AgentProviderRuntimeSettingsMap,
  ProviderOverride,
} from "./agent/provider-launch-config.js";
import { type PersistedConfig } from "./persisted-config.js";
import { releaseWorkspaceServicePortPlan } from "./workspace-service-port-registry.js";
import { ScriptHealthMonitor } from "./script-health-monitor.js";
import { createScriptStatusEmitter } from "./script-status-projection.js";
import { WorkspaceScriptRuntimeStore } from "./workspace-script-runtime-store.js";
import { createWorkspaceScriptsService } from "./session/workspace-scripts/workspace-scripts-service.js";
import {
  assertWorkspaceAutomationAllowedForWorkspace,
  isCheckoutUntrusted,
} from "./workspace-automation-gate.js";
import { spawnWorkspaceScript } from "./worktree-bootstrap.js";
import {
  createManagedProcessRegistry,
  createSystemManagedProcessTable,
  type ManagedProcessRegistry,
} from "./managed-processes/managed-processes.js";
import { terminateWithTreeKill } from "../utils/tree-kill.js";
import { withTimeout } from "../utils/promise-timeout.js";
import { isHostnameAllowed, type HostnamesConfig } from "./hostnames.js";
import {
  createRequireBearerMiddleware,
  resolveAgentMcpCaller,
  type DaemonAuthConfig,
} from "./auth.js";
import { AgentMcpTokenRegistry } from "./agent/mcp-token-registry.js";
import { DaemonPasswordStore } from "./auth/daemon-password-store.js";
import { deleteLocalCredential, writeLocalCredential } from "./local-credential.js";
import { createWebUiMiddleware } from "./web-ui.js";
import { WorkspaceAutoName } from "./workspace-auto-name.js";
import { createGitMutationService } from "./session/git-mutation/git-mutation-service.js";
import { workspaceIdsOnCheckout } from "./workspace-directory.js";
import { configureGitProcessPolicy } from "../utils/run-git-command.js";
import { resolveGitProcessPolicy } from "../utils/git-process-scheduler.js";
import { resolveFirstAgentPromptTitle } from "./agent/create-agent-title.js";
import {
  createAgentCommand,
  type CreateAgentCommandDependencies,
} from "./agent/create-agent/create.js";
import { archiveAgentCommand, cancelAgentRunCommand } from "./agent/lifecycle-command.js";
import { CreateAgentLifecycleDispatch } from "./agent/create-agent-lifecycle-dispatch.js";
import {
  HubRelationshipController,
  type HubRelationshipClock,
  type HubRelationshipRetryPolicy,
} from "./hub/relationship-controller.js";
import {
  DirectHubRelationshipRemote,
  type HubRelationshipRemote,
} from "./hub/relationship-remote.js";
import { DaemonExecutions } from "./hub/daemon-executions.js";
import { PluginService } from "./plugins/index.js";
import {
  closeWorkspaceServiceTunnels,
  parseServiceTunnelExposureId,
  TunnelManager,
} from "./tunnels/index.js";
import { BrainDaemonService } from "./shaseo/brain/service.js"; // SHASEO(brain-host): one controller for all app consumers.
import { KanbanDaemonService } from "./shaseo/kanban/service.js"; // SHASEO(kanban): host-owned projects and forge transport.
import { createRetainedKanbanToolPolicy } from "./shaseo/kanban/tool-policy.js"; // SHASEO(kanban): inert, read-only retained tool ceilings.
import { createHostIntegrations } from "../services/shaseo/integrations/host.js"; // SHASEO(integration): shared daemon-owned credentials.
import { prepareConnectorTools } from "../services/shaseo/connectors/catalog.js"; // SHASEO(connectors)
import { bitbucketProjectForCwd } from "../services/shaseo/bitbucket/project.js"; // SHASEO(bitbucket)
import { KnowledgeDaemonService } from "./shaseo/project-knowledge/host.js"; // SHASEO(knowledge)
import { contextAgents } from "./shaseo/context-management/agents.js"; // SHASEO(context-management)
import { ContextManagementService } from "./shaseo/context-management/host.js"; // SHASEO(context-management)
import { BrowserHistoryHost } from "./shaseo/browser/history-host.js"; // SHASEO(browser-history): canonical workspace/project scope.
import { PreviewHost } from "./shaseo/preview/host.js"; // SHASEO(preview)
import { PreviewManager } from "./shaseo/preview/manager.js"; // SHASEO(preview)
import {
  createPreviewProcessPorts,
  previewProtectedPorts,
} from "./shaseo/preview/process-ports.js"; // SHASEO(preview)
import { createRetainedToolPolicy } from "./shaseo/retained-tool-policy.js"; // SHASEO(preview)
import { ArtifactDaemonService } from "./shaseo/artifacts/service.js"; // SHASEO(artifacts): one daemon owner for UI and tools.
import { ArchitecturalViewsService } from "./shaseo/architectural-views/service.js"; // SHASEO(architectural-views): one project-bound owner.
import { createViewAuthoring } from "./shaseo/architectural-views/authoring.js"; // SHASEO(architectural-views): normal Paseo chat creation and first-turn dispatch.
import { documentBuiltinAvailable } from "./shaseo/architectural-views/capabilities.js"; // SHASEO(architectural-views): document owner/asset readiness stays outside startup branching.
import { createWorkflowComposition } from "./shaseo/workflows/composition.js"; // SHASEO(workflows): isolated owner over existing Paseo sessions.
import { createScheduleComposition } from "./shaseo/schedules/composition.js"; // SHASEO(schedules): target/storage ports for Paseo's single scheduler.
import { ScheduleNativePolicy } from "./shaseo/schedules/native-policy.js"; // SHASEO(schedules): reuse canonical provider/workspace policy.
import { createScheduleApi } from "./shaseo/schedules/api.js"; // SHASEO(schedules): one owner for authenticated app/CLI/MCP actions.
import { createWorkflowArtifactPort } from "./shaseo/workflows/artifact-source.js"; // SHASEO(workflows): live ownership, not editable labels.
import { BrowserAdmissions } from "./shaseo/browser/admission.js"; // SHASEO(browser-admission)
import { lookup as lookupBrowserDestination } from "node:dns/promises"; // SHASEO(browser-admission): only explicit navigation resolves DNS.
import { createContextTextGeneration } from "./shaseo/context-management/text-generation.js"; // SHASEO(context-compaction): provider-owned, tool-free generation only.
import { createNativeContextGeneration } from "./shaseo/context-management/native-generation.js"; // SHASEO(context-generation): native enforcement, no AgentManager chat registration.
import { resolveStructuredGenerationProviders } from "./agent/structured-generation-providers.js"; // SHASEO(context-compaction): reuse canonical model selection without launching a normal agent.
import { nativeContextInspector } from "./shaseo/context-management/native-host.js"; // SHASEO(context-management): read-only native conventions.
import { createKnowledgeGenerationSource } from "./shaseo/project-knowledge/generation.js"; // SHASEO(knowledge): use the existing provider-neutral generation boundary.
import { roleResolver } from "./shaseo/agent-profiles/role-selection.js"; // SHASEO(role-pickers)
import { ProfileMemoryStore } from "./shaseo/profile-memory/profile-memory-store.js"; // SHASEO(profile-memory)
import { ProfileMemoryService } from "./shaseo/profile-memory/profile-memory-service.js"; // SHASEO(profile-memory)
import { createArtifactGeneration } from "./shaseo/artifacts/generation.js"; // SHASEO(artifacts): cancellable provider-owned utility sessions.
import { createArtifactDataGeneration } from "./shaseo/artifacts/data-generation.js"; // SHASEO(schedules): JSON-only updates, never HTML regeneration.
import type { ArtifactCompletionPorts } from "./shaseo/artifacts/completion.js";
import { BuiltinPluginLoader } from "./plugins/builtin/index.js";
import { ManagedPluginSources } from "./plugins/managed-source.js";

const MCP_DEBUG_BATCH_LIMIT = 10;
const MCP_DEBUG_SECRET = "[redacted]";
const DOWNLOAD_OPEN_FLAGS =
  process.platform === "win32" ? constants.O_RDONLY : constants.O_RDONLY | constants.O_NOFOLLOW;

const TerminalActivityReportSchema = z.object({
  terminalId: z.string().min(1),
  token: z.string().min(1),
  state: z.enum(["running", "idle", "needs-input"]),
});

const TERMINAL_ACTIVITY_STATE_MAP = {
  running: "working",
  idle: "idle",
  "needs-input": "attention",
} as const;

export function createTerminalActivityRouteHandler(
  terminalManager: TerminalManager,
): express.RequestHandler {
  return async (req, res) => {
    if (!isLoopbackRemoteAddress(req.socket.remoteAddress)) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    const parsed = TerminalActivityReportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid terminal activity report" });
      return;
    }

    const validation = terminalManager.validateTerminalActivityToken(
      parsed.data.terminalId,
      parsed.data.token,
    );
    if (validation !== "valid") {
      res.status(403).json({ error: "Forbidden" });
      return;
    }

    try {
      const updated = await terminalManager.setTerminalActivity(
        parsed.data.terminalId,
        TERMINAL_ACTIVITY_STATE_MAP[parsed.data.state],
      );
      if (!updated) {
        res.status(403).json({ error: "Forbidden" });
        return;
      }
      res.status(204).end();
    } catch {
      res.status(500).json({ error: "Failed to update terminal activity" });
    }
  };
}

function describeMcpRequest(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { shape: value === null ? "null" : typeof value };
  }
  const request = value as Record<string, unknown>;
  return {
    shape: "request",
    ...(typeof request.jsonrpc === "string" ? { jsonrpc: request.jsonrpc } : {}),
    ...(typeof request.method === "string" ? { method: request.method } : {}),
    hasId: "id" in request,
    hasParams: "params" in request,
  };
}

function describeMcpDebugPayload(value: unknown): Record<string, unknown> {
  if (!Array.isArray(value)) return describeMcpRequest(value);
  const sampled = value.slice(0, MCP_DEBUG_BATCH_LIMIT).map(describeMcpRequest);
  return {
    shape: "batch",
    count: value.length,
    sampled,
    ...(sampled.length < value.length ? { skipped: value.length - sampled.length } : {}),
  };
}

export type PaseoOpenAIConfig = OpenAiSpeechProviderConfig;
export type PaseoLocalSpeechConfig = LocalSpeechProviderConfig;

export interface PaseoSpeechSttLanguages {
  dictation: string;
  voice: string;
}

export interface PaseoSpeechConfig {
  providers: RequestedSpeechProviders;
  // Where local models live, whether or not a feature currently uses the local provider.
  localModelsDir: string;
  sttLanguages?: PaseoSpeechSttLanguages;
  local?: PaseoLocalSpeechConfig;
}

export type DaemonLifecycleIntent =
  | {
      type: "shutdown";
      clientId: string;
      requestId: string;
      reason: string;
      keepTerminals: boolean;
    }
  | {
      type: "restart";
      clientId: string;
      requestId: string;
      reason: string;
      keepTerminals: boolean;
    }
  | {
      type: "fatal";
      reason: string;
      keepTerminals: false;
    };

export interface PaseoDaemonConfig {
  listen: string;
  paseoHome: string;
  daemonVersion?: string;
  desktopManaged?: boolean;
  worktreesRoot?: string;
  corsAllowedOrigins: string[];
  allowedHosts?: HostnamesConfig;
  hostnames?: HostnamesConfig;
  trustedProxies?: true | string[];
  tools?: ResolvedDaemonToolsConfig;
  mcpEnabled?: boolean;
  mcpInjectIntoAgents?: boolean;
  usageEnabled?: boolean;
  browserToolsEnabled?: boolean;
  git?: {
    maxProcessesPerSecond: number;
    maxProcessConcurrency: number;
  };
  autoArchiveAfterMerge?: boolean;
  enableTerminalAgentHooks?: boolean;
  appendSystemPrompt?: string;
  terminalProfiles?: TerminalProfile[];
  agentProfiles?: AgentProfile[];
  agentTeams?: MutableDaemonConfig["agentTeams"]; // SHASEO(agent-teams)
  skillSelection?: AgentSkillSelection;
  pluginsEnabled?: boolean;
  plugins?: Record<string, PluginSource>;
  pluginRegistries?: PluginRegistries;
  pluginRegistryUrl?: string;
  staticDir: string;
  mcpDebug: boolean;
  isDev?: boolean;
  agentClients: Partial<Record<AgentProvider, AgentClient>>;
  agentStoragePath: string;
  relayEnabled?: boolean;
  relayEnabledMutable?: boolean;
  relayRequireProtectedSecurity?: boolean;
  relayEndpoint?: string;
  relayPublicEndpoint?: string;
  relayUseTls?: boolean;
  relayPublicUseTls?: boolean;
  deprecatedConfigWarnings?: string[];
  webUi?: {
    enabled: boolean;
    distDir: string | null;
  };
  appBaseUrl?: string;
  auth?: DaemonAuthConfig;
  openai?: PaseoOpenAIConfig;
  speech?: PaseoSpeechConfig;
  voiceLlmProvider?: AgentProvider | null;
  voiceLlmProviderExplicit?: boolean;
  voiceLlmModel?: string | null;
  dictationFinalTimeoutMs?: number;
  downloadTokenTtlMs?: number;
  agentProviderSettings?: AgentProviderRuntimeSettingsMap;
  idleRuntimeCleanup?: boolean;
  resumeOnStartup?: boolean;
  resumePrompt?: string;
  providerCatalogRefreshTimeoutMs?: number;
  metadataGeneration?: {
    providers?: Array<{
      provider: string;
      model?: string;
      thinkingOptionId?: string;
    }>;
    instructions?: string;
  };
  providerOverrides?: Record<string, ProviderOverride>;
  log?: PersistedConfig["log"];
  onLifecycleIntent?: (intent: DaemonLifecycleIntent) => void;
  pushNotificationSender?: PushNotificationSender;
  pushNotifications?: PushNotifications;
  managedProcesses?: ManagedProcessRegistry;
  configReload?: {
    env: NodeJS.ProcessEnv;
    cli?: CliConfigOverrides;
    overrideControlledPaths: string[];
    relayEnabledFallback: boolean;
    startupPersisted: PersistedConfig;
  };
}

export interface PaseoDaemon {
  config: PaseoDaemonConfig;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  terminalManager: TerminalManager;
  tunnelManager: TunnelManager;
  scriptRuntimeStore: WorkspaceScriptRuntimeStore;
  browserToolsBroker: BrowserToolsBroker;
  start(): Promise<void>;
  /** Stops the daemon. Terminals keep running for the next daemon only with keepTerminals. */
  stop(options?: { keepTerminals?: boolean }): Promise<void>;
  getListenTarget(): ListenTarget | null;
  getServerId(): string;
}

export interface PaseoDaemonDependencies {
  // SHASEO(paseo-version): versioned compatibility hosts inject the plugin API separately.
  pluginApiVersion?: string;
  builtinPlugins?: BuiltinPluginLoader;
  lazyTerminalWorker?: boolean;
  speechService?: SpeechService;
  getTailscaleNetwork?: () => TailscaleNetwork;
  hubRelationshipRemote?: HubRelationshipRemote;
  hubRelationshipClock?: HubRelationshipClock;
  hubRelationshipRetryPolicy?: HubRelationshipRetryPolicy;
  createHubDaemonId?: () => string;
  serverFeatureOverrides?: {
    daemonStatusRpc?: boolean;
    relayConfig?: boolean;
  };
}

function resolveBuiltinPluginLoader(dependencies: PaseoDaemonDependencies): BuiltinPluginLoader {
  return dependencies.builtinPlugins ?? new BuiltinPluginLoader();
}

function createBootstrapManagedProcessRegistry(
  config: Pick<PaseoDaemonConfig, "paseoHome" | "managedProcesses">,
  logger: Logger,
): ManagedProcessRegistry {
  if (config.managedProcesses) {
    return config.managedProcesses;
  }

  return createManagedProcessRegistry({
    paseoHome: config.paseoHome,
    processTable: createSystemManagedProcessTable(),
    terminateProcess: terminateWithTreeKill,
    logger,
  });
}

async function reconcileManagedProcessLedger(
  managedProcesses: ManagedProcessRegistry,
  logger: Logger,
): Promise<void> {
  const reapResult = await managedProcesses.reapStale();
  if (reapResult.checked > 0 || reapResult.errors.length > 0) {
    logger.info(reapResult, "Managed helper process ledger reconciled");
  }
}

function mountWebUi(app: express.Application, config: PaseoDaemonConfig, logger: Logger): void {
  app.use(
    createWebUiMiddleware({
      enabled: config.webUi?.enabled ?? false,
      distDir: config.webUi?.distDir ?? null,
      label: getHostName(),
      logger,
    }),
  );
}

function resolveExpressTrustProxySetting(config: PaseoDaemonConfig): true | string[] {
  return config.trustedProxies ?? ["loopback"];
}

function createInitialRelayConfig(config: ResolvedDaemonSettings): MutableDaemonConfig["relay"] {
  return {
    enabled: config.relayEnabled ?? true,
    requireProtectedSecurity: config.relayRequireProtectedSecurity ?? true,
  };
}

function createInitialMetadataGenerationConfig(
  config: ResolvedDaemonSettings,
): MutableDaemonConfig["metadataGeneration"] {
  const instructions = config.metadataGeneration?.instructions?.trim();
  return {
    providers: config.metadataGeneration?.providers ?? [],
    ...(instructions ? { instructions } : {}),
  };
}

function resolveReloadEnv(config: PaseoDaemonConfig): NodeJS.ProcessEnv {
  return config.configReload?.env ?? process.env;
}

function isListenOverridden(config: PaseoDaemonConfig): boolean {
  return config.configReload?.overrideControlledPaths.includes("daemon.listen") === true;
}

function createInitialMutableDaemonConfig(config: ResolvedDaemonSettings): MutableDaemonConfig {
  const providers = config.providerOverrides ?? {};
  const tools = resolveDaemonToolsFromConfigOptions({
    tools: config.tools,
    mcpEnabled: config.mcpEnabled,
    mcpInjectIntoAgents: config.mcpInjectIntoAgents,
    browserToolsEnabled: config.browserToolsEnabled,
  });

  const initialConfig: MutableDaemonConfig = {
    relay: createInitialRelayConfig(config),
    tools: {
      enabled: tools.enabled,
      groups: { ...tools.groups },
    },
    // COMPAT(legacyToolsConfig): added in v0.18.2, keep legacy fields synced for older clients.
    mcp: {
      enabled: config.mcpEnabled ?? true,
      injectIntoAgents: tools.enabled,
    },
    ...(config.hostnames !== undefined ? { hostnames: config.hostnames } : {}),
    cors: { allowedOrigins: config.corsAllowedOrigins },
    trustedProxies: config.trustedProxies ?? ["loopback"],
    git: config.git ?? resolveGitProcessPolicy({ env: process.env }),
    app: { baseUrl: config.appBaseUrl ?? SHASEO_APP_BASE_URL /* SHASEO(identity) */ },
    ...(config.providerCatalogRefreshTimeoutMs !== undefined
      ? { catalogRefreshTimeoutMs: config.providerCatalogRefreshTimeoutMs }
      : {}),
    usage: { enabled: config.usageEnabled !== false },
    // COMPAT(legacyToolsConfig): added in v0.18.2, keep legacy field synced for older clients.
    browserTools: { enabled: tools.groups.browser },
    providers,
    metadataGeneration: createInitialMetadataGenerationConfig(config),
    autoArchiveAfterMerge: config.autoArchiveAfterMerge ?? false,
    enableTerminalAgentHooks: config.enableTerminalAgentHooks ?? false,
    idleRuntimeCleanup: config.idleRuntimeCleanup !== false,
    resumeOnStartup: config.resumeOnStartup === true,
    resumePrompt: config.resumePrompt ?? "Resume working.",
    appendSystemPrompt: config.appendSystemPrompt ?? "",
    pluginsEnabled: config.pluginsEnabled ?? false,
    plugins: config.plugins ?? {},
    skills: { selection: config.skillSelection },
  };

  if (config.terminalProfiles !== undefined) {
    initialConfig.terminalProfiles = config.terminalProfiles;
  }

  Object.assign(initialConfig, initialRoster(config.agentProfiles, config.agentTeams)); // SHASEO(agent-teams)

  return initialConfig;
}

export async function createPaseoDaemon(
  config: PaseoDaemonConfig,
  rootLogger: Logger,
  dependencies: PaseoDaemonDependencies = {},
): Promise<PaseoDaemon> {
  applyWindowsNoDefaultCurrentDirectoryInExePath(process.env);
  // Start hardware detection at the beginning of bootstrap so it overlaps with disk/registry init
  // and does not hold up the listener when probes are slow.
  const hostMachineKindReady = primeHostMachineKind();
  configureGitProcessPolicy(config.git ?? resolveGitProcessPolicy({ env: process.env }));
  const logger = rootLogger.child({ module: "bootstrap" });
  for (const warning of config.deprecatedConfigWarnings ?? []) {
    logger.warn(warning);
  }
  // SHASEO(history): keep historical Shaseo timeline files on upgrade, even when this daemon does not use them.
  await mkdir(config.paseoHome, { recursive: true });
  const database = openDaemonDatabase({
    path: path.join(config.paseoHome, "paseo.db"),
    modules: [timelineSchema, agentMessageQueueSchema],
    logger: rootLogger.child({ module: "database" }),
  });
  const timeline = createStoredAgentTimeline(database);
  const agentMessageQueueStore = createSqliteAgentMessageQueueStore(database);
  try {
    return await assemblePaseoDaemon({
      config,
      logger,
      dependencies,
      hostMachineKindReady,
      database,
      timeline,
      agentMessageQueueStore,
    });
  } catch (error) {
    await timeline.close();
    database.close();
    throw error;
  }
}

/** What `createPaseoDaemon` opens before assembling the daemon around it. */
interface PaseoDaemonAssembly {
  config: PaseoDaemonConfig;
  logger: Logger;
  dependencies: PaseoDaemonDependencies;
  hostMachineKindReady: Promise<HostMachineKind | null>;
  database: DaemonDatabase;
  timeline: AgentTimeline;
  agentMessageQueueStore: AgentMessageQueueStore;
}

async function assemblePaseoDaemon({
  config,
  logger,
  dependencies,
  hostMachineKindReady,
  database,
  timeline,
  agentMessageQueueStore,
}: PaseoDaemonAssembly): Promise<PaseoDaemon> {
  const bootstrapStart = performance.now();
  const elapsed = () => `${(performance.now() - bootstrapStart).toFixed(0)}ms`;
  const daemonVersion = config.daemonVersion ?? resolveDaemonVersion(import.meta.url);
  const initialMutableConfig = createInitialMutableDaemonConfig(config);
  // FORK(speech-off): Paseo's speech service as shipped; Shaseo's speech host is not composed.
  const speechService =
    dependencies.speechService ??
    createSpeechService({
      logger,
      openaiConfig: config.openai,
      speechConfig: config.speech,
    });
  logger.info({ elapsed: elapsed() }, "Speech service created");
  const daemonConfigStore = new DaemonConfigStore(config.paseoHome, initialMutableConfig, logger, {
    relayEnabledMutable: config.relayEnabledMutable ?? true,
    startupPersisted: config.configReload?.startupPersisted,
    speech: createSpeechSettingsOwner({
      paseoHome: config.paseoHome,
      env: resolveReloadEnv(config),
      speechService,
    }),
    reloadSource: {
      resolve: (persisted) => {
        const reloaded = resolveReloadableConfig(persisted, {
          env: resolveReloadEnv(config),
          cli: config.configReload?.cli,
          relayEnabledFallback: config.configReload?.relayEnabledFallback,
        });
        return {
          mutable: createInitialMutableDaemonConfig(reloaded),
          listen: config.configReload
            ? resolveListenAddress(resolveReloadEnv(config), config.configReload.cli, persisted)
            : persisted.daemon?.listen,
          overrideControlledPaths: reloaded.overrideControlledPaths,
        };
      },
    },
  });
  const orchestrationSkills = createOrchestrationSkills(daemonConfigStore);
  void orchestrationSkills.autoUpdate().catch((error) => {
    logger.error({ err: error }, "Failed to maintain orchestration skills at startup");
  });
  const browserToolsPolicy = new DaemonConfigBrowserToolsPolicy(daemonConfigStore);
  const browserAdmissions = new BrowserAdmissions({
    previewTarget: async (input) => shaseoPreview?.navigationTarget(input) ?? null,
    lookup: (hostname) => lookupBrowserDestination(hostname, { all: true }),
  }); // SHASEO(browser-admission): inert until a browser command.
  const browserToolsBroker = new BrowserToolsBroker({
    shaseoAdmission: (input, next) => browserAdmissions.execute(input, next),
    shaseoNewTabHostId: () => (shaseoHostBrowser ? SHASEO_BROWSER_HOST_ID : undefined), // SHASEO(browser-host): stable daemon host, independent of desktop connection order.
  }); // SHASEO(browser-admission)
  const tunnelManager = new TunnelManager({ logger });
  // SHASEO(paseo-version): plugins target the Paseo API, so the plugin host reports
  // the Paseo base release instead of Shaseo's version.
  const shaseoActivity = new ActivityStore(config.paseoHome, logger); // SHASEO(activity): load only on an event or explicit view.
  const shaseoBrain = new BrainDaemonService(config.paseoHome); // SHASEO(brain-host): inert until demand/action or saved startup intent.
  let shaseoKanban: KanbanDaemonService | null = null; // SHASEO(kanban): bound after registry/server identity creation, before plugins start.
  let shaseoFileHistory: ReturnType<typeof fileHistoryHost> | null = null; // SHASEO(file-history)
  let shaseoWorkspaceLifecycle: ReturnType<typeof createShaseoWorkspaceLifecycle> | null = null; // SHASEO(workspace-lifecycle)
  let shaseoWorkspaceGit: WorkspaceGitHost | null = null; // SHASEO(git-fetch): same canonical workspace/Git owners.
  let shaseoIntegrations: ReturnType<typeof createHostIntegrations> | null = null; // SHASEO(integration)
  let shaseoContext: ContextManagementService | null = null; // SHASEO(context-management): composed after AgentManager.
  let shaseoBrowserHistory: BrowserHistoryHost | null = null; // SHASEO(browser-history): no startup reads or writes.
  let shaseoPreview: PreviewHost | null = null; // SHASEO(preview): inert until an explicit scoped request.
  let previewManager: PreviewManager | null = null; // SHASEO(preview): owns only children it creates.
  let shaseoHostBrowser: ReturnType<typeof createNativeHostBrowser> | null = null; // SHASEO(browser-host): composition never launches Chromium.
  let shaseoKnowledge: KnowledgeDaemonService | null = null; // SHASEO(knowledge)
  let shaseoArtifacts: ArtifactDaemonService | null = null; // SHASEO(artifacts): inert until scoped demand.
  let shaseoViews: ArchitecturalViewsService | null = null; // SHASEO(architectural-views): no startup content reads, watchers or renderer processes.
  let shaseoWorkflows: ReturnType<typeof createWorkflowComposition> | null = null; // SHASEO(workflows)
  let shaseoSchedules: ReturnType<typeof createScheduleApi> | null = null; // SHASEO(schedules)
  const shaseoTerminal = new TerminalHost(
    config.paseoHome,
    () => serverId,
    () => terminalManager,
  ); // SHASEO(terminal): inert until an explicit settings/action request.
  // FORK(speech-off): Shaseo's speech host is not composed in the fork, so its built-in stays
  // unavailable and clients hide Shaseo speech surfaces.
  const shaseoSpeech = null as {
    invoke(method: string, input: unknown, clientId?: string): Promise<unknown> | undefined;
    releaseClient(clientId: string): void;
    close(): void;
  } | null;
  const shaseoEditor = new EditorHost(config.paseoHome, () => serverId, logger); // SHASEO(editor): no reads or server launches during construction.
  const shaseoTerminalEditor = new TerminalEditorHost(
    () => serverId,
    () => terminalManager,
    () => workspaceRegistry,
  ); // SHASEO(editor): reuse Paseo PTYs and active workspace identity.
  // SHASEO(feature-host): one registry of shared built-in owners; no dispatch growth in Paseo's session path.
  const shaseoRoutes: Readonly<Record<string, ShaseoBuiltinRoute>> = {
    [activityPluginId]: (method, input) => shaseoActivity.invoke(method, input), // SHASEO(activity)
    "shaseo-observed-subagents": (method, input) =>
      stopObservedSubagent(agentManager, method, input), // SHASEO(observed-subagents)
    "shaseo-workflows": (method, input) => shaseoWorkflows?.invoke(method, input), // SHASEO(workflows)
    "shaseo-suggested-tasks": (method, input) =>
      dispatchSuggestion({ agentManager, agentStorage, createAgent, logger }, method, input), // SHASEO(suggested-tasks)
    "shaseo-schedules": (method, input) => shaseoSchedules?.invoke(method, input), // SHASEO(schedules)
    "shaseo-editor": (method, input, clientId) =>
      shaseoTerminalEditor.invoke(method, input) ?? shaseoEditor.invoke(method, input, clientId), // SHASEO(editor)
    "shaseo-terminal": (method, input) => shaseoTerminal.invoke(method, input),
    "shaseo-workspace-git": (method, input) =>
      shaseoFileHistory?.(method, input) ??
      shaseoWorkspaceLifecycle?.invoke(method, input) ??
      shaseoWorkspaceGit?.invoke(method, input), // SHASEO(workspace-lifecycle, git-fetch)
    "shaseo-speech": (method, input, clientId) => shaseoSpeech?.invoke(method, input, clientId),
    "shaseo-artifacts": (method, input) => shaseoArtifacts?.invoke(method, input),
    "shaseo-architectural-views": (method, input, clientId) =>
      shaseoViews?.invoke(method, input, clientId), // SHASEO(architectural-views)
    "shaseo-brain": (method, input, clientId) => shaseoBrain.invoke(method, input, clientId),
    "shaseo-browser": (method, input, _clientId, source) =>
      shaseoBrowserHistory?.invoke(method, input) ??
      shaseoPreview?.invoke(method, input) ??
      shaseoHostBrowser?.invoke(method, input, source),
    "shaseo-kanban": (method, input, clientId) => shaseoKanban?.invoke(method, input, clientId),
    "shaseo-integrations": (method, input) => shaseoIntegrations?.rpc.invoke(method, input),
    "shaseo-project-knowledge": (method, input, clientId) =>
      shaseoContext?.invoke(method, input) ?? shaseoKnowledge?.invoke(method, input, clientId),
  };
  // SHASEO(feature-host): these routes have no optional runtime dependency.
  const permanentShaseoRoutes = new Set([
    activityPluginId, // SHASEO(activity)
    "shaseo-editor",
    "shaseo-terminal",
    "shaseo-brain",
    "shaseo-observed-subagents",
    "shaseo-suggested-tasks",
  ]);
  const pluginRuntime: PluginService = new PluginService(
    logger,
    daemonConfigStore,
    dependencies.pluginApiVersion ?? SHASEO_PASEO_BASE_VERSION,
    {
      tunnelManager,
      usageAgents: {
        hasAgent: (id) => agentManager.getAgent(id) !== null,
        usageSession: (id) => agentManager.usageSession(id),
        providerEnvironments: () => providerSnapshotManager.listProviderEnvironments(),
        resolveLaunch: (provider) => providerSnapshotManager.resolveUsageLaunch(provider),
        isProviderActive: (provider, options) =>
          providerSnapshotManager.isProviderActiveForUsage(provider, options),
      },
      managedSources: new ManagedPluginSources(config.paseoHome, {
        registries: config.pluginRegistries,
        defaultUrl: config.pluginRegistryUrl,
      }),
      builtinPlugins: resolveBuiltinPluginLoader(dependencies),
      settingsDirectory: path.join(config.paseoHome, "plugin-settings"),
      onRequiredPluginFailure: ({ pluginId, reason }) => {
        const message = `Required plugin "${pluginId}" stopped unexpectedly (${reason}). Stopping daemon to fail closed. Fix the plugin, or clear the required flag with "shaseo plugin unrequire ${pluginId} --offline" or in config.json.`;
        logger.fatal({ pluginId, reason }, message);
        if (config.onLifecycleIntent) {
          config.onLifecycleIntent({
            type: "fatal",
            reason: message,
            keepTerminals: false,
          });
          return;
        }
        void stop({ keepTerminals: false }).catch((stopError) => {
          logger.error({ err: stopError }, "Failed to stop daemon after required plugin failure");
        });
      },
      // SHASEO(feature-host): existing authenticated plugin RPC, unchanged relay framing.
      shaseoRpc: {
        has: (pluginId) =>
          (pluginId === "shaseo-workflows" && shaseoWorkflows !== null) || // SHASEO(workflows)
          (pluginId === "shaseo-schedules" && shaseoSchedules !== null) || // SHASEO(schedules)
          permanentShaseoRoutes.has(pluginId) || // SHASEO(feature-host)
          (pluginId === "shaseo-workspace-git" && shaseoWorkspaceGit !== null) || // SHASEO(git-fetch)
          (pluginId === "shaseo-speech" && shaseoSpeech !== null) || // SHASEO(speech)
          documentBuiltinAvailable(pluginId, shaseoArtifacts, shaseoViews) || // SHASEO(architectural-views): no renderer assets, no capability.
          (pluginId === "shaseo-browser" && shaseoBrowserHistory !== null) || // SHASEO(browser-history)
          (pluginId === "shaseo-kanban" && shaseoKanban !== null) ||
          (pluginId === "shaseo-integrations" && shaseoIntegrations !== null) ||
          (pluginId === "shaseo-project-knowledge" && shaseoKnowledge !== null), // SHASEO(knowledge)
        invoke: (pluginId, method, input, clientId, source) =>
          invokeShaseoBuiltin(shaseoRoutes, pluginId, method, input, clientId, source), // SHASEO(feature-host)
        releaseClient: (clientId) => {
          void shaseoEditor
            .releaseClient(clientId)
            .catch((error) => logger.warn({ err: error }, "Editor client cleanup failed")); // SHASEO(editor)
          shaseoSpeech?.releaseClient(clientId); // SHASEO(speech)
          shaseoBrain.releaseClient(clientId);
          void shaseoViews
            ?.releaseClient(clientId)
            .catch((error) => logger.warn({ err: error }, "View observation cleanup failed")); // SHASEO(architectural-views)
          shaseoKanban?.releaseClient(clientId); // SHASEO(kanban): stop polling after paired-session teardown.
          void shaseoKnowledge
            ?.releaseClient(clientId)
            .catch((error) => logger.warn({ err: error }, "Knowledge observation cleanup failed")); // SHASEO(knowledge)
        },
      },
    },
  );

  const serverId = getOrCreateServerId(config.paseoHome, { logger });
  shaseoIntegrations = createHostIntegrations(
    config.paseoHome,
    serverId,
    {
      exists: async (id) => (await projectRegistry.get(id)) !== null,
      forCwd: async (cwd) => {
        if (!workspaceRegistry) throw new Error("The owning workspace registry is unavailable.");
        return bitbucketProjectForCwd(
          cwd,
          await workspaceRegistry.listAll(),
          await projectRegistry.list(),
        );
      },
    },
    () => {
      const mcp = daemonConfigStore.get().mcp;
      const enabled = mcp.enabled !== false && mcp.injectIntoAgents !== false;
      return Object.entries(
        providerSnapshotManager.getAgentManagerProviderState().providerDefinitions,
      ).flatMap(([id, definition]) => {
        if (!definition) return [];
        const available =
          enabled &&
          definition.enabled &&
          resolvePaseoToolPolicy(id, daemonConfigStore.get().providers)?.enabled !== false;
        return [
          {
            id,
            label: providerSnapshotManager.getProviderLabel(id),
            available,
            reason: available
              ? null
              : "Enable this provider and its Shaseo tools to use Connectors.",
          },
        ];
      });
    },
  ); // SHASEO(integration): closures remain inert until the registries exist; no keyring access or migration at startup. // SHASEO(bitbucket,connectors)
  const daemonKeyPair = await loadOrCreateDaemonKeyPair(config.paseoHome, logger);
  const managedProcesses = createBootstrapManagedProcessRegistry(config, logger);
  // Reconcile the helper-process ledger in the background so it never blocks the
  // daemon from coming up; terminating a live leftover can take a few seconds.
  // Best-effort, so a failure is logged here rather than crashing startup.
  void reconcileManagedProcessLedger(managedProcesses, logger).catch((error) => {
    logger.warn({ err: error }, "Failed to reconcile managed helper process ledger");
  });
  let relayRuntime: RelayRuntime | null = null;

  const staticDir = config.staticDir;
  const downloadTokenTtlMs = config.downloadTokenTtlMs ?? 60000;

  const downloadTokenStore = new DownloadTokenStore({
    ttlMs: downloadTokenTtlMs,
  });

  // Per-agent capability tokens authenticating local agent processes to the
  // Agent MCP endpoint (/mcp/agents). Random 256-bit tokens kept strictly in
  // memory and revoked on close, archive, delete, or daemon shutdown.
  const agentMcpTokens = new AgentMcpTokenRegistry();

  const listenTarget = parseListenString(splitListen(config.listen)[0]);

  const app = express();
  app.set("trust proxy", resolveExpressTrustProxySetting(config));
  daemonConfigStore.onFieldChange("trustedProxies", (value) => {
    app.set("trust proxy", value ?? ["loopback"]);
  });
  let boundListenTarget: ListenTarget | null = null;
  let loopbackAgentEndpoint: LoopbackAgentEndpoint | null = null;
  let workspaceRegistry: FileBackedWorkspaceRegistry | null = null;
  const terminalManager = withTerminalCreateHook(
    await startWorkerTerminalManager({
      paseoHome: config.paseoHome,
      paseoVersion: daemonVersion,
      logger,
      getTerminalActivityUrl: () => loopbackAgentEndpoint?.getTerminalActivityUrl() ?? null,
      eagerLaunch: !dependencies.lazyTerminalWorker,
      getShaseoPreferences: () => shaseoTerminal.store.read().preferences, // SHASEO(terminal): snapshot only when creating a new PTY.
    }),
    pluginRuntime,
  );
  applyTerminalAgentHookSetting({ store: daemonConfigStore, logger });

  const scriptRuntimeStore = new WorkspaceScriptRuntimeStore();
  const workspaceSetupRuntime = new WorkspaceSetupRuntime();
  const workspaceArchiveOperations = new WorkspaceArchiveOperations();
  let configuredHostnames = config.hostnames ?? config.allowedHosts;
  let appBaseUrl = config.appBaseUrl ?? SHASEO_APP_BASE_URL /* SHASEO(identity) */;
  daemonConfigStore.onFieldChange("hostnames", (value) => {
    configuredHostnames = value as HostnamesConfig | undefined;
  });
  daemonConfigStore.onFieldChange("app.baseUrl", (value) => {
    appBaseUrl = typeof value === "string" ? value : SHASEO_APP_BASE_URL /* SHASEO(identity) */;
  });
  let wsServer: VoiceAssistantWebSocketServer | null = null;
  let scriptHealthMonitor!: ScriptHealthMonitor;
  const emitScriptStatus = createScriptStatusEmitter({
    sessions: () =>
      wsServer?.listSessions().map((session) => ({
        emit: (message) => session.emitServerMessage(message),
      })) ?? [],
    runtimeStore: scriptRuntimeStore,
    tunnelManager,
    resolveWorkspaceDirectory: async (workspaceId) =>
      (await workspaceRegistry?.get(workspaceId))?.cwd ?? null,
    resolveHealth: (workspaceId, scriptName) =>
      scriptHealthMonitor.getHealthForScript(workspaceId, scriptName),
    logger,
  });
  scriptHealthMonitor = new ScriptHealthMonitor({
    runtimeStore: scriptRuntimeStore,
    onChange: emitScriptStatus,
  });
  const unsubscribeServiceTunnelStatus = tunnelManager.subscribe((event) => {
    if (event.type !== "exposure.changed") return;
    const parsed = parseServiceTunnelExposureId(event.exposure.id);
    if (parsed) {
      void emitScriptStatus(parsed.workspaceId);
    }
  });

  // Host allowlist / DNS rebinding protection (vite-like semantics).
  // Validate the accepted connection so extra TCP listeners also enforce the allowlist.
  app.use((req, res, next) => {
    if (req.socket.localPort !== undefined) {
      const hostHeader = typeof req.headers.host === "string" ? req.headers.host : undefined;
      if (!isHostnameAllowed(hostHeader, configuredHostnames)) {
        res.status(403).json({ error: "Invalid Host header" });
        return;
      }
    }
    next();
  });

  // FORK(shaseo-connectors): after Host validation, before static routes and URL logging.
  app.get("/integrations/google/callback", (req, res) => {
    shaseoIntegrations!.connectors.googleCallback(req, res);
  });
  // CORS - allow same-origin + configured origins
  const fixedAllowedOrigins = [
    // Packaged desktop renderers use the custom shaseo:// protocol scheme.
    `${SHASEO_URL_SCHEME}://app`, // SHASEO(identity)
    // For TCP, add localhost variants
    ...(listenTarget.type === "tcp"
      ? [
          `http://${listenTarget.host}:${listenTarget.port}`,
          `http://localhost:${listenTarget.port}`,
          `http://127.0.0.1:${listenTarget.port}`,
        ]
      : []),
  ];
  const allowedOrigins = new Set([...config.corsAllowedOrigins, ...fixedAllowedOrigins]);
  daemonConfigStore.onFieldChange("cors.allowedOrigins", (value) => {
    allowedOrigins.clear();
    for (const origin of [...((value as string[] | undefined) ?? []), ...fixedAllowedOrigins]) {
      allowedOrigins.add(origin);
    }
  });

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isDaemonOriginAllowed(origin, req.headers.host ?? null, allowedOrigins)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Credentials", "true");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  const handleTerminalActivityRequest = createTerminalActivityRouteHandler(terminalManager);

  // Local, harmless, and token-gated; deliberately skips daemon auth.
  app.post("/api/terminal-activity", express.json(), handleTerminalActivityRequest);

  // Serve the bundled browser web UI when enabled. Mounted after host/CORS
  // handling, but before daemon bearer auth, so static app files load without
  // the daemon password while API/WebSocket calls remain protected.
  mountWebUi(app, config, logger);

  let localCredential: string | null = null;
  const passwordStore =
    config.auth?.passwordStore ??
    new DaemonPasswordStore({
      initialHash: config.auth?.password,
      managedByEnv: config.auth?.managedByEnv === true,
      persistHash: (hash) => daemonConfigStore.persistAuthPasswordHash(hash),
    });
  daemonConfigStore.attachPasswordOwner(passwordStore);
  const daemonAuth: DaemonAuthConfig = {
    getPasswordHash: () => passwordStore.getPasswordHash(),
    verifyPassword: (token) => passwordStore.verify(token),
    localCredential: () => localCredential,
    managedByEnv: passwordStore.getStatus().managedByEnv,
    passwordStore,
  };
  app.use(
    createRequireBearerMiddleware(daemonAuth, (context) => {
      logger.warn(context, "Rejected HTTP request with invalid daemon password");
    }),
  );

  app.use(express.json());

  // Serve static files from public directory
  app.use("/public", express.static(staticDir));

  // Health check endpoint
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  app.get("/api/status", (_req, res) => {
    const machineKind = getCachedHostMachineKind();
    const passwordStatus = passwordStore.getStatus();
    res.json({
      status: "server_info",
      serverId,
      hostname: getHostName(),
      version: daemonVersion,
      ...(machineKind ? { machineKind } : {}),
      listen: formatListenTarget(boundListenTarget ?? listenTarget),
      passwordConfigured: passwordStatus.configured,
      passwordManagedByEnv: passwordStatus.managedByEnv,
    });
  });

  const handleFileDownload = async (req: express.Request, res: express.Response): Promise<void> => {
    const token =
      typeof req.query.token === "string" && req.query.token.trim().length > 0
        ? req.query.token.trim()
        : null;

    if (!token) {
      res.status(400).json({ error: "Missing download token" });
      return;
    }

    const entry = downloadTokenStore.consumeToken(token);
    if (!entry) {
      res.status(403).json({ error: "Invalid or expired token" });
      return;
    }

    let fileHandle: Awaited<ReturnType<typeof open>> | null = null;
    try {
      fileHandle = await open(entry.absolutePath, DOWNLOAD_OPEN_FLAGS);
      const fileStats = await fileHandle.stat();
      if (res.destroyed) {
        return;
      }
      if (!fileStats.isFile()) {
        res.status(404).json({ error: "File not found" });
        return;
      }

      res.setHeader("Content-Type", entry.mimeType);
      res.setHeader("Content-Disposition", formatAttachmentContentDisposition(entry.fileName));
      res.setHeader("Content-Length", fileStats.size.toString());

      const stream = fileHandle.createReadStream();
      fileHandle = null;
      res.once("close", () => stream.destroy());
      stream.on("error", (err) => {
        logger.error({ err }, "Failed to stream download");
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to read file" });
        } else {
          res.end();
        }
      });
      stream.pipe(res);
    } catch (err) {
      logger.error({ err }, "Failed to download file");
      if (!res.headersSent) {
        res.status(404).json({ error: "File not found" });
      }
    } finally {
      await fileHandle?.close().catch(() => undefined);
    }
  };

  app.get("/api/files/download", (req, res) => {
    void handleFileDownload(req, res);
  });

  const httpServer = createHTTPServer(app);
  const listeners = createDaemonListeners({
    http: httpServer,
    listen: config.listen,
    overridden: isListenOverridden(config),
    getMain: () => boundListenTarget,
    getTailscaleNetwork: dependencies.getTailscaleNetwork,
  });
  daemonConfigStore.attachListeners(listeners);

  const agentStorage = new AgentStorage(config.agentStoragePath, logger);
  const projectRegistry = new FileBackedProjectRegistry(
    path.join(config.paseoHome, "projects", "projects.json"),
    logger,
  );
  workspaceRegistry = new FileBackedWorkspaceRegistry(
    path.join(config.paseoHome, "projects", "workspaces.json"),
    logger,
  );
  const workspaceLabelService = createWorkspaceLabelService({
    paseoHome: config.paseoHome,
    workspaceRegistry,
  });
  const github = createGitHubService();
  shaseoBrowserHistory = new BrowserHistoryHost({
    home: config.paseoHome,
    hostId: serverId,
    workspaces: workspaceRegistry,
  }); // SHASEO(browser-history): inert until an authenticated workspace request.
  previewManager = new PreviewManager(
    createPreviewProcessPorts(previewProtectedPorts(listenTarget)),
  ); // SHASEO(preview): construction never starts a child or probes a port.
  shaseoPreview = new PreviewHost({
    hostId: serverId,
    manager: previewManager,
    workspaces: workspaceRegistry,
    broker: browserToolsBroker,
  }); // SHASEO(preview)
  shaseoHostBrowser = createNativeHostBrowser({
    home: config.paseoHome,
    hostId: serverId,
    broker: browserToolsBroker,
    workspaces: workspaceRegistry,
    reportError: (error) => logger.error({ err: error }, "Host Browser runtime failed"),
  }); // SHASEO(browser-host): profile/process resources remain lazy until explicit page creation.
  shaseoHostBrowser.register(); // SHASEO(browser-host)
  const knowledgeGeneration = createKnowledgeGenerationSource(); // SHASEO(knowledge): inert until AgentManager composition below.
  // SHASEO(artifacts,schedules): both utility formats share provider selection without sharing sessions.
  const resolveRole = roleResolver(
    () => daemonConfigStore.get(),
    (provider, cwd) => providerSnapshotManager.getProvider({ provider, cwd, wait: true }),
  ); // SHASEO(role-pickers)
  const artifactCompletion = (): ArtifactCompletionPorts => ({
    resolveRole,
    profileBrief: (id, cwd) => profileMemory.previewBrief(id, cwd), // SHASEO(profile-memory): only explicitly Profile-bound generation reads lessons.
    providers: providerSnapshotManager,
    candidates: (cwd) =>
      resolveStructuredGenerationProviders({
        cwd,
        providerSnapshotManager,
        daemonConfig: metadataRoster(daemonConfigStore.get()),
      }),
  });
  shaseoArtifacts = new ArtifactDaemonService({
    onCreated: () => shaseoActivity.increment("artifactsCreated"),
    hostId: serverId,
    home: config.paseoHome,
    metadata: projectRegistry.shaseoMetadata,
    workspaces: workspaceRegistry,
    projects: () => projectRegistry!.list(),
    reportGenerationError: (error) => logger.error({ err: error }, "Artifact generation failed"), // SHASEO(artifacts): provider errors stay in host diagnostics, never RPC responses.
    generation: (request) => createArtifactGeneration(artifactCompletion())(request),
    schedules: { inspect: (id) => scheduleService.inspect(id) }, // SHASEO(artifacts): provenance reads the owning scheduler, never prompt-derived labels alone.
    workflows: createWorkflowArtifactPort(
      () => shaseoWorkflows?.service.host ?? null,
      () => shaseoWorkflows?.service.library ?? null,
    ), // SHASEO(workflows): lazy cross-feature adapter.
  }); // SHASEO(artifacts): one cancellable owner, no startup work or Context isolation changes.
  shaseoKnowledge = new KnowledgeDaemonService({
    hostId: serverId,
    home: config.paseoHome,
    metadata: projectRegistry.shaseoMetadata,
    workspaces: workspaceRegistry,
    generation: knowledgeGeneration.forSelection, // SHASEO(knowledge): no launch during startup/read.
  }); // SHASEO(knowledge): scoped demand, no startup file writes.
  shaseoViews = new ArchitecturalViewsService({
    hostId: serverId,
    home: config.paseoHome,
    knowledge: shaseoKnowledge,
    metadata: projectRegistry.shaseoMetadata,
    report: (error) => logger.warn({ err: error }, "Architectural View operation diagnostic"),
  }); // SHASEO(architectural-views): same canonical Knowledge/project allocation.
  shaseoKanban = new KanbanDaemonService({
    hostId: serverId,
    metadata: projectRegistry.shaseoMetadata,
    github: github.projectBoards,
    writes: github.projectBoardWrites, // SHASEO(kanban): provider effects share the normal CLI policy.
    atlassian: shaseoIntegrations.atlassian, // SHASEO(kanban): reuse shared host authorization.
    operationDirectory: path.join(config.paseoHome, "kanban", "operations"), // SHASEO(kanban): durable write admission belongs to this isolated daemon home.
  }); // SHASEO(kanban)
  const shaseoGitFetchSettings = new GitFetchSettingsStore(config.paseoHome); // SHASEO(git-fetch)
  const forgeResolver = createForgeResolver({
    createService: (forge) =>
      forge === "github"
        ? github
        : forge === "bitbucket-cloud"
          ? shaseoIntegrations.bitbucket // SHASEO(bitbucket): reuse private owning-host credentials.
          : createForgeService(forge),
  });
  const workspaceGitService = new WorkspaceGitServiceImpl({
    logger,
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    shaseoFetchPolicy: initialGitFetchPolicy(shaseoGitFetchSettings, () =>
      logger.warn(
        "Git fetch settings are unreadable; automatic fetch stays disabled until they can be read.",
      ),
    ), // SHASEO(git-fetch): never activate an unreadable old opt-out.
    deps: {
      forgeResolver,
    },
  });
  shaseoWorkspaceGit = new WorkspaceGitHost({
    store: shaseoGitFetchSettings,
    hostId: serverId,
    workspace: (id) => workspaceRegistry.get(id),
    // SHASEO(git-fetch): the cadence preference is stored; Paseo 0.18's scheduler owns the timing.
    policy: () => {},
    fetch: (cwd) => workspaceGitService.fetchWorkspace(cwd),
    setBase: async (cwd, input) => {
      // SHASEO(diff-base): reuse the existing snapshot owner and push subscriptions.
      const { setComparisonBaseAndRefresh } =
        await import("./shaseo/workspace-git/comparison-base.js");
      return setComparisonBaseAndRefresh(cwd, input, workspaceGitService);
    },
  }); // SHASEO(git-fetch): composition performs no Git command or settings write.
  const workspaceRuntimeStore = createWorkspaceRuntimeStore();
  workspaceGitService.onSnapshotUpdated((snapshot) => workspaceRuntimeStore.set(snapshot));
  workspaceRegistry.subscribeToMutations(async (mutation) => {
    if (mutation.kind === "remove" && mutation.workspace) {
      const cwd = path.resolve(mutation.workspace.cwd);
      const workspaces = await workspaceRegistry.listActive();
      const hasActiveWorkspace = workspaces.some(
        (workspace) => !workspace.archivedAt && path.resolve(workspace.cwd) === cwd,
      );
      if (!hasActiveWorkspace) workspaceRuntimeStore.remove(cwd);
    }
    if (mutation.kind === "archive" && mutation.workspace) {
      pluginRuntime.emit("workspace.archive.after", {
        workspace: describeHookWorkspace(mutation.workspace),
      });
    }
  });
  const workspaceProvisioning = createWorkspaceProvisioningService({
    unarchiveWorkspaceAgents: (request) =>
      unarchiveWorkspaceAgents({
        ...request,
        agentStorage,
        unarchiveAgent: (id) => unarchiveAgentState(agentStorage, agentManager, id),
        sessionLogger: logger,
      }),
    lifecycle: pluginRuntime,
    serverId,
    projectRegistry,
    workspaceRegistry,
    workspaceGitService,
    isDirectory: async (target) => (await stat(target).catch(() => null))?.isDirectory() ?? false,
    logger,
  });
  const agentProviderRuntime = await createAgentProviderRuntime({
    paseoHome: config.paseoHome,
    logger,
    snapshotManager: {
      refreshTimeoutMs: config.providerCatalogRefreshTimeoutMs,
      runtimeSettings: config.agentProviderSettings,
      providerOverrides: config.providerOverrides,
      workspaceGitService,
      managedProcesses,
      isDev: config.isDev === true,
      extraClients: config.agentClients,
      backgroundRefresh: { intervalMs: PROVIDER_BACKGROUND_REFRESH_INTERVAL_MS },
    },
  });
  const providerSnapshotManager = agentProviderRuntime.snapshotManager;
  daemonConfigStore.onFieldChange("catalogRefreshTimeoutMs", (value) => {
    providerSnapshotManager.setRefreshTimeoutMs(typeof value === "number" ? value : undefined);
  });
  daemonConfigStore.onFieldChange("git.maxProcessesPerSecond", () => {
    const git = daemonConfigStore.get().git;
    if (git) configureGitProcessPolicy(git);
  });
  daemonConfigStore.onFieldChange("git.maxProcessConcurrency", () => {
    const git = daemonConfigStore.get().git;
    if (git) configureGitProcessPolicy(git);
  });
  const hasActiveVoiceTools = (agentId: string): boolean =>
    wsServer?.resolveVoiceCallerContext(agentId)?.enableVoiceTools === true;
  const initialAgentManagerState = providerSnapshotManager.getAgentManagerProviderState();
  // FORK(chat-share): read-only live chat shares; the relay offer is bound with the websocket server.
  const shaseoChatShares = await ChatShareService.open({ paseoHome: config.paseoHome, logger });
  // SHASEO(chat-search): one index per host, started only by a real capture or query.
  const shaseoChatSearch = new ChatSearchService({
    offlineHistory: createOfflineHistoryReader(agentStorage), // SHASEO(chat-search): bounded native reads on explicit search.
    home: config.paseoHome,
    logger,
    snapshot: (id): Promise<import("./shaseo/history/search/service.js").SearchTimeline | null> =>
      agentManager.getSearchTimeline(id),
    list: () =>
      listSearchChats({
        storage: agentStorage,
        workspaces: workspaceRegistry,
        projects: projectRegistry,
      }),
  });
  const profileMemory = new ProfileMemoryService({
    store: new ProfileMemoryStore(path.join(config.paseoHome, "profile-memory"), logger),
    logger,
    readAgentProfiles: () => daemonConfigStore.get().agentProfiles ?? [],
    resolveProjectRoot: (cwd) => workspaceGitService.resolveRepoRoot(cwd),
  });
  const agentManager = new AgentManager({
    pluginLifecycle: pluginRuntime,
    pluginSessions: pluginRuntime,
    clients: initialAgentManagerState.clients,
    providerDefinitions: initialAgentManagerState.providerDefinitions,
    registry: agentStorage,
    shaseoChatSearch, // SHASEO(chat-search)
    shaseoChatShares, // FORK(chat-share)
    shaseoActivity, // SHASEO(activity)
    readProfileCatalog: (provider, cwd) =>
      providerSnapshotManager.getProvider({ provider, cwd, wait: true }), // SHASEO(agent-teams)
    profileMemory, // SHASEO(profile-memory)
    readProfileRoster: () => daemonConfigStore.get(), // SHASEO(agent-teams)
    timeline,
    appendSystemPrompt: config.appendSystemPrompt,
    shaseoKnowledgePrompt: shaseoKnowledge.sessionPrompt.bind(shaseoKnowledge), // SHASEO(knowledge): registry-bound, inert until an interactive session opens.
    onWorkspaceStateMayHaveChanged: ({ cwd }) => {
      workspaceGitService.onWorkspaceStateMayHaveChanged(cwd);
    },
    mcpTokenRegistry: agentMcpTokens,
    hasActiveVoiceTools,
    resolvePaseoToolPolicy: (provider) =>
      resolvePaseoToolPolicy(provider, daemonConfigStore.get().providers),
    resolveWorkspaceProjectResourceApproval: async (workspaceId, cwd) => {
      const workspace = await workspaceRegistry.get(workspaceId);
      return (
        workspace !== null &&
        workspace.archivedAt === null &&
        workspace.untrustedSource === undefined &&
        createRealpathAwarePathMatcher(workspace.cwd)(cwd)
      );
    },
    logger,
  });
  shaseoViews.setAuthoring(
    createViewAuthoring({
      host: shaseoViews,
      agents: agentManager,
      storage: agentStorage,
      providers: providerSnapshotManager,
      workspaces: workspaceRegistry,
      logger,
      policy: createRetainedToolPolicy("knowledge", config.paseoHome, () =>
        daemonConfigStore.get(),
      ),
    }),
  ); // SHASEO(architectural-views): caller-selected normal provider and permissions.
  shaseoContext = new ContextManagementService({
    hasDirtyFile: (file) => shaseoEditor.hasDirtyFile(file), // SHASEO(refine)
    profileBrief: (id, cwd) => profileMemory.previewBrief(id, cwd), // SHASEO(profile-memory)
    hostId: serverId,
    home: config.paseoHome,
    workspaces: workspaceRegistry,
    agents: contextAgents(agentManager, agentStorage), // SHASEO(context-management): sanitized live/persisted projection, never resumes sessions.
    nativeInspection: nativeContextInspector({
      providers: () => daemonConfigStore.get().providers ?? {},
      sessionEnvironment: (id) => agentManager.usageSession(id)?.env,
    }), // SHASEO(context-management): no provider launch; only discovery path fields leave the adapter.
    providerOwner: (id) => pluginRuntime.shaseoProviderOwner(id),
    invoke: (id, method, input) => pluginRuntime.invokePluginRpc(id, method, input),
    generation: (selection) =>
      createContextTextGeneration(
        {
          providerOwner: (id) => pluginRuntime.shaseoProviderOwner(id),
          native: createNativeContextGeneration(() =>
            providerSnapshotManager.getAgentManagerProviderState(),
          ), // SHASEO(context-generation)
          invoke: (id, method, input) => pluginRuntime.invokePluginRpc(id, method, input),
          candidates: (cwd) =>
            resolveStructuredGenerationProviders({
              cwd,
              providerSnapshotManager,
              daemonConfig: metadataRoster(daemonConfigStore.get()),
            }),
        },
        selection,
      ), // SHASEO(context-compaction): API/Brain providers cannot expose tools or create a chat here.
  }); // SHASEO(context-management): no reads, watches or writes during registration.
  knowledgeGeneration.initialize({
    agentManager,
    providerSnapshotManager,
    readDaemonConfig: () => metadataRoster(daemonConfigStore.get()),
    logger, // SHASEO(knowledge): Paseo 0.18 structured generation logs its provider fallbacks.
  }); // SHASEO(knowledge): wire only after both sides of the host/agent dependency exist.
  const syncPluginProviders = () => {
    agentManager.updateProviderRegistry(
      providerSnapshotManager.replacePluginProviders(pluginRuntime.getProviderRegistrations()),
    );
  };
  const unsubscribePluginProviders =
    pluginRuntime.subscribeProviderRegistrations(syncPluginProviders);
  const unsubscribeObservedUsage = agentManager.onUsageObserved((agentId, observation) =>
    pluginRuntime.observeUsage(agentId, observation),
  );

  const detachAgentStoragePersistence = attachAgentStoragePersistence(
    logger,
    agentManager,
    agentStorage,
  );
  await agentStorage.initialize();
  const restartRecovery = createRestartRecovery({
    storage: agentStorage,
    settings: () => ({
      enabled: daemonConfigStore.get().resumeOnStartup === true,
      prompt: daemonConfigStore.get().resumePrompt ?? "Resume working.",
    }),
    eligible: async (record) =>
      !record.workspaceId || !(await workspaceRegistry?.get(record.workspaceId))?.archivedAt,
    dispatch: (agentId, prompt) => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return sendPromptToAgent({
        agentMessages: wsServer.agentMessages,
        agentId,
        prompt,
        agentManager,
        agentStorage,
        logger,
        unarchive: false,
        resumesTurn: true,
      });
    },
    report: (agentId, err) => logger.error({ agentId, err }, "Agent restart recovery failed"),
  });
  await restartRecovery.prepareStartup();
  logger.info({ elapsed: elapsed() }, "Agent storage initialized");
  await bootstrapWorkspaceRegistries({
    serverId,
    paseoHome: config.paseoHome,
    agentStorage,
    projectRegistry,
    workspaceRegistry,
    workspaceGitService,
    logger,
  });
  await workspaceLabelService.initialize();
  logger.info({ elapsed: elapsed() }, "Workspace registries bootstrapped");
  // SHASEO(workflows): no ordinary chat subscriptions, provider launches or history scans.
  shaseoWorkflows = createWorkflowComposition({
    onStarted: () => shaseoActivity.increment("runsOrchestrated"),
    home: config.paseoHome,
    hostId: serverId,
    hostLabel: serverId,
    logger,
    metadata: projectRegistry.shaseoMetadata,
    workspaces: { get: (id) => workspaceRegistry!.get(id) },
    agents: agentManager,
    storage: agentStorage,
    providers: providerSnapshotManager,
    readConfig: () => daemonConfigStore.get(),
  });
  await shaseoWorkflows.initialize();
  const teardownArchivedWorkspaceRuntime = (workspaceId: string): void => {
    void releaseArchivedEditorWorkspace(shaseoEditor, workspaceRegistry, workspaceId).catch(
      (error) => logger.warn({ err: error, workspaceId }, "Archived editor cleanup failed"),
    ); // SHASEO(editor)
    void closeWorkspaceServiceTunnels(tunnelManager, workspaceId);
    scriptRuntimeStore.removeForWorkspace(workspaceId);
    releaseWorkspaceServicePortPlan(workspaceId);
  };
  const workspaceReconciliation = new WorkspaceReconciliationService({
    serverId,
    projectRegistry,
    workspaceRegistry,
    logger,
    workspaceGitService,
    onProjectUpdate: (update) => wsServer?.publishProjectUpdate(update),
    onWorkspaceArchived: teardownArchivedWorkspaceRuntime,
    onWorkspacesChanged: async (workspaceIds) => {
      await fanOutReconciledWorkspaceUpdates({
        sessions: wsServer?.listSessions() ?? [],
        workspaceIds,
        logger,
      });
    },
  });
  await workspaceReconciliation.start();
  void workspaceReconciliation.reconcileNow().catch((error) => {
    logger.warn({ err: error }, "Initial workspace reconciliation failed");
  });
  const checkoutDiffManager = new CheckoutDiffManager({
    logger,
    paseoHome: config.paseoHome,
    workspaceGitService,
    workspaceRuntimeStore,
  });
  const archiveWorkspaceRecordExternal = async (
    workspaceId: string,
    context?: WorkspaceArchiveContext,
    archivedAt?: string,
  ) => {
    const existingWorkspace = await archivePersistedWorkspaceRecord({
      workspaceId,
      workspaceRegistry,
      context,
      archivedAt,
    });
    if (!existingWorkspace || existingWorkspace.archivedAt) return;
    teardownArchivedWorkspaceRuntime(workspaceId);
  };
  // external path→workspace adapter, not ownership: archive-by-path requests that
  // arrive with a worktree path and no workspaceId (old clients / CLI).
  const findWorkspaceIdForCwdExternal = async (cwd: string): Promise<string | null> => {
    // Explicit archive administration must prefer an archived exact match to an active ancestor.
    return resolveWorkspaceIdForPath(cwd, await workspaceRegistry.listAll());
  };
  const ensureWorkspaceForCreateExternal = async (
    cwd: string,
    firstAgentContext?: FirstAgentContext,
    context?: { background?: boolean; callerWorkspaceId?: string },
  ): Promise<string> => {
    const workspace = await workspaceProvisioning.createWorkspaceForDirectory(
      cwd,
      resolveFirstAgentPromptTitle(firstAgentContext),
      undefined,
      context,
    );
    if (firstAgentContext) {
      workspaceAutoName.scheduleForDirectory({
        workspaceId: workspace.workspaceId,
        cwd: workspace.cwd,
        firstAgentContext,
      });
    }
    return workspace.workspaceId;
  };
  const listActiveWorkspacesExternal = async (): Promise<ActiveWorkspaceRef[]> => {
    const workspaces = await workspaceRegistry.listActive();
    return workspaces
      .filter((workspace) => !workspace.archivedAt)
      .map((workspace) => ({
        workspaceId: workspace.workspaceId,
        cwd: workspace.cwd,
        kind: workspace.kind,
        worktreeRoot: workspace.worktreeRoot,
        isPaseoOwnedWorktree: workspace.isPaseoOwnedWorktree,
        mainRepoRoot: workspace.mainRepoRoot,
        worktreeManagerPluginId: workspace.worktreeManagerPluginId,
        untrustedSource: workspace.untrustedSource,
      }));
  };
  const markWorkspaceArchiving = (workspaceIds: Iterable<string>, archivingAt: string) =>
    workspaceArchiveOperations.markArchiving(workspaceIds, archivingAt);
  const clearWorkspaceArchiving = (workspaceIds: Iterable<string>) =>
    workspaceArchiveOperations.clearArchiving(workspaceIds);
  const emitWorkspaceUpdatesExternal = async (workspaceIds: Iterable<string>) => {
    await wsServer?.publishWorkspaceUpdates(workspaceIds);
  };
  // SHASEO(workspace-lifecycle): reuse the canonical registries, checkout ownership and broadcasts.
  shaseoFileHistory = fileHistoryHost({ serverId: () => serverId, workspaces: workspaceRegistry }); // SHASEO(file-history)
  shaseoWorkspaceLifecycle = createShaseoWorkspaceLifecycle({
    serverId: () => serverId,
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    workspaceRegistry,
    projectRegistry,
    workspaceGitService,
    workspaceProvisioning,
    agentManager,
    publish: emitWorkspaceUpdatesExternal,
    recovered: async (workspace) => {
      await Promise.all(
        (wsServer?.listSessions() ?? []).map((session) =>
          session.refreshRecoveredWorkspaceForExternalMutation(workspace),
        ),
      );
    },
    releaseAuthoring: (input) =>
      releaseMovedViewAuthor({
        ...input,
        hostId: serverId,
        views: shaseoViews,
        workspaces: workspaceRegistry,
      }),
  });
  const ensureWorkspaceForCreateAndBroadcastExternal = async (
    cwd: string,
    firstAgentContext?: FirstAgentContext,
    context?: { background?: boolean; callerWorkspaceId?: string },
  ): Promise<string> => {
    const workspaceId = await ensureWorkspaceForCreateExternal(cwd, firstAgentContext, context);
    await emitWorkspaceUpdatesExternal([workspaceId]);
    return workspaceId;
  };
  const emitWorkspaceUpdateForCwdExternal = async (cwd: string) => {
    const workspaceIds = workspaceIdsOnCheckout(await workspaceRegistry.listActive(), cwd);
    await emitWorkspaceUpdatesExternal(workspaceIds);
  };
  const emitExternalSessionMessage = (message: SessionOutboundMessage) => {
    wsServer?.broadcast(wrapSessionMessage(message));
  };
  const workspaceAutoName = new WorkspaceAutoName({
    agentManager,
    workspaceRegistry,
    workspaceGitService,
    providerSnapshotManager,
    readDaemonConfig: () => metadataRoster(daemonConfigStore.get()),
    gitMutation: createGitMutationService({
      workspaceGitService,
      logger,
    }),
    emitWorkspaceUpdateForCwd: emitWorkspaceUpdateForCwdExternal,
    emitWorkspaceUpdateForWorkspaceId: async (workspaceId) => {
      await emitWorkspaceUpdatesExternal([workspaceId]);
    },
    logger,
  });

  setupAutoArchiveOnMerge({
    lifecycle: pluginRuntime,
    paseoHome: config.paseoHome,
    paseoWorktreesBaseRoot: config.worktreesRoot,
    worktreeManagers: pluginRuntime,
    workspaceArchiveOperations,
    daemonConfigStore,
    workspaceGitService,
    github,
    agentManager,
    agentStorage,
    terminalManager,
    logger,
    findWorkspaceIdForCwd: findWorkspaceIdForCwdExternal,
    getWorkspace: (workspaceId) => workspaceRegistry.get(workspaceId),
    assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
      assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
    isCheckoutUntrusted: (checkoutPath) => isCheckoutUntrusted(workspaceRegistry, checkoutPath),
    listActiveWorkspaces: listActiveWorkspacesExternal,
    getAutoArchivedChangeRequestUrl: async (workspaceId) =>
      (await workspaceRegistry.get(workspaceId))?.autoArchivedChangeRequestUrl ?? null,
    archiveWorkspaceRecord: archiveWorkspaceRecordExternal,
    markWorkspaceArchiving,
    clearWorkspaceArchiving,
    emitWorkspaceUpdatesForWorkspaceIds: emitWorkspaceUpdatesExternal,
  });

  const createPaseoWorktreeForTools = async (
    input: Parameters<typeof createPaseoWorktreeWorkflow>[1],
  ) => {
    return createPaseoWorktreeWorkflow(
      {
        lifecycle: pluginRuntime,
        paseoHome: config.paseoHome,
        worktreesRoot: config.worktreesRoot,
        createPaseoWorktree: async (workflowInput) => {
          return createRegisteredPaseoWorktree(workflowInput, {
            lifecycle: pluginRuntime,
            worktreeManagers: pluginRuntime,
            github,
            workspaceGitService,
            workspaceProvisioning,
          });
        },
        warmWorkspaceGitData: async (workspace) => {
          await Promise.all(
            wsServer
              ?.listSessions()
              .map((session) => session.warmWorkspaceGitDataForWorkspace(workspace)) ?? [],
          );
        },
        autoNameWorkspaceBranchForFirstAgent: (autoNameInput) =>
          workspaceAutoName.scheduleForWorktree(autoNameInput),
        emitWorkspaceUpdateForWorkspaceId: async (workspaceId) => {
          await emitWorkspaceUpdatesExternal([workspaceId]);
        },
        cacheWorkspaceSetupSnapshot: () => {},
        startWorkspaceSetup: (workspaceId, operation) =>
          workspaceSetupRuntime.start(workspaceId, operation),
        assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
          assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
        emit: emitExternalSessionMessage,
        sessionLogger: logger,
        terminalManager,
        scriptRuntimeStore,
        getDaemonTcpPort: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
        getDaemonTcpHost: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.host : null),
        onScriptsChanged: null,
      },
      input,
    );
  };

  const createAgentCommandDependencies: CreateAgentCommandDependencies = {
    agentManager,
    agentStorage,
    logger,
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    terminalManager,
    providerSnapshotManager,
    createPaseoWorktree: createPaseoWorktreeForTools,
    ensureWorkspaceForCreate: ensureWorkspaceForCreateAndBroadcastExternal,
  };
  const createAgent = (input: Parameters<typeof createAgentCommand>[1]) =>
    createAgentCommand(createAgentCommandDependencies, input);
  const archiveWorkspaceByIdExternal = (workspaceId: string, requestId: string) =>
    archiveByScope(
      {
        lifecycle: pluginRuntime,
        paseoHome: config.paseoHome,
        paseoWorktreesBaseRoot: config.worktreesRoot,
        worktreeManagers: pluginRuntime,
        workspaceArchiveOperations,
        github,
        workspaceGitService,
        agentManager,
        agentStorage,
        findWorkspaceIdForCwd: findWorkspaceIdForCwdExternal,
        listActiveWorkspaces: listActiveWorkspacesExternal,
        getWorkspace: (workspaceIdToGet) => workspaceRegistry.get(workspaceIdToGet),
        archiveWorkspaceRecord: (workspaceIdToArchive, archivedAt) =>
          archiveWorkspaceRecordExternal(workspaceIdToArchive, undefined, archivedAt),
        emitWorkspaceUpdatesForWorkspaceIds: emitWorkspaceUpdatesExternal,
        markWorkspaceArchiving,
        clearWorkspaceArchiving,
        killTerminalsForWorkspace: (workspaceIdToKill) =>
          killTerminalsForWorkspace({ terminalManager, sessionLogger: logger }, workspaceIdToKill),
        stopWorkspaceSetup: (workspaceIdToStop) => workspaceSetupRuntime.stop(workspaceIdToStop),
        assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
          assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
        isCheckoutUntrusted: (checkoutPath) => isCheckoutUntrusted(workspaceRegistry, checkoutPath),
        sessionLogger: logger,
      },
      { scope: { kind: "workspace", workspaceId }, requestId },
    );
  const hubAgentLifecycle = new CreateAgentLifecycleDispatch({
    lifecycle: pluginRuntime,
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    worktreeManagers: pluginRuntime,
    workspaceArchiveOperations,
    getWorkspace: (workspaceId) => workspaceRegistry.get(workspaceId),
    assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
      assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
    isCheckoutUntrusted: (checkoutPath) => isCheckoutUntrusted(workspaceRegistry, checkoutPath),
    agentManager,
    agentStorage,
    github,
    workspaceGitService,
    createPaseoWorktreeWorkflow: createPaseoWorktreeForTools,
    archiveAgentForClose: (agentId) =>
      archiveAgentCommand({ agentManager, agentStorage, logger }, agentId),
    findWorkspaceIdForCwd: findWorkspaceIdForCwdExternal,
    listActiveWorkspaces: listActiveWorkspacesExternal,
    archiveWorkspaceRecord: (workspaceId) => archiveWorkspaceRecordExternal(workspaceId),
    emit: emitExternalSessionMessage,
    emitAgentRemove: async () => undefined,
    emitWorkspaceUpdatesForWorkspaceIds: emitWorkspaceUpdatesExternal,
    markWorkspaceArchiving,
    clearWorkspaceArchiving,
    killTerminalsForWorkspace: (workspaceId) =>
      killTerminalsForWorkspace({ terminalManager, sessionLogger: logger }, workspaceId),
    logger,
  });
  const hubRelationships = new HubRelationshipController({
    paseoHome: config.paseoHome,
    hostname: getHostName(),
    serverId,
    daemonKeyFingerprint: daemonKeyFingerprint(daemonKeyPair.publicKeyB64),
    logger,
    remote: dependencies.hubRelationshipRemote ?? new DirectHubRelationshipRemote(),
    clock: dependencies.hubRelationshipClock,
    retryPolicy: dependencies.hubRelationshipRetryPolicy,
    createDaemonId: dependencies.createHubDaemonId,
    attachSocket: async (socket, options) => {
      if (!wsServer) throw new Error("WebSocket server is not running");
      await wsServer.attachExternalSocket(
        socket,
        { transport: "hub", hubDaemonId: options.daemonId },
        {
          principalId: options.principalId,
          permissions: options.permissions,
          authMethod: "hub",
          hubExecutionAgents: options.agents,
        },
        options.sessionProtocol === "legacy"
          ? {
              type: "hello",
              clientId: `hub:${options.daemonId}`,
              clientType: "hub",
              protocolVersion: 1,
            }
          : undefined,
      );
    },
    updateAttachedPermissions: (principalId, permissions) => {
      if (!wsServer) throw new Error("WebSocket server is not running");
      wsServer.updatePrincipalPermissions(principalId, permissions);
    },
    createExecutionAgents: (daemonId) =>
      new DaemonExecutions({
        daemonId,
        agentManager,
        agentStorage,
        createAgent,
        interruptAgent: (agentId) => cancelAgentRunCommand({ agentManager, logger }, agentId),
        archiveWorkspace: archiveWorkspaceByIdExternal,
        cleanupFailedCreate: (input) =>
          hubAgentLifecycle.cleanupCreatedWorktreeAfterFailedAgentCreate(input),
      }),
  });

  const createScheduleLocalWorkspaceExternal = async (input: {
    cwd: string;
    firstAgentContext: FirstAgentContext;
  }) => {
    const workspace = await workspaceProvisioning.createWorkspaceForDirectory(
      input.cwd,
      resolveFirstAgentPromptTitle(input.firstAgentContext),
      undefined,
      { inheritWorktreeProject: true },
    );
    workspaceAutoName.scheduleForDirectory({
      workspaceId: workspace.workspaceId,
      cwd: workspace.cwd,
      firstAgentContext: input.firstAgentContext,
    });
    await emitWorkspaceUpdatesExternal([workspace.workspaceId]);
    return workspace;
  };
  const createSchedulePaseoWorktreeExternal = async (input: {
    cwd: string;
    firstAgentContext: FirstAgentContext;
  }) => {
    const result = await createPaseoWorktreeForTools({
      cwd: input.cwd,
      firstAgentContext: input.firstAgentContext,
    });
    await emitWorkspaceUpdatesExternal([result.workspace.workspaceId]);
    return result;
  };
  const archiveScheduleWorkspaceExternal = async (workspaceId: string) => {
    await archiveByScope(
      {
        lifecycle: pluginRuntime,
        paseoHome: config.paseoHome,
        paseoWorktreesBaseRoot: config.worktreesRoot,
        worktreeManagers: pluginRuntime,
        workspaceArchiveOperations,
        github,
        workspaceGitService,
        agentManager,
        agentStorage,
        findWorkspaceIdForCwd: findWorkspaceIdForCwdExternal,
        listActiveWorkspaces: listActiveWorkspacesExternal,
        getWorkspace: (workspaceIdToGet) => workspaceRegistry.get(workspaceIdToGet),
        archiveWorkspaceRecord: (workspaceIdToArchive, archivedAt) =>
          archiveWorkspaceRecordExternal(workspaceIdToArchive, undefined, archivedAt),
        emitWorkspaceUpdatesForWorkspaceIds: emitWorkspaceUpdatesExternal,
        markWorkspaceArchiving,
        clearWorkspaceArchiving,
        killTerminalsForWorkspace: (workspaceIdToKill) =>
          killTerminalsForWorkspace(
            {
              terminalManager,
              sessionLogger: logger,
            },
            workspaceIdToKill,
          ),
        stopWorkspaceSetup: (workspaceIdToStop) => workspaceSetupRuntime.stop(workspaceIdToStop),
        assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
          assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
        isCheckoutUntrusted: (checkoutPath) => isCheckoutUntrusted(workspaceRegistry, checkoutPath),
        sessionLogger: logger,
      },
      {
        scope: { kind: "workspace", workspaceId },
        requestId: "schedule-run-finish",
      },
    );
  };
  const scheduleNativePolicy = new ScheduleNativePolicy({
    resolveRole, // SHASEO(schedule-profiles)
    home: config.paseoHome,
    hostId: serverId,
    hostLabel: serverId,
    metadata: projectRegistry.shaseoMetadata,
    storage: agentStorage,
    workspaces: workspaceRegistry,
    providers: providerSnapshotManager,
  }); // SHASEO(schedules): canonical provider and project preflight; no separate catalog or auth.
  const scheduleTargets = createScheduleComposition({
    home: config.paseoHome,
    hostId: serverId,
    hostLabel: serverId,
    metadata: projectRegistry.shaseoMetadata,
    projects: () => projectRegistry!.list(),
    workflows: shaseoWorkflows.schedules,
    artifacts: shaseoArtifacts,
    generateData: createArtifactDataGeneration(artifactCompletion()),
    native: {
      manager: agentManager,
      validate: (schedule) => scheduleNativePolicy.validateStored(schedule),
      onLateError: (scheduleId, runId, error) =>
        logger.warn(
          { err: error, scheduleId, runId },
          "Native Schedule late cleanup needs inspection",
        ),
    },
  }); // SHASEO(schedules): owners are ready before the original clock starts.
  const scheduleService = new ScheduleService({
    onRunStarted: () => shaseoActivity.increment("schedulesExecuted"), // SHASEO(activity)
    resolveRole, // SHASEO(schedule-profiles)
    paseoHome: config.paseoHome,
    logger,
    agentManager,
    agentStorage,
    createAgent,
    createDirectoryWorkspace: createScheduleLocalWorkspaceExternal,
    createPaseoWorktreeWorkspace: createSchedulePaseoWorktreeExternal,
    archiveWorkspace: archiveScheduleWorkspaceExternal,
    store: scheduleTargets.registry, // SHASEO(schedules): includes retained legacy and independently resolved project stores.
    shaseo: scheduleTargets.runtime, // SHASEO(schedules): same claim/admission/settlement owner.
  });
  shaseoSchedules = createScheduleApi({
    targets: scheduleTargets,
    scheduler: scheduleService,
    policy: scheduleNativePolicy,
    onSettlementError: (scheduleId, error) =>
      logger.error(
        { err: error, scheduleId },
        "Schedule settlement could not be persisted; inspect retained history",
      ),
  }); // SHASEO(schedules): register real owners only; the target editor capability is added with UI acceptance.
  // Only occurrences before recovery count as downtime. Later slots wait for plugin startup.
  await scheduleService.recover();

  const changeRequestWatches = createChangeRequestWatches({
    router: createChangeRequestRouter({ forgeResolver }),
    backgroundWork: agentManager,
    paseoHome: config.paseoHome,
    logger,
    isActive: async (agentId) => {
      const record = await agentStorage.get(agentId);
      return record ? !record.archivedAt : Boolean(agentManager.getAgent(agentId));
    },
    messages: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.agentMessages;
    },
    receipts: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.messageReceipts;
    },
  });

  agentManager.setAgentArchivedCallback(async (agentId) => {
    await wsServer?.agentMessages
      .clearRecipient(agentId)
      .catch((err) => logger.warn({ err, agentId }, "Could not clear archived agent's queue"));
    wsServer?.agentQueue.evict({ agentId });
    wsServer?.evictAgentNotificationState(agentId);
    await changeRequestWatches
      .archive(agentId)
      .catch((err) =>
        logger.warn({ err, agentId }, "Could not remove archived agent's change request watches"),
      );
    try {
      await scheduleService.completeForAgent(agentId);
    } catch (error) {
      logger.warn({ err: error, agentId }, "Failed to complete schedules for archived agent");
    }
  });
  logger.info({ elapsed: elapsed() }, "Schedule service recovered");
  logger.info({ elapsed: elapsed() }, "Loading persisted agent registry");
  // Startup loads persisted agent history once before restoring the registry.
  const persistedRecords = await agentStorage.listAll();
  logger.info(
    { elapsed: elapsed() },
    `Agent registry loaded (${persistedRecords.length} record${persistedRecords.length === 1 ? "" : "s"}); agents will initialize on demand`,
  );
  logger.info(
    "Voice mode configured for agent-scoped resume flow (no dedicated voice assistant provider)",
  );
  logger.info({ elapsed: elapsed() }, "Preparing voice and MCP runtime");

  const finishSubscriptions = createFinishSubscriptions({
    store: createJsonFinishSubscriptionStore(config.paseoHome),
    serverId,
    logger,
    messages: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.agentMessages;
    },
    callerIsActive: async (agentId) => {
      const record = await agentStorage.get(agentId);
      return record ? !record.archivedAt : Boolean(agentManager.getAgent(agentId));
    },
    ...createFinishObservation({
      agentManager,
      agentStorage,
      waitForResume: restartRecovery.waitForResume,
      serverId,
      logger,
      holdPermissionNotices: () => pluginRuntime.hasHook("agent.permission.before"),
      messages: () => {
        if (!wsServer) throw new Error("Daemon is not accepting agent messages");
        return wsServer.agentMessages;
      },
      hosts: () => {
        if (!wsServer) throw new Error("Daemon is not accepting host operations");
        return wsServer.toolHosts();
      },
    }),
  });

  agentManager.setAwaitedAgents(finishSubscriptions);

  /** A deleted agent's queue goes with it, and a withdrawn message has no completion to report. */
  function connectAgentMessageLifecycle(
    agentMessages: AgentMessageDelivery,
    agentQueue: AgentQueueBackend,
    onAgentRemoved?: (agentId: string) => void,
  ): void {
    agentManager.subscribe(
      (event) => {
        if (event.type !== "agent_removed") return;
        void agentMessages
          .clearRecipient(event.agentId)
          .catch((err) =>
            logger.warn({ err, agentId: event.agentId }, "Could not clear deleted agent's queue"),
          );
        agentQueue.evict({ agentId: event.agentId });
        onAgentRemoved?.(event.agentId);
      },
      { replayState: false, includeInternal: true },
    );
    agentMessages.onWithdrawn(({ id }) => finishSubscriptions.withdraw(id));
  }

  const idleRuntimeCleanup = createIdleRuntimeCleanup({
    enabled: daemonConfigStore.get().idleRuntimeCleanup !== false,
    runtimes: () => agentManager.getRuntimeCleanupCandidates(),
    isProtected: (agentId) =>
      finishSubscriptions.hasPendingForCaller(agentId) ||
      (wsServer?.agentMessages.hasPending(agentId) ?? false),
    logger,
  });

  const unsubscribeIdleRuntimeCleanup = connectIdleRuntimeCleanupConfig(
    daemonConfigStore,
    idleRuntimeCleanup,
  );

  const createAgentToolHostDependencies = (
    runtime: PaseoToolRuntimeContext,
  ): PaseoToolHostDependencies => ({
    onBackgroundTaskStarted: () => shaseoActivity.increment("backgroundTasksInvoked"), // SHASEO(activity)
    shaseoWorkflows: shaseoWorkflows?.tools(runtime.callerAgentId), // SHASEO(workflows): caller-bound authority, shared app/CLI/MCP owner.
    shaseoSchedules: shaseoSchedules ?? undefined, // SHASEO(schedules): same owner as UI and CLI, never a parallel scheduler.
    scheduleToolPolicy: createRetainedToolPolicy("schedules", config.paseoHome, () =>
      daemonConfigStore.get(),
    ), // SHASEO(schedules)
    shaseoPreview: shaseoPreview ?? undefined, // SHASEO(preview)
    previewToolPolicy: createRetainedToolPolicy("preview", config.paseoHome, () =>
      daemonConfigStore.get(),
    ), // SHASEO(preview)
    shaseoKnowledge: shaseoKnowledge ?? undefined, // SHASEO(knowledge)
    shaseoArtifacts: shaseoArtifacts ?? undefined, // SHASEO(artifacts)
    shaseoViews: shaseoViews ?? undefined, // SHASEO(architectural-views)
    viewToolPolicy: createRetainedToolPolicy("knowledge", config.paseoHome, () =>
      daemonConfigStore.get(),
    ), // SHASEO(architectural-views): preserve host/provider ceilings.
    artifactToolPolicy: createRetainedToolPolicy("artifacts", config.paseoHome, () =>
      daemonConfigStore.get(),
    ), // SHASEO(artifacts)
    shaseoMoveChat: shaseoWorkspaceLifecycle?.move, // SHASEO(workspace-lifecycle)
    workspaceMovePolicy: createRetainedToolPolicy("workspaces", config.paseoHome, () =>
      daemonConfigStore.get(),
    ),
    shaseoKanban: shaseoKanban ?? undefined, // SHASEO(kanban): one host boundary for app and agent tools.
    kanbanToolPolicy: createRetainedKanbanToolPolicy(config.paseoHome, () =>
      daemonConfigStore.get(),
    ), // SHASEO(kanban): live primary + retained ceilings, no startup reads or writes.
    changeRequestWatches,
    finishSubscriptions: () => finishSubscriptions,
    agentMessages: () => {
      if (!wsServer) throw new Error("Daemon is not accepting agent messages");
      return wsServer.agentMessages;
    },
    serverId,
    hosts: () => {
      if (!wsServer) throw new Error("Daemon is not accepting host operations");
      return wsServer.toolHosts();
    },
    agentManager,
    agentStorage,
    terminalManager,
    getDaemonTcpPort: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
    scheduleService,
    providerSnapshotManager,
    daemonConfigStore,
    resolveTargetUsageReports: async (targets) => {
      if (daemonConfigStore.get().usage?.enabled === false) return targets.map(() => []);
      const scopes = targets.map((target) =>
        providerSnapshotManager.resolveTargetUsageScope(target).catch((err) => {
          logger.warn({ err, provider: target.provider }, "Failed to resolve target usage scope");
          return null;
        }),
      );
      return pluginRuntime.resolveTargetUsageReports(scopes, { maxWaitMs: 1500 });
    },
    github,
    workspaceGitService,
    worktreeManagers: pluginRuntime,
    workspaceArchiveOperations,
    assertWorkspaceAutomationAllowed: (guardedWorkspaceId) =>
      assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, guardedWorkspaceId),
    isCheckoutUntrusted: (checkoutPath) => isCheckoutUntrusted(workspaceRegistry, checkoutPath),
    findWorkspaceIdForCwd: findWorkspaceIdForCwdExternal,
    listActiveWorkspaces: listActiveWorkspacesExternal,
    archiveWorkspaceRecord: (workspaceId, archivedAt) =>
      archiveWorkspaceRecordExternal(workspaceId, undefined, archivedAt),
    lifecycle: pluginRuntime,
    emitWorkspaceUpdatesForWorkspaceIds: emitWorkspaceUpdatesExternal,
    workspaceRegistry,
    projectRegistry,
    workspaceRuntimeStore,
    getArchivingAt: (workspaceId) => workspaceArchiveOperations.getArchivingAt(workspaceId),
    createDirectoryWorkspace: async (cwd, title, projectId, context) => {
      const workspace = await workspaceProvisioning.createWorkspaceForDirectory(
        cwd,
        title,
        projectId,
        context,
      );
      await emitWorkspaceUpdatesExternal([workspace.workspaceId]);
      return workspace;
    },
    workspaceScripts: createWorkspaceScriptsService({
      scriptRuntimeStore,
      terminalManager,
      tunnelManager,
      workspaceRegistry,
      workspaceRuntimeStore,
      getDaemonTcpHost: () => (boundListenTarget?.type === "tcp" ? boundListenTarget.host : null),
      resolveScriptHealth: (workspaceId, scriptName) =>
        scriptHealthMonitor.getHealthForScript(workspaceId, scriptName),
      logger,
      emit: (message) => wsServer?.broadcast(wrapSessionMessage(message)),
      publishStatusUpdate: (message) => wsServer?.publishScriptStatusUpdate(message),
      spawnWorkspaceScript,
      assertAutomationAllowed: (workspaceId) =>
        assertWorkspaceAutomationAllowedForWorkspace(workspaceRegistry, workspaceId),
      getGlobalServicePorts: () => daemonConfigStore.readServicePorts(),
    }),
    markWorkspaceArchiving,
    clearWorkspaceArchiving,
    ensureWorkspaceForCreate: createAgentCommandDependencies.ensureWorkspaceForCreate,
    createPaseoWorktree: createAgentCommandDependencies.createPaseoWorktree,
    toolsConfig: getCurrentToolsConfig(),
    browserToolsEnabled: browserToolsPolicy.isEnabled(),
    browserToolsBroker,
    paseoToolPolicy:
      runtime.paseoToolPolicy ??
      (runtime.callerAgentId ? agentManager.getPaseoToolPolicy(runtime.callerAgentId) : undefined),
    paseoHome: config.paseoHome,
    worktreesRoot: config.worktreesRoot,
    callerAgentId: runtime.callerAgentId,
    enableVoiceTools: runtime.enableVoiceTools,
    voiceOnly: runtime.voiceOnly,
    resolveSpeakHandler: (agentId) => wsServer?.resolveVoiceSpeakHandler(agentId) ?? null,
    resolveCallerContext: (agentId) => wsServer?.resolveVoiceCallerContext(agentId) ?? null,
    logger,
  });
  const getCurrentToolsConfig = () => resolveDaemonToolsFromMutableConfig(daemonConfigStore.get());
  let mcpEnabled = config.mcpEnabled ?? true;
  // SHASEO(connectors): both native tool loops and CLI MCP use the same prepared
  // catalog. Unbound control-plane/voice/generation contexts receive no connectors.
  const prepareAgentToolDependencies = async (runtime: PaseoToolRuntimeContext) => {
    const toolHost = createAgentToolHostDependencies(runtime);
    const caller = runtime.callerAgentId ? agentManager.getAgent(runtime.callerAgentId) : null;
    const enabled =
      mcpEnabled && getCurrentToolsConfig().enabled && toolHost.paseoToolPolicy?.enabled !== false;
    const shaseoConnectorTools = await prepareConnectorTools({
      host: shaseoIntegrations!.connectors,
      runtime,
      cwd: runtime.callerCwd ?? caller?.cwd,
      enabled,
    });
    return { ...toolHost, shaseoConnectorTools };
  };
  const createAgentToolCatalog = async (runtime: PaseoToolRuntimeContext) =>
    createPaseoToolCatalog(await prepareAgentToolDependencies(runtime));
  const setAgentProviderToolsEnabled = (enabled: boolean) => {
    agentProviderRuntime.setPaseoToolCatalogFactory(
      enabled ? () => createPaseoAgentToolManifest(createAgentToolHostDependencies({})) : null,
    );
  };
  agentManager.setPaseoToolCatalogFactory(createAgentToolCatalog);
  const initialTools = getCurrentToolsConfig();
  const initialInject = mcpEnabled && initialTools.enabled;
  agentManager.setPaseoToolsEnabled(initialInject);
  setAgentProviderToolsEnabled(initialInject);

  {
    const agentMcpRoute = "/mcp/agents";

    // Stateless serving: createMcpHandler builds a fresh server per request and
    // serves both protocol eras — modern 2026-07-28 (per-request envelope) and
    // 2025-era clients through its stateless legacy fallback. No per-session
    // state is retained between requests, matching the previous
    // `sessionIdGenerator: undefined` transport.
    const createAgentMcpSession = async (
      callerAgentId?: string,
      options?: { voiceOnly?: boolean },
    ) => {
      if (callerAgentId && !options?.voiceOnly) {
        await agentManager.refreshPluginTools(callerAgentId);
      }
      const agentMcpServer = await createAgentMcpServer(
        await prepareAgentToolDependencies({
          callerAgentId,
          paseoToolPolicy: callerAgentId
            ? agentManager.getPaseoToolPolicy(callerAgentId)
            : undefined,
          voiceOnly: options?.voiceOnly,
        }),
      );

      const handler = createMcpHandler(() => agentMcpServer, {
        legacy: "stateless",
        onerror: (err: Error) => {
          logger.error({ err }, "Agent MCP transport error");
        },
      });
      return { handler };
    };

    const parseQueryCallerAgentId = (raw: unknown): string | undefined => {
      if (typeof raw === "string") return raw;
      if (Array.isArray(raw)) {
        const strings = raw.filter((value): value is string => typeof value === "string");
        if (strings.length === 0) return undefined;
        return new Set(strings).size === 1 ? strings[0] : strings.join(",");
      }
      return undefined;
    };

    const runAgentMcpRequest = async (
      req: express.Request,
      res: express.Response,
    ): Promise<void> => {
      // Authenticate before inspecting endpoint enablement or voice state so
      // unauthenticated requests cannot probe daemon state or drop credentials
      // to become owner callers.
      const caller = await resolveAgentMcpCaller({
        authorizationHeader: req.header("authorization"),
        queryCallerAgentId: parseQueryCallerAgentId(req.query.callerAgentId),
        resolveAgentToken: (token) => agentMcpTokens.resolve(token),
        localCredential,
        passwordHash: passwordStore.getPasswordHash(),
        verifyPassword: (token) => passwordStore.verify(token),
      });
      if (caller.kind === "unauthorized") {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      if (caller.kind === "forbidden") {
        res.status(403).json({ error: caller.reason });
        return;
      }
      if (caller.kind === "throttled") {
        res.status(429).json({ error: "Too many authentication attempts" });
        return;
      }
      if (caller.kind === "agent" && !agentManager.isAgentMcpCallerActive(caller.agentId)) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const callerAgentId = caller.kind === "agent" ? caller.agentId : caller.callerAgentId;
      const voiceActive = Boolean(callerAgentId && hasActiveVoiceTools(callerAgentId));
      const isActiveLoopbackVoiceRequest =
        voiceActive && isLoopbackRemoteAddress(req.socket.remoteAddress);
      if (!mcpEnabled && !isActiveLoopbackVoiceRequest) {
        res.status(404).json({ error: "Agent MCP endpoint disabled" });
        return;
      }
      if (config.mcpDebug) {
        logger.debug(
          {
            method: req.method,
            url: req.originalUrl,
            sessionId: req.header("mcp-session-id"),
            authorization: req.header("authorization") ? MCP_DEBUG_SECRET : undefined,
            body: describeMcpDebugPayload(req.body),
          },
          "Agent MCP request",
        );
      }
      try {
        // Stateless: GET (standalone SSE) and DELETE (session termination) have no
        // meaning without sessions. The MCP client tolerates 405 on the GET stream
        // and never issues a DELETE because it is never handed a session id.
        if (req.method !== "POST") {
          res.status(405).json({
            jsonrpc: "2.0",
            error: {
              code: -32000,
              message: "Method not allowed",
            },
            id: null,
          });
          return;
        }
        const policy = callerAgentId ? agentManager.getPaseoToolPolicy(callerAgentId) : undefined;
        const generalPaseoToolsEnabled =
          mcpEnabled && agentManager.isPaseoToolsEnabled() && isPaseoToolPolicyEnabled(policy);
        const voiceOnly = voiceActive && !generalPaseoToolsEnabled;
        const { handler } = await createAgentMcpSession(callerAgentId, { voiceOnly });
        try {
          // express.json() already consumed the stream, so hand the parsed body over.
          await toNodeHandler(handler)(
            req as unknown as IncomingMessage,
            res as unknown as ServerResponse,
            req.body,
          );
        } finally {
          await handler.close();
        }
      } catch (err) {
        logger.error({ err }, "Failed to handle Agent MCP request");
        if (!res.headersSent) {
          res.status(500).json({
            jsonrpc: "2.0",
            error: {
              code: -32603,
              message: "Internal MCP server error",
            },
            id: null,
          });
        }
      }
    };

    const handleAgentMcpRequest: express.RequestHandler = (req, res) => {
      void runAgentMcpRequest(req, res);
    };

    app.post(agentMcpRoute, handleAgentMcpRequest);
    app.get(agentMcpRoute, handleAgentMcpRequest);
    app.delete(agentMcpRoute, handleAgentMcpRequest);
    logger.info({ route: agentMcpRoute, enabled: mcpEnabled }, "Agent MCP route mounted");

    loopbackAgentEndpoint = createLoopbackAgentEndpoint({
      handleAgentMcpRequest,
      handleTerminalActivityRequest,
    });
  }

  logger.info({ elapsed: elapsed() }, "Bootstrap complete, ready to start listening");

  const start = async () => {
    let mainStarted = false;
    try {
      let machineKindTimeout: ReturnType<typeof setTimeout> | null = null;
      const [nextLocalCredential] = await Promise.all([
        writeLocalCredential(config.paseoHome),
        Promise.race([
          hostMachineKindReady,
          new Promise<void>((resolve) => {
            machineKindTimeout = setTimeout(resolve, 150);
            machineKindTimeout.unref();
          }),
        ]).finally(() => {
          if (machineKindTimeout) clearTimeout(machineKindTimeout);
        }),
      ]);
      localCredential = nextLocalCredential;

      // Start main HTTP server
      await new Promise<void>((resolve, reject) => {
        const onError = (err: Error) => {
          httpServer.off("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          httpServer.off("error", onError);
          mainStarted = true;
          const logAndResolve = async () => {
            boundListenTarget = resolveBoundListenTarget(listenTarget, httpServer);
            if (!loopbackAgentEndpoint) {
              throw new Error("Loopback agent endpoint was not initialized");
            }
            const startedAgentEndpoint = await loopbackAgentEndpoint.start(boundListenTarget);
            if (startedAgentEndpoint.dedicated) {
              logger.info(
                {
                  host: startedAgentEndpoint.target.host,
                  port: startedAgentEndpoint.target.port,
                  elapsed: elapsed(),
                },
                `Internal loopback agent endpoint listening on http://${startedAgentEndpoint.target.host}:${startedAgentEndpoint.target.port}`,
              );
            }
            const mcpBaseUrl = loopbackAgentEndpoint.getMcpBaseUrl();
            agentManager.setMcpBaseUrl(mcpBaseUrl);
            const syncAgentToolsState = () => {
              const currentTools = getCurrentToolsConfig();
              const inject = mcpEnabled && currentTools.enabled;
              agentManager.setPaseoToolsEnabled(inject);
              setAgentProviderToolsEnabled(inject);
            };
            syncAgentToolsState();
            daemonConfigStore.onFieldChange("mcp.enabled", (value) => {
              mcpEnabled = value !== false;
              syncAgentToolsState();
            });
            daemonConfigStore.onFieldChange("tools", () => {
              syncAgentToolsState();
            });
            // COMPAT(legacyToolsConfig): added in v0.18.2, keep older config watchers in sync.
            daemonConfigStore.onFieldChange("mcp.injectIntoAgents", () => {
              syncAgentToolsState();
            });
            daemonConfigStore.onFieldChange("browserTools.enabled", () => {
              syncAgentToolsState();
            });
            daemonConfigStore.onFieldChange("appendSystemPrompt", (value) => {
              agentManager.setAppendSystemPrompt(typeof value === "string" ? value : "");
            });
            const relayEnabled = config.relayEnabled ?? true;
            const relayEndpoint = config.relayEndpoint ?? "relay.paseo.sh:443";
            const relayPublicEndpoint = config.relayPublicEndpoint ?? relayEndpoint;
            const relayUseTls = config.relayUseTls ?? relayEndpoint === "relay.paseo.sh:443";
            const relayPublicUseTls = config.relayPublicUseTls ?? relayUseTls;
            if (boundListenTarget.type === "tcp") {
              logger.info(
                {
                  host: boundListenTarget.host,
                  port: boundListenTarget.port,
                  authRequired: !!config.auth?.password,
                  elapsed: elapsed(),
                },
                `Server listening on http://${boundListenTarget.host}:${boundListenTarget.port}`,
              );
            } else {
              logger.info(
                {
                  path: boundListenTarget.path,
                  authRequired: !!config.auth?.password,
                  elapsed: elapsed(),
                },
                `Server listening on ${boundListenTarget.path}`,
              );
            }
            if (config.auth?.password) {
              logger.info("Daemon password authentication enabled");
            }

            wsServer = new VoiceAssistantWebSocketServer(
              httpServer,
              logger,
              serverId,
              agentManager,
              agentStorage,
              downloadTokenStore,
              config.paseoHome,
              daemonConfigStore,
              mcpBaseUrl,
              {
                getAllowedOrigins: () => allowedOrigins,
                getHostnames: () => configuredHostnames,
                daemonStatusRpc: dependencies.serverFeatureOverrides?.daemonStatusRpc,
                relayConfig: dependencies.serverFeatureOverrides?.relayConfig,
                startPaused: true,
              },
              workspaceAutoName,
              workspaceRuntimeStore,
              daemonAuth,
              speechService,
              terminalManager,
              {
                finalTimeoutMs: config.dictationFinalTimeoutMs,
              },
              daemonVersion,
              (intent) => {
                try {
                  config.onLifecycleIntent?.(intent);
                } catch (error) {
                  logger.error({ err: error, intent }, "Failed to handle daemon lifecycle intent");
                }
              },
              projectRegistry,
              workspaceRegistry,
              scheduleService,
              checkoutDiffManager,
              scriptRuntimeStore,
              undefined,
              () => (boundListenTarget?.type === "tcp" ? boundListenTarget.port : null),
              () => (boundListenTarget?.type === "tcp" ? boundListenTarget.host : null),
              (workspaceId, scriptName) =>
                scriptHealthMonitor.getHealthForScript(workspaceId, scriptName),
              workspaceGitService,
              github,
              config.pushNotificationSender,
              providerSnapshotManager,
              {
                listen: formatListenTarget(boundListenTarget ?? listenTarget),
                getListenStatus: listeners.refreshStatus,
                isTailscaleEndpoint: listeners.isTailscaleEndpoint,
                setTailscaleEnabled: (enabled, localEndpoint, confirmed) =>
                  daemonConfigStore.setTailscaleEnabled(enabled, localEndpoint, confirmed),
                worktreesRoot: config.worktreesRoot,
                get appBaseUrl() {
                  return appBaseUrl;
                },
                desktopManaged: config.desktopManaged === true,
                getRelayConfig: () => ({
                  ...(relayRuntime?.getConfig() ?? {
                    enabled: daemonConfigStore.get().relay?.enabled ?? relayEnabled,
                    endpoint: relayEndpoint,
                    publicEndpoint: relayPublicEndpoint,
                    useTls: relayUseTls,
                    publicUseTls: relayPublicUseTls,
                  }),
                  requireProtectedSecurity:
                    daemonConfigStore.get().relay?.requireProtectedSecurity !== false,
                }),
              },
              browserToolsBroker,
              hubRelationships,
              workspaceSetupRuntime,
              pluginRuntime,
              orchestrationSkills,
              workspaceLabelService,
              workspaceArchiveOperations,
              config.pushNotifications,
              tunnelManager,
              agentMessageQueueStore,
            );
            pluginRuntime.bindPaseoSessionHost(wsServer);
            // FORK(chat-share): share links carry the same relay offer as pairing links.
            shaseoChatShares.bindOfferSource(() => ({
              paseoHome: config.paseoHome,
              appBaseUrl,
              relay: {
                ...(relayRuntime?.getConfig() ?? {
                  enabled: daemonConfigStore.get().relay?.enabled ?? relayEnabled,
                  endpoint: relayEndpoint,
                  publicEndpoint: relayPublicEndpoint,
                  useTls: relayUseTls,
                  publicUseTls: relayPublicUseTls,
                }),
                requireProtectedSecurity:
                  daemonConfigStore.get().relay?.requireProtectedSecurity === true,
              },
            }));
            await pluginRuntime.start();
            // Scheduled runs open agents, so dispatch waits until plugins have started.
            await scheduleService.start();
            // SHASEO(brain-startup): saved enable+autostart applies once at daemon startup,
            // only for a running built-in. Reads/saves and Remote mode never start a host.
            if (pluginRuntime.catalog().some((plugin) => plugin.id === "shaseo-brain")) {
              void shaseoBrain.applyStartupIntent().catch(() => {
                logger.warn(
                  "Saved Brain startup failed; open Brain settings to start it explicitly",
                );
              });
            }
            providerSnapshotManager.settlePluginProviders();
            connectAgentMessageLifecycle(wsServer.agentMessages, wsServer.agentQueue, (agentId) =>
              wsServer?.evictAgentNotificationState(agentId),
            );
            // Queues are restored before anything can prompt an agent or observe it as finished.
            await wsServer.agentMessages.start({
              waitForResume: (agentId) =>
                restartRecovery.waitForResume(agentId, new AbortController().signal),
            });
            restartRecovery.resumePending();
            await finishSubscriptions.start();
            await changeRequestWatches.start();
            await listeners.apply(config.listen);
            wsServer.beginAcceptingConnections();
            const relaySecurityLogger = logger.child({ module: "relay-security" });
            relayRuntime = createRelayRuntime({
              config: {
                enabled: relayEnabled,
                endpoint: relayEndpoint,
                publicEndpoint: relayPublicEndpoint,
                useTls: relayUseTls,
                publicUseTls: relayPublicUseTls,
              },
              logger,
              attachSocket: (ws, metadata) =>
                admitSecuredRelaySocket(
                  ws,
                  {
                    daemonKeyPair: daemonKeyPair.keyPair,
                    logger: relaySecurityLogger,
                    requireProtectedMode: () =>
                      daemonConfigStore.get().relay?.requireProtectedSecurity !== false,
                  },
                  async (secured) => {
                    if (!wsServer) throw new Error("WebSocket server is not ready");
                    await wsServer.attachExternalSocket(secured.socket, {
                      ...metadata,
                      transport: "relay",
                      securityMode: secured.securityMode,
                    });
                  },
                ),
              serverId,
            });
            daemonConfigStore.onFieldChange("relay.enabled", (value) => {
              // FORK(relay): no shared relay to fall back on; each daemon names its own.
              if (value === true && !relayEndpoint) {
                logger.warn(
                  "Relay enabled without an endpoint: set SHASEO_RELAY_ENDPOINT (or daemon.relay.endpoint) to your own relay",
                );
                return;
              }
              relayRuntime?.setEnabled(value === true);
            });
            await hubRelationships.start();
          };

          logAndResolve().then(resolve, reject);
        };
        httpServer.once("error", onError);
        httpServer.once("listening", onListening);

        if (listenTarget.type === "tcp") {
          httpServer.listen(listenTarget.port, listenTarget.host);
        } else {
          if (listenTarget.type === "socket" && existsSync(listenTarget.path)) {
            unlinkSync(listenTarget.path);
          }
          httpServer.listen(listenTarget.path);
        }
      });

      // Start speech service after listening so synchronous Sherpa native
      // model loading doesn't block the server from accepting connections.
      speechService.start();
      scriptHealthMonitor.start();
    } catch (error) {
      await scheduleService.stop().catch(() => undefined);
      agentMcpTokens.clear();
      localCredential = null;
      await deleteLocalCredential(config.paseoHome);
      unsubscribePluginProviders();
      unsubscribeServiceTunnelStatus();
      await tunnelManager.closeAll().catch(() => undefined);
      unsubscribeObservedUsage();
      await pluginRuntime.stopAllPlugins().catch(() => undefined);
      shaseoSpeech?.close(); // SHASEO(speech)
      await shaseoBrain.close(); // SHASEO(brain-host): release waits/feed; never stop independent host jobs.
      await shaseoEditor.close(); // SHASEO(editor): bounded language-server teardown on startup failure.
      await shaseoKnowledge?.close(); // SHASEO(knowledge): awaited observer teardown.
      await shaseoSchedules?.close(); // SHASEO(schedules): reject pending API admissions before scheduler/target teardown.
      await scheduleService
        .stop()
        .catch((cleanupError) => logger.warn({ err: cleanupError }, "Schedule cleanup failed")); // SHASEO(schedules): revoke target waits before their owning services stop.
      await shaseoArtifacts?.close(); // SHASEO(artifacts): revoke late generation publication.
      await shaseoViews?.close(); // SHASEO(architectural-views): release feeds/cache and bounded renderer children.
      await shaseoWorkflows?.close(); // SHASEO(workflows): settle owned sessions before provider teardown.
      await shaseoKanban?.close(); // SHASEO(kanban): no polling survives daemon startup failure.
      await shaseoIntegrations?.close(); // SHASEO(bitbucket,connectors): release polls, clients and callback listeners.
      await shaseoHostBrowser
        ?.close()
        .catch((cleanupError) =>
          logger.error({ err: cleanupError }, "Host Browser cleanup failed"),
        ); // SHASEO(browser-host)
      await previewManager
        ?.close()
        .catch((cleanupError) =>
          logger.error({ err: cleanupError }, "Preview process cleanup failed"),
        ); // SHASEO(preview): preserve the original startup error.
      await agentProviderRuntime.shutdown().catch(() => undefined);
      await listeners.stop();
      await loopbackAgentEndpoint?.stop().catch(() => undefined);
      if (mainStarted) {
        httpServer.closeAllConnections();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
      await wsServer?.agentMessages.close().catch(() => undefined);
      await timeline.close();
      database.close();
      throw error;
    }
  };

  const stop = async (options?: { keepTerminals?: boolean }) => {
    try {
      const keepTerminals = options?.keepTerminals === true;
      let terminalShutdownError: unknown = null;
      agentMcpTokens.clear();
      localCredential = null;
      await deleteLocalCredential(config.paseoHome);
      // Stop tracking plugin provider registrations before anything tears plugins
      // down, so plugin shutdown cannot withdraw a provider from under an agent
      // that is still open. Plugins themselves are stopped once every session
      // they serve has been closed, further down.
      unsubscribePluginProviders();
      unsubscribeObservedUsage();
      unsubscribeServiceTunnelStatus();
      await hubRelationships.stop();
      workspaceReconciliation.dispose();
      scriptHealthMonitor.stop();
      unsubscribeIdleRuntimeCleanup();
      await idleRuntimeCleanup.close();
      // Freeze both ingress and registration before taking the agent closure snapshot.
      wsServer?.prepareForShutdown();
      await shaseoSchedules?.close(); // SHASEO(schedules): no API admission survives shutdown; owning jobs are stopped below.
      await scheduleService
        .stop()
        .catch((error) => logger.warn({ err: error }, "Schedule cleanup failed")); // SHASEO(schedules): stop the clock and revoke publication before target/provider teardown.
      await shaseoWorkflows?.close(); // SHASEO(workflows): close only owned runs before Paseo takes its agent shutdown snapshot.
      await changeRequestWatches.close();
      await finishSubscriptions.close();
      // Queued messages stay saved. Only a dispatch already in flight is given time to commit.
      await withTimeout({
        promise: wsServer?.agentMessages.close() ?? Promise.resolve(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "finish agent message dispatches",
      }).catch((error) =>
        logger.warn({ err: error }, "Agent message dispatches did not finish before shutdown"),
      );
      agentManager.prepareForShutdown();
      await restartRecovery.captureRunningAgents();
      await closeAllAgents(logger, agentManager);
      await withTimeout({
        promise: pluginRuntime.drainEvents(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "drain plugin lifecycle events",
      }).catch((error) => logger.warn({ err: error }, "Plugin lifecycle events did not finish"));
      let shutdownFlushTimedOut = false;
      await withTimeout({
        promise: agentManager.flushForShutdown(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "flush agent shutdown tasks",
      }).catch((error) => {
        shutdownFlushTimedOut = true;
        logger.warn({ err: error }, "Agent shutdown tasks did not finish before provider shutdown");
      });
      await shaseoActivity.flush().catch(
        (error: unknown) => logger.warn({ err: error }, "Failed to flush Shaseo activity"), // SHASEO(activity)
      );
      await shaseoChatShares.close(); // FORK(chat-share)
      await shaseoChatSearch.close().catch((error: unknown) => {
        // SHASEO(chat-search)
        logger.warn({ err: error }, "Chat search shutdown did not finish");
      });
      detachAgentStoragePersistence();
      await agentStorage.flush().catch(() => undefined);
      await agentProviderRuntime.shutdown();
      if (shutdownFlushTimedOut) {
        await withTimeout({
          promise: agentManager.flushForShutdown(),
          timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
          label: "flush agent shutdown tasks after provider shutdown",
        }).catch((error) =>
          logger.warn(
            { err: error },
            "Agent shutdown tasks did not finish after provider shutdown",
          ),
        );
        await agentStorage.flush().catch(() => undefined);
      }
      await withTimeout({
        promise: tunnelManager.closeAll(),
        timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
        label: "close active tunnels",
      }).catch((error) => logger.warn({ err: error }, "Failed to close active tunnels"));
      await pluginRuntime.stopAllPlugins();
      await shaseoBrain.close(); // SHASEO(brain-host)
      await shaseoEditor.close(); // SHASEO(editor): language servers and observation waits share the daemon lifetime.
      await shaseoKnowledge?.close(); // SHASEO(knowledge)
      await shaseoArtifacts?.close(); // SHASEO(artifacts)
      await shaseoViews?.close(); // SHASEO(architectural-views)
      await shaseoKanban?.close(); // SHASEO(kanban)
      await shaseoIntegrations?.close(); // SHASEO(bitbucket,connectors)
      await shaseoHostBrowser
        ?.close()
        .catch((error) => logger.error({ err: error }, "Host Browser cleanup failed")); // SHASEO(browser-host)
      await previewManager
        ?.close()
        .catch((error) =>
          logger.error(
            { err: error },
            "Preview process cleanup failed; some owned children may remain",
          ),
        ); // SHASEO(preview): report ownership uncertainty while continuing daemon cleanup.
      try {
        if (keepTerminals) {
          await terminalManager.detach();
          logger.info("Terminals left running for the next daemon");
        } else {
          await terminalManager.closeTerminals();
        }
      } catch (error) {
        // Finish the rest of the shutdown, then report it: the supervisor and `daemon stop`
        // retry the cleanup from the record the reaper kept.
        terminalShutdownError = error;
        logger.error({ err: error }, "Terminal shutdown failed");
      }
      shaseoSpeech?.close(); // SHASEO(speech): abort owned playback before releasing the shared engine.
      await speechService.stop();
      await relayRuntime?.stop().catch(() => undefined);
      await listeners.stop();
      if (wsServer) {
        await wsServer.close();
      }
      forgeResolver.dispose();
      await loopbackAgentEndpoint?.stop();
      // Force-drop remaining sockets so httpServer.close() resolves promptly.
      // We've already closed wsServer (which sent ws-layer close frames) and
      // stopped every other service, so anything still attached is a TCP
      // socket whose higher-level shutdown hasn't fully released it (e.g.
      // upgraded WS sockets in the closing handshake, or HTTP keep-alive
      // sockets in CLOSE_WAIT). closeIdleConnections() does not catch
      // upgraded sockets, so we use closeAllConnections() here.
      httpServer.closeAllConnections();
      await new Promise<void>((resolve) => {
        httpServer.close(() => resolve());
      });
      // Clean up socket files
      if (listenTarget.type === "socket" && existsSync(listenTarget.path)) {
        unlinkSync(listenTarget.path);
      }
      if (terminalShutdownError) {
        throw terminalShutdownError;
      }
    } finally {
      // A failed shutdown step must not leave paseo.db open for the next daemon.
      await timeline.close();
      database.close();
    }
  };

  return {
    config,
    agentManager,
    agentStorage,
    terminalManager,
    tunnelManager,
    scriptRuntimeStore,
    browserToolsBroker,
    start,
    stop,
    getListenTarget: () => boundListenTarget,
    getServerId: () => serverId,
  };
}

/**
 * Closing an agent asks its provider to close the session and waits for the
 * answer. A provider that never answers must not hold the daemon open, so a
 * close that outlives this deadline is abandoned; `agentProviderRuntime`
 * shutdown runs next and rejects the request that was still pending.
 */
const AGENT_CLOSE_TIMEOUT_MS = 5_000;

async function closeAllAgents(logger: Logger, agentManager: AgentManager): Promise<void> {
  const agents = agentManager.listAgents({ includeInternal: true });
  await Promise.all(
    agents.map(async (agent) => {
      try {
        await withTimeout({
          promise: agentManager.closeAgent(agent.id),
          timeoutMs: AGENT_CLOSE_TIMEOUT_MS,
          label: `close agent ${agent.id}`,
        });
      } catch (err) {
        logger.error({ err, agentId: agent.id }, "Failed to close agent");
      }
    }),
  );
}

export function connectIdleRuntimeCleanupConfig(
  store: DaemonConfigStore,
  cleanup: Pick<ReturnType<typeof createIdleRuntimeCleanup>, "setEnabled">,
): () => void {
  cleanup.setEnabled(store.get().idleRuntimeCleanup !== false);
  return store.onFieldChange("idleRuntimeCleanup", (value) => cleanup.setEnabled(value !== false));
}
