import { lstatSync, readlinkSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { MicromarkToken, MicromarkTokenType, Rule } from "markdownlint";
import { micromark } from "micromark";
import { normalizeIdentifier } from "micromark-util-normalize-identifier";

const escapes = (root: string, target: string): boolean => {
  const relative = path.relative(root, target);
  return (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
};

const separators = path.sep === "\\" ? /[/\\]/u : /\//u;

const rootedTail = (root: string, target: string): string | undefined => {
  const comparable = path.sep === "\\" ? target.replaceAll("/", "\\") : target;
  if (comparable === root) {
    return "";
  }
  return comparable.startsWith(`${root}${path.sep}`)
    ? comparable.slice(root.length + 1)
    : undefined;
};

/**
 * Locate the physical plugin root in an absolute symlink target without
 * collapsing the steps that follow it (for example after macOS's /var alias).
 */
const absoluteTail = (
  physicalRoot: string,
  target: string
): string | undefined => {
  const anchor = path.parse(target).root;
  const parts = target.slice(anchor.length).split(separators);
  let prefix = anchor;
  try {
    for (const [index, part] of parts.entries()) {
      const ancestor = realpathSync.native(prefix);
      if (ancestor === physicalRoot) {
        return parts.slice(index).join(path.sep);
      }
      if (escapes(ancestor, physicalRoot)) {
        return undefined;
      }
      prefix += `${part}${path.sep}`;
    }
    return realpathSync.native(prefix) === physicalRoot ? "" : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Follow each native component without normalizing away parent segments.
 * Walk symlink expansions too: an alias can leave and re-enter within one prefix.
 */
const outsideNativePrefix = (
  root: string,
  physicalRoot: string,
  spelled: string
): string | undefined => {
  const relative = rootedTail(root, spelled);
  if (relative === undefined) {
    return spelled;
  }
  const parts = relative.split(separators);
  let directory = physicalRoot;
  let followed = 0;
  for (const [index, part] of parts.entries()) {
    const pending = [part];
    for (let step = pending.pop(); step !== undefined; step = pending.pop()) {
      const location = path.resolve(directory, step);
      if (escapes(physicalRoot, location)) {
        return parts.slice(0, index + 1).join("/");
      }
      const entry = lstatSync(location);
      if (entry.isSymbolicLink()) {
        followed += 1;
        if (followed > 40) {
          throw new Error("Too many symlinks in the packaged path");
        }
        const target = readlinkSync(location);
        if (path.isAbsolute(target)) {
          const tail =
            rootedTail(physicalRoot, target) ??
            absoluteTail(physicalRoot, target);
          if (tail === undefined) {
            return parts.slice(0, index + 1).join("/");
          }
          directory = physicalRoot;
          pending.push(...tail.split(separators).toReversed());
        } else {
          pending.push(...target.split(separators).toReversed());
        }
      } else {
        directory = location;
        if (
          !entry.isDirectory() &&
          (pending.length > 0 || index < parts.length - 1)
        ) {
          throw new Error("A packaged path prefix is not a directory");
        }
      }
    }
  }
  return undefined;
};

const renderedDestination = (
  markdown: string,
  allowDangerousProtocol = false
): string =>
  /<(?:a href|img src)="(?<destination>[^"]*)"/u
    .exec(micromark(markdown, { allowDangerousProtocol }))
    ?.groups?.destination?.replaceAll("&amp;", "&") ?? "";

const linkError = (
  markdown: string,
  name: string,
  root: string,
  repository: string
): { readonly detail: string; readonly context?: string } | undefined => {
  const link = renderedDestination(markdown);
  if (!link) {
    return {
      detail: `The rendered link destination is empty: ${JSON.stringify(renderedDestination(markdown, true))}.`
    };
  }
  const [target] = link.split(/[?#]/u, 1);
  if (!target || /^(?:[a-z][a-z\d+.-]*:|\/)/iu.test(link)) {
    return undefined;
  }
  let physicalRoot: string;
  let physicalRepository: string;
  try {
    const decoded = decodeURIComponent(target);
    const spelled = path.isAbsolute(decoded)
      ? decoded
      : `${path.dirname(name)}${path.sep}${decoded}`;
    if (escapes(root, spelled)) {
      return {
        detail: `The linked path names a location outside its plugin: ${target}.`
      };
    }
    physicalRepository = realpathSync.native(repository);
    physicalRoot = realpathSync.native(root);
    const outside = outsideNativePrefix(root, physicalRoot, spelled);
    if (outside !== undefined) {
      return {
        detail: `The linked path resolves outside its plugin: ${target}.`,
        context: outside
      };
    }
    const destination = realpathSync.native(spelled);
    if (
      escapes(physicalRepository, destination) ||
      escapes(physicalRoot, destination)
    ) {
      return {
        detail: `The linked path resolves outside its plugin: ${target}.`
      };
    }
    if (!statSync(destination).isFile()) {
      return { detail: `Expected an existing packaged path: ${target}.` };
    }
  } catch {
    return { detail: `Expected an existing packaged path: ${target}.` };
  }
  try {
    const destination = realpathSync.native(new URL(link, pathToFileURL(name)));
    if (
      escapes(physicalRepository, destination) ||
      escapes(physicalRoot, destination)
    ) {
      return {
        detail: `The linked URL resolves outside its plugin: ${target}.`
      };
    }
    if (!statSync(destination).isFile()) {
      return { detail: `Expected an existing packaged URL path: ${target}.` };
    }
  } catch {
    return { detail: `Expected an existing packaged URL path: ${target}.` };
  }
  return undefined;
};

const childOfType = (
  token: MicromarkToken | undefined,
  type: MicromarkTokenType
) => token?.children.find((child) => child.type === type);

const identifier = (label: MicromarkToken | undefined): string =>
  normalizeIdentifier(
    label?.children
      .filter(({ type }) => type !== "blockQuotePrefix")
      .map(({ text }) => text)
      .join("") ?? ""
  );

/**
 * Render each destination in its original syntactic form. Check definitions
 * at their source, using an image for the first definition of each image reference.
 */
const checkDestinations = (
  tokens: readonly MicromarkToken[],
  check: (markdown: string, lineNumber: number) => void
) => {
  const pending = tokens.toReversed();
  const definitions: MicromarkToken[] = [];
  const imageReferences = new Set<string>();
  const checkDestination = (container: MicromarkToken, image: boolean) => {
    const label = image ? "![target]" : "[target]";
    const definition = container.type === "definition";
    const destination = childOfType(
      container,
      definition ? "definitionDestination" : "resourceDestination"
    );
    check(
      definition
        ? `${label}[destination]\n\n[destination]: ${destination?.text ?? "<>"}`
        : `${label}(${destination?.text ?? ""})`,
      destination?.startLine ?? container.startLine
    );
  };
  for (let token = pending.pop(); token; token = pending.pop()) {
    if (token.type === "definition") {
      definitions.push(token);
    } else if (token.type === "autolinkProtocol") {
      check(`<${token.text}>`, token.startLine);
    } else if (token.type === "resource") {
      checkDestination(token, token.parent?.type === "image");
    } else {
      if (token.type === "image" && !childOfType(token, "resource")) {
        imageReferences.add(
          identifier(
            childOfType(childOfType(token, "reference"), "referenceString") ??
              childOfType(childOfType(token, "label"), "labelText")
          )
        );
      }
      for (const child of token.children.toReversed()) {
        if (token.type !== "image" || child.type !== "label") {
          pending.push(child);
        }
      }
    }
  }
  for (const definition of definitions) {
    checkDestination(
      definition,
      imageReferences.delete(
        identifier(
          childOfType(
            childOfType(definition, "definitionLabel"),
            "definitionLabelString"
          )
        )
      )
    );
  }
};

/**
 * Check both native resolution, which follows symlinks before parent segments,
 * and URL resolution, which removes dot segments before filesystem lookup.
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
      checkDestinations(
        parsers.micromark?.tokens ?? [],
        (markdown, lineNumber) => {
          const error = linkError(markdown, name, root, repository);
          if (error !== undefined) {
            onError({ ...error, lineNumber });
          }
        }
      );
    }
  },
  names: ["docs/plugin-instruction-links"],
  parser: "micromark",
  tags: ["docs", "links"]
};

export default instructionLinks;
