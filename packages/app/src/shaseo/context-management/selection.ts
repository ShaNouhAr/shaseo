import type { ContextCategory } from "@getpaseo/plugin/shaseo/context-management";
export interface ContextSourceSelection {
  nodeId: string | null;
  category: ContextCategory | null;
  findingId?: string;
  sourceRevision?: string;
  line?: number;
  lineEnd?: number;
}
