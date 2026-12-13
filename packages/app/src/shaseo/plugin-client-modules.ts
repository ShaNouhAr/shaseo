import * as openai from "@getpaseo/plugin/shaseo/openai-settings";
import * as speech from "@getpaseo/plugin/shaseo/speech"; // SHASEO(speech)
import * as speechUi from "./speech/bridge"; // SHASEO(speech)
import * as kanban from "@getpaseo/plugin/shaseo/kanban";
import * as atlassian from "@getpaseo/plugin/shaseo/atlassian-settings";
import * as bitbucket from "@getpaseo/plugin/shaseo/bitbucket-connections";
import * as bitbucketUi from "./bitbucket/bridge";
import * as connectors from "@getpaseo/plugin/shaseo/connectors";
import * as connectorUi from "./connectors/bridge";
import * as knowledge from "@getpaseo/plugin/shaseo/project-knowledge";
import * as context from "@getpaseo/plugin/shaseo/context-management";
import * as knowledgeUi from "./knowledge/bridge";
import * as preview from "@getpaseo/plugin/shaseo/preview";
import * as hostBrowser from "@getpaseo/plugin/shaseo/host-browser";
import * as previewUi from "./preview/bridge";
import * as artifacts from "@getpaseo/plugin/shaseo/artifacts";
import * as artifactUi from "./artifacts/bridge";
import * as views from "@getpaseo/plugin/shaseo/architectural-views"; // SHASEO(architectural-views)
import * as viewUi from "./architectural-views/bridge"; // SHASEO(architectural-views): lazy trusted presentation only.
import * as workflows from "@getpaseo/plugin/shaseo/workflows"; // SHASEO(workflows)
import * as schedules from "@getpaseo/plugin/shaseo/schedules"; // SHASEO(schedules)
import * as workflowUi from "./workflows/bridge"; // SHASEO(workflows)
import * as scheduleUi from "./schedules/bridge"; // SHASEO(schedules): lazy trusted settings bridge, original navigation retained.
import * as visualizerUi from "./visualizer/bridge"; // SHASEO(visualizer): lazy presentation, canonical Paseo session owner.

import * as widgetUi from "./widgets/bridge"; // SHASEO(widgets)
import * as suggestedTaskUi from "./suggested-tasks/bridge"; // SHASEO(suggested-tasks)
import * as suggestedTask from "@getpaseo/plugin/shaseo/suggested-task"; // SHASEO(suggested-tasks)

const shared = new Map<string, unknown>([
  ["@getpaseo/plugin/shaseo/speech", speech],
  ["@getpaseo/plugin/shaseo/suggested-task", suggestedTask], // SHASEO(suggested-tasks)
  ["@getpaseo/plugin/shaseo/connectors", connectors],
  ["@getpaseo/plugin/shaseo/artifacts", artifacts],
  ["@getpaseo/plugin/shaseo/architectural-views", views],
  ["@getpaseo/plugin/shaseo/workflows", workflows],
  ["@getpaseo/plugin/shaseo/schedules", schedules], // SHASEO(schedules)
  ["@getpaseo/plugin/shaseo/preview", preview],
  ["@getpaseo/plugin/shaseo/host-browser", hostBrowser],
  ["@getpaseo/plugin/shaseo/openai-settings", openai],
  ["@getpaseo/plugin/shaseo/kanban", kanban],
  ["@getpaseo/plugin/shaseo/atlassian-settings", atlassian],
  ["@getpaseo/plugin/shaseo/bitbucket-connections", bitbucket],
  ["@getpaseo/plugin/shaseo/project-knowledge", knowledge],
  ["@getpaseo/plugin/shaseo/context-management", context],
]);
// SHASEO(visualizer): explicit plugin/module pairs keep trusted UI bridges private
// without extending a branch chain whenever another built-in is restored.
const builtinUi = new Map<string, ReadonlyMap<string, unknown>>([
  ["shaseo-widgets", new Map([["@getpaseo/plugin/client/shaseo-widgets", widgetUi]])],
  [
    "shaseo-suggested-tasks",
    new Map([["@getpaseo/plugin/client/shaseo-suggested-tasks", suggestedTaskUi]]),
  ],
  ["shaseo-visualizer", new Map([["@getpaseo/plugin/client/shaseo-visualizer", visualizerUi]])],
  [
    "shaseo-architectural-views",
    new Map([["@getpaseo/plugin/client/shaseo-architectural-views", viewUi]]),
  ],
  ["shaseo-schedules", new Map([["@getpaseo/plugin/client/shaseo-schedules", scheduleUi]])],
  ["shaseo-workflows", new Map([["@getpaseo/plugin/client/shaseo-workflows", workflowUi]])],
  ["shaseo-speech", new Map([["@getpaseo/plugin/client/shaseo-speech", speechUi]])],
  [
    "shaseo-integrations",
    new Map<string, unknown>([
      ["@getpaseo/plugin/client/shaseo-connectors", connectorUi],
      ["@getpaseo/plugin/client/shaseo-bitbucket", bitbucketUi],
    ]),
  ],
  ["shaseo-artifacts", new Map([["@getpaseo/plugin/client/shaseo-artifacts", artifactUi]])],
  ["shaseo-browser", new Map([["@getpaseo/plugin/client/shaseo-preview", previewUi]])],
  [
    "shaseo-project-knowledge",
    new Map([["@getpaseo/plugin/client/shaseo-knowledge", knowledgeUi]]),
  ],
]);
/** Public structural contracts are shared; private UI bridges are built-in-only. */
export function shaseoClientModule(pluginId: string, name: string): unknown {
  return builtinUi.get(pluginId)?.get(name) ?? shared.get(name);
}
