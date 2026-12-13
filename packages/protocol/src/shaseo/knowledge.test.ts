import { expect, it } from "vitest";
import { ServerInfoStatusPayloadSchema } from "../messages.js";

it("accepts old daemon snapshots with no Knowledge capability instead of inventing support", () => {
  const minimal = { status: "server_info", serverId: "legacy-host" };
  expect(ServerInfoStatusPayloadSchema.parse(minimal).features).toBeUndefined();
  const old = ServerInfoStatusPayloadSchema.parse({
    ...minimal,
    features: { pluginSettings: true },
  });
  expect(old.features?.shaseoKnowledge).toBeUndefined();
  expect(old.features?.shaseoKnowledgeRefinement).toBeUndefined();
});

it("keeps snapshots with the additive Knowledge capability parseable by the prior feature shape", () => {
  const oldFeatures = ServerInfoStatusPayloadSchema.in.shape.features
    .unwrap()
    .omit({ shaseoKnowledge: true, shaseoKnowledgeRefinement: true });
  const prior = ServerInfoStatusPayloadSchema.in.extend({ features: oldFeatures.optional() });
  const snapshot = {
    status: "server_info",
    serverId: "updated-host",
    features: { pluginSettings: true, shaseoKnowledge: true, shaseoKnowledgeRefinement: true },
  };
  expect(prior.parse(snapshot).features?.pluginSettings).toBe(true);
  expect(ServerInfoStatusPayloadSchema.parse(snapshot).features?.shaseoKnowledge).toBe(true);
  expect(ServerInfoStatusPayloadSchema.parse(snapshot).features?.shaseoKnowledgeRefinement).toBe(
    true,
  );
  expect(
    ServerInfoStatusPayloadSchema.parse({ ...snapshot, features: { shaseoKnowledge: false } })
      .features?.shaseoKnowledge,
  ).toBe(false);
});
