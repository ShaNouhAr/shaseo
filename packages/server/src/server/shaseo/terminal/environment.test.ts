import { expect, it } from "vitest";
import { shaseoTerminalEnvironment } from "./environment.js";
it("keeps Paseo identity while exposing the original Shaseo session names to user shell integrations", () => {
  const source = {
    PASEO_WORKSPACE_ID: "workspace",
    PASEO_TERMINAL_ID: "terminal",
    PASEO_ACTIVITY_TOKEN: "session-token",
    PASEO_HOOK_CLI: "/host/bin/shaseo",
    SHASEO_WORKSPACE_ID: "parent-workspace",
    SHASEO_CUSTOM: "user-setting",
  };
  expect(shaseoTerminalEnvironment(source)).toEqual({
    ...source,
    SHASEO_WORKSPACE_ID: "workspace",
    SHASEO_TERMINAL_ID: "terminal",
    SHASEO_ACTIVITY_TOKEN: "session-token",
    SHASEO_HOOK_CLI: "/host/bin/shaseo",
  });
  expect(source.SHASEO_WORKSPACE_ID).toBe("parent-workspace");
});
it("does not leak stale parent session metadata into an unrelated child session", () => {
  expect(
    shaseoTerminalEnvironment({
      SHASEO_WORKSPACE_ID: "parent",
      SHASEO_ACTIVITY_TOKEN: "stale",
      SHASEO_CUSTOM: "keep",
    }),
  ).toEqual({ SHASEO_CUSTOM: "keep" });
});
