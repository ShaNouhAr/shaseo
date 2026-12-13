/** Canonical injected library. The daemon supplies all filesystem/forge effects. */
export {
  createKanbanHandlers,
  createKanbanServerContribution,
} from "../shaseo/kanban/server/contribution.js";
export { prepareTargetUpdate, readProjectTarget } from "../shaseo/kanban/server/project-config.js";
export type {
  ProjectSnapshot,
  ProjectBoardPort,
  GitHubReadPort,
} from "../shaseo/kanban/server/ports.js";
export {
  discoverRepositoryDocument,
  resolveNumberDocument,
  readFieldsDocument,
  readItemsDocument,
} from "../shaseo/kanban/server/github-documents.js";
