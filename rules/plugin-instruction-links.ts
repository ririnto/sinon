import { realpathSync } from "node:fs";
import path from "node:path";

import type { Rule } from "markdownlint";
import { decodeString } from "micromark-util-decode-string";
import { normalizeUri } from "micromark-util-sanitize-uri";

const escapes = (root: string, target: string): boolean => {
  const relative = path.relative(root, target);
  return (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
};

/**
 * Require both the spelled path and the resolved destination to stay inside the plugin.
 * Use Micromark's destination semantics before applying filesystem rules.
 * Native resolution must see parent segments before they are collapsed across symlinks.
 */
const instructionLinks: Rule = {
  description: "Packaged instruction links must resolve inside their plugin",
  function: ({ name, parsers }, onError) => {
    const repository = process.cwd();
    const [directory, plugin, surface] = path
      .relative(repository, name)
      .split(path.sep);
    if (
      directory === "plugins" &&
      plugin &&
      ["agents", "docs", "references", "skills"].includes(surface ?? "")
    ) {
      const root = path.join(repository, "plugins", plugin);
      const pending = [...(parsers.micromark?.tokens ?? [])];
      for (let token = pending.pop(); token; token = pending.pop()) {
        if (
          token.type !== "resourceDestinationString" &&
          token.type !== "definitionDestinationString"
        ) {
          for (const child of token.type === "image"
            ? token.children.filter(({ type }) => type !== "label")
            : token.children) {
            pending.push(child);
          }
        } else {
          const link = normalizeUri(decodeString(token.text));
          if (!/^(?:[a-z][a-z\d+.-]*:|\/|#)/iu.test(link)) {
            const [target] = link.split(/[?#]/u, 1);
            if (target) {
              let detail: string | undefined;
              try {
                const decoded = decodeURIComponent(target);
                const spelled = path.isAbsolute(decoded)
                  ? decoded
                  : `${path.dirname(name)}${path.sep}${decoded}`;
                if (escapes(root, spelled)) {
                  detail = `The linked path names a location outside its plugin: ${target}.`;
                } else {
                  const destination = realpathSync.native(spelled);
                  if (
                    escapes(realpathSync.native(repository), destination) ||
                    escapes(realpathSync.native(root), destination)
                  ) {
                    detail = `The linked path resolves outside its plugin: ${target}.`;
                  }
                }
              } catch {
                detail = `Expected an existing packaged path: ${target}.`;
              }
              if (detail !== undefined) {
                onError({ detail, lineNumber: token.startLine });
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
