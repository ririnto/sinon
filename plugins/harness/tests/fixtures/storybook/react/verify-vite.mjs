import { createServer } from "vite";

import config from "./.storybook/main.ts";

const server = await createServer({
  ...(await config.viteFinal({})),
  appType: "custom",
  configFile: false,
  server: { middlewareMode: true }
});
try {
  const transformed = await server.transformRequest(
    "/src/compiler-fixture.tsx"
  );
  if (!transformed?.code.includes("react_compiler-runtime")) {
    throw new Error("Expected React Compiler runtime in the React transform.");
  }
} finally {
  await server.close();
}
