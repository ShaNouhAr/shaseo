// FORK(usage-labels)
import { describe, expect, it } from "vitest";
import { periodSuffix } from "./period";

describe("usage period suffix", () => {
  it("names the window after the percent, in French or English", () => {
    expect(periodSuffix("5h", "fr")).toBe("/5h");
    expect(periodSuffix("wk", "fr")).toBe("/hebdo");
    expect(periodSuffix("mo", "fr-FR")).toBe("/mois");
    expect(periodSuffix("wk", "en")).toBe("/wk");
    expect(periodSuffix("", "fr")).toBe("");
  });
});
