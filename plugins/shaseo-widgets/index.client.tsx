import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  ChatWidget,
  readWidgetPayload,
  widgetPayloadSchema,
} from "@getpaseo/plugin/client/shaseo-widgets";

export default function contribute(client: PluginClientContext) {
  const render = client.addTimelineRenderer({
    kind: "shaseo-widget",
    version: 1,
    schema: widgetPayloadSchema,
    Component: ChatWidget,
  });
  const transform = client.addTimelineTransformer({
    id: "shaseo-inline-widgets",
    query: { itemType: "tool_call" },
    transform: ({ item }) => {
      if (item.status === "failed" || item.status === "canceled") return;
      const data = readWidgetPayload(item.metadata);
      if (!data) return;
      return { items: [{ type: "plugin", kind: "shaseo-widget", version: 1, data }] };
    },
  });
  return async () => {
    await transform();
    await render();
  };
}
