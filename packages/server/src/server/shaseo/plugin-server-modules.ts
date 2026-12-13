import * as openai from "@getpaseo/plugin/server/shaseo-openai";
import * as brain from "@getpaseo/plugin/server/shaseo-brain";
import * as kanbanHost from "@getpaseo/plugin/server/shaseo-kanban";
import * as kanban from "@getpaseo/plugin/shaseo/kanban";
import * as openaiSettings from "@getpaseo/plugin/shaseo/openai-settings";
import * as atlassian from "@getpaseo/plugin/shaseo/atlassian-settings";
import * as bitbucket from "@getpaseo/plugin/shaseo/bitbucket-connections";
import * as connectors from "@getpaseo/plugin/shaseo/connectors";
import * as context from "@getpaseo/plugin/shaseo/context-management";
import * as knowledge from "@getpaseo/plugin/shaseo/project-knowledge";
import * as workflows from "@getpaseo/plugin/shaseo/workflows";
import * as schedules from "@getpaseo/plugin/shaseo/schedules";

/** Shaseo SDK namespace objects, supplied only after the host's client-only check.
 * These are the same public contracts and host libraries as the package exports,
 * not a second evaluator, permission layer, or copy of feature state. */
export const shaseoPluginServerModules: ReadonlyMap<string, unknown> = new Map<string, unknown>([
  ["@getpaseo/plugin/server/shaseo-openai", openai],
  ["@getpaseo/plugin/server/shaseo-brain", brain],
  ["@getpaseo/plugin/server/shaseo-kanban", kanbanHost],
  ["@getpaseo/plugin/shaseo/kanban", kanban],
  ["@getpaseo/plugin/shaseo/openai-settings", openaiSettings],
  ["@getpaseo/plugin/shaseo/atlassian-settings", atlassian],
  ["@getpaseo/plugin/shaseo/bitbucket-connections", bitbucket],
  ["@getpaseo/plugin/shaseo/connectors", connectors],
  ["@getpaseo/plugin/shaseo/context-management", context],
  ["@getpaseo/plugin/shaseo/project-knowledge", knowledge],
  ["@getpaseo/plugin/shaseo/workflows", workflows],
  ["@getpaseo/plugin/shaseo/schedules", schedules],
]);
