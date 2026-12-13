// SHASEO(editor): the file editor's shortcuts on Paseo's action and keybinding registries. Each editor
// command is a `shaseo/editor.*` action the focused editor handles; its bindings keep their shipped
// ids so stored user overrides still apply. Registered before Paseo's own bindings, so a focused
// editor command wins over a general shortcut on the same keys.
import type { ActionDefinitionInput } from "@/actions";
import type { KeybindingInput, KeyboardFocusScope } from "@/keyboard";
import type { EditorKeyAction } from "./contracts";
import {
  EDITOR_SHORTCUT_BINDINGS,
  EDITOR_SHORTCUT_COMMANDS,
  type EditorShortcutActionId,
} from "./definitions";

const PREFIX = "shaseo/";

export function editorActionId(action: EditorShortcutActionId): string {
  return `${PREFIX}${action}`;
}

/** The editor command a `shaseo/editor.*` action runs, or `undefined` for any other action. */
export function editorCommandFor(actionId: string): EditorKeyAction | undefined {
  if (!actionId.startsWith(PREFIX)) return undefined;
  return EDITOR_SHORTCUT_COMMANDS[actionId.slice(PREFIX.length)];
}

type EditorBindingRow = (typeof EDITOR_SHORTCUT_BINDINGS)[number];

function helpOf(row: EditorBindingRow) {
  return "help" in row ? row.help : undefined;
}

const MARKDOWN_COMBOS = new Set<string>(
  EDITOR_SHORTCUT_BINDINGS.flatMap((row) =>
    row.when.focusScope === "markdown-editor" ? [row.combo] : [],
  ),
);

// A code-editor binding also applies while a Markdown file is focused, as it did before, unless a
// Markdown command owns the same keys there (Mod+B is Bold in Markdown, Go to definition in code).
function focusScopes(row: EditorBindingRow): readonly KeyboardFocusScope[] {
  if (row.when.focusScope === "markdown-editor") return ["markdown-editor"];
  return MARKDOWN_COMBOS.has(row.combo) ? ["code-editor"] : ["code-editor", "markdown-editor"];
}

const ALL_FOCUS_SCOPES: readonly KeyboardFocusScope[] = [
  "terminal",
  "message-input",
  "command-center",
  "editable",
  "browser",
  "code-editor",
  "markdown-editor",
  "other",
];

/**
 * Focus scopes for a Paseo binding whose keys the editor takes over while focused (Cmd/Ctrl+K is
 * Insert link in Markdown, Cmd/Ctrl+B is Bold or Go to definition), so the two never collide.
 */
export function outsideEditor(
  ...taken: readonly ("code-editor" | "markdown-editor")[]
): readonly KeyboardFocusScope[] {
  return ALL_FOCUS_SCOPES.filter((scope) => !(taken as readonly string[]).includes(scope));
}

export const EDITOR_ACTION_IDS: readonly string[] = [
  ...new Set(EDITOR_SHORTCUT_BINDINGS.map((row) => editorActionId(row.action))),
];

export const EDITOR_ACTIONS: readonly ActionDefinitionInput[] = EDITOR_ACTION_IDS.map((id) => {
  const row = EDITOR_SHORTCUT_BINDINGS.find((entry) => editorActionId(entry.action) === id);
  const help = row ? helpOf(row) : undefined;
  return { id, title: help?.label ?? id };
});

export const EDITOR_KEYBINDINGS: readonly KeybindingInput[] = EDITOR_SHORTCUT_BINDINGS.map(
  (row) => ({
    id: row.id,
    actionId: editorActionId(row.action),
    combo: row.combo,
    when: { focusScope: focusScopes(row) },
  }),
);

/** The action a shortcut-help id named, for menus that show an editor command's keys. */
export function editorActionForHelpId(helpId: string): string | null {
  const row = EDITOR_SHORTCUT_BINDINGS.find((entry) => helpOf(entry)?.id === helpId);
  return row ? editorActionId(row.action) : null;
}

function sectionRows(section: "editor" | "markdown-editor") {
  return EDITOR_SHORTCUT_BINDINGS.flatMap((row) => {
    const help = helpOf(row);
    return help && help.section === section
      ? [{ actionId: editorActionId(row.action), labelKey: help.label }]
      : [];
  });
}

/** Settings → Shortcuts and the shortcuts dialog list these after Paseo's sections. */
export const EDITOR_SHORTCUT_SECTIONS = [
  { id: "editor", titleKey: "File Editor", rows: sectionRows("editor") },
  { id: "markdown-editor", titleKey: "Markdown Editor", rows: sectionRows("markdown-editor") },
] as const;
