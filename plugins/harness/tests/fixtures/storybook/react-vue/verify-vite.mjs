import { isValidElement } from "react";
import { createServer } from "vite";
import { createSSRApp, isVNode } from "vue";
import { renderToString } from "vue/server-renderer";

import config from "./.storybook/main.ts";

const overrides = await config.viteFinal({});
const server = await createServer({
  ...overrides,
  appType: "custom",
  configFile: false,
  server: { middlewareMode: true }
});
try {
  const story = await server.ssrLoadModule("/src/button.stories.tsx");
  const reactElement = story.default.component({ label: "React verified" });
  if (
    !isValidElement(reactElement) ||
    reactElement.props.children !== "React verified"
  ) {
    throw new Error("Expected a React element from the React story.");
  }
  const vueModule = await server.ssrLoadModule("/src/vue-thing.tsx");
  const vueNode = vueModule.VueThing.setup({ label: "Vue verified" })();
  if (!isVNode(vueNode)) {
    throw new Error("Expected a Vue VNode from the Vue TSX component.");
  }
  const html = await renderToString(createSSRApp({ render: () => vueNode }));
  if (html !== "<span>Vue verified</span>") {
    throw new Error(`Unexpected Vue output: ${html}`);
  }
} finally {
  await server.close();
}
