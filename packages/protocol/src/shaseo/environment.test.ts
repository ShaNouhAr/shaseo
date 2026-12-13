import { describe, expect, it } from "vitest";
import { applyShaseoEnvironment } from "./environment.js";

describe("applyShaseoEnvironment", () => {
  it("maps SHASEO_* variables onto their PASEO_* names", () => {
    const env: Record<string, string | undefined> = {
      SHASEO_HOME: "/data/shaseo",
      SHASEO_LISTEN: "127.0.0.1:6788",
    };
    applyShaseoEnvironment(env);
    expect(env.PASEO_HOME).toBe("/data/shaseo");
    expect(env.PASEO_LISTEN).toBe("127.0.0.1:6788");
  });

  it("keeps a PASEO_* value that is already set", () => {
    const env: Record<string, string | undefined> = {
      SHASEO_HOME: "/shell/shaseo",
      PASEO_HOME: "/spawned/agent/home",
    };
    applyShaseoEnvironment(env);
    expect(env.PASEO_HOME).toBe("/spawned/agent/home");
  });

  it("keeps the SHASEO_* names that Shaseo modules read directly", () => {
    const env: Record<string, string | undefined> = { SHASEO_BRAIN_PORT: "7000" };
    applyShaseoEnvironment(env);
    expect(env.SHASEO_BRAIN_PORT).toBe("7000");
    expect(env.PASEO_BRAIN_PORT).toBe("7000");
  });

  it("leaves unrelated and unset variables alone", () => {
    const env: Record<string, string | undefined> = { PATH: "/bin", SHASEO_EMPTY: undefined };
    applyShaseoEnvironment(env);
    expect(env).toEqual({ PATH: "/bin", SHASEO_EMPTY: undefined });
  });
});
