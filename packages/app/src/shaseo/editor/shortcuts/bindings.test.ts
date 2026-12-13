import { describe, expect, it } from "vitest";
import { buildShortcutSections, createCoreRegistries } from "@/core-actions";
import { createRecordingCoreRegistries } from "@/core-actions/testing";
import type { KeyboardFocusScope } from "@/keyboard";
import type { ShortcutOverrides } from "@/keyboard/shortcut-override-store";
import { buildEditorKeyBindings } from "./bindings";

function bindings(overrides: ShortcutOverrides = {}) {
  const core = createCoreRegistries();
  core.keybindings.setOverrides(overrides);
  return core.keybindings.getBindings();
}

function pressCtrlB(focusScope: KeyboardFocusScope): string | undefined {
  const core = createRecordingCoreRegistries();
  core.keybindings.dispatchKeyDown(
    {
      key: "b",
      code: "KeyB",
      ctrlKey: true,
      altKey: false,
      metaKey: false,
      shiftKey: false,
      repeat: false,
    },
    { isMac: false, usesDesktopBindings: true, focusScope, commandCenterOpen: false },
  );
  return core.ranIds()[0];
}

describe("editor shortcuts on the action and keybinding registries", () => {
  it("keeps general navigation outside the editor and gives the focused Markdown command priority", () => {
    expect(pressCtrlB("other")).toBe("paseo/sidebar.toggle.left");
    expect(pressCtrlB("code-editor")).toBe("shaseo/editor.goToDefinition");
    expect(pressCtrlB("markdown-editor")).toBe("shaseo/editor.markdown.bold");
    const sections = buildShortcutSections({
      bindings: bindings(),
      platform: { isMac: false, usesDesktopBindings: true },
      translate: (key) => key,
    });
    expect(
      sections.find((section) => section.id === "editor")?.rows.map((row) => row.id),
    ).toContain("shaseo/editor.renameSymbol");
  });
  it("ships no binding that collides with another one", () => {
    const { keybindings } = createCoreRegistries();
    for (const mac of [true, false]) {
      expect(keybindings.getConflicts({ mac, desktop: true })).toEqual([]);
    }
    keybindings.dispose();
  });
  it("retains old binding identities, unassignment, function-key aliases and every step of a rebound chord", () => {
    const keys = buildEditorKeyBindings(
      bindings({ "editor-save-mod-s": "Ctrl+K Ctrl+S", "editor-find-mod-f": null }),
    );
    expect(keys).toContainEqual({ action: "save", key: "Ctrl-k Ctrl-s" });
    expect(keys.some((binding) => binding.action === "find")).toBe(false);
    expect(keys).toContainEqual({ action: "goToDefinition", key: "F12" });
  });
  it("honors a chord prefix without giving CodeMirror a conflicting regular key", () => {
    const keys = buildEditorKeyBindings(bindings({ "editor-save-mod-s": "Mod+B X" }));
    expect(keys).toContainEqual({ action: "save", key: "Mod-b x" });
    expect(keys.some((binding) => binding.key === "Mod-b")).toBe(false);
  });
  it("uses the app platform for Mod and leaves Paseo Find-next available", () => {
    const mac = buildEditorKeyBindings(bindings(), { isMac: true });
    const other = buildEditorKeyBindings(bindings(), { isMac: false });
    expect(mac).toContainEqual({ action: "find", key: "Meta-f" });
    expect(mac.some((binding) => binding.key === "Ctrl-f")).toBe(false);
    expect(other).toContainEqual({ action: "find", key: "Ctrl-f" });
    expect(other).toContainEqual({ action: "goToLine", key: "Alt-g" });
    expect(other.some((binding) => binding.key === "Ctrl-g")).toBe(false);
    expect(
      buildEditorKeyBindings(bindings({ "editor-find-mod-f": "Ctrl+F" }), { isMac: true }),
    ).toContainEqual({ action: "find", key: "Ctrl-f" });
  });
});
