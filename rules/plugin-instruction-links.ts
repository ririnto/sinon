import path from "node:path";

import type { Rule } from "markdownlint";

/**
 * Keep relative Markdown links in packaged instructions within the plugin.
 */
const instructionLinks: Rule = {
  description: "Packaged instruction links must stay inside their plugin",
  function: ({ name, parsers }, onError) => {
    const [directory, plugin, surface] = path
      .relative(process.cwd(), name)
      .split(path.sep);
    if (
      directory === "plugins" &&
      plugin &&
      ["agents", "docs", "references", "skills"].includes(surface ?? "")
    ) {
      const root = path.resolve("plugins", plugin);
      const pending = [...(parsers.micromark?.tokens ?? [])];
      for (let token = pending.pop(); token; token = pending.pop()) {
        if (
          token.type !== "resourceDestination" &&
          token.type !== "definitionDestination"
        ) {
          for (const child of token.children) {
            pending.push(child);
          }
        } else {
          const link = token.text.replaceAll(/^<|>$/gu, "");
          if (!/^(?:[a-z][a-z\d+.-]*:|\/|#)/iu.test(link)) {
            const [target] = link.split(/[?#]/u, 1);
            if (target) {
              const relative = path.relative(
                root,
                path.resolve(
                  path.dirname(name),
                  target.replaceAll(/%2e/giu, ".").replaceAll(/%2f/giu, "/")
                )
              );
              if (relative === ".." || relative.startsWith(`..${path.sep}`)) {
                onError({
                  detail:
                    "Move the linked instruction into the same plugin or link to an external source for attribution only.",
                  lineNumber: token.startLine
                });
              }
            }
          }
        }
      }
    }
  },
  names: ["docs/plugin-instruction-links"],
  parser: "micromark",
  tags: ["docs", "links"]
};

export default instructionLinks;
