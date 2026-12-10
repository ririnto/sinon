import { realpathSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { MicromarkToken, MicromarkTokenType, Rule } from "markdownlint";
import { decodeString } from "micromark-util-decode-string";
import { normalizeIdentifier } from "micromark-util-normalize-identifier";
import { normalizeUri, sanitizeUri } from "micromark-util-sanitize-uri";

const escapes = (root: string, target: string): boolean => {
  const relative = path.relative(root, target);
  return (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  );
};

/**
 * Match the pinned Micromark renderer's default href and src protocol filters.
 */
const hrefProtocol = /^(?:https?|ircs?|mailto|xmpp)$/iu;
const srcProtocol = /^https?$/iu;

const linkDetail = (
  text: string,
  protocol: RegExp,
  name: string,
  root: string,
  repository: string
): string | undefined => {
  const link = normalizeUri(text);
  if (!sanitizeUri(text, protocol)) {
    return `The rendered link destination is empty: ${JSON.stringify(link)}.`;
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
      return `The linked path names a location outside its plugin: ${target}.`;
    }
    const destination = realpathSync.native(spelled);
    physicalRepository = realpathSync.native(repository);
    physicalRoot = realpathSync.native(root);
    if (
      escapes(physicalRepository, destination) ||
      escapes(physicalRoot, destination)
    ) {
      return `The linked path resolves outside its plugin: ${target}.`;
    }
  } catch {
    return `Expected an existing packaged path: ${target}.`;
  }
  try {
    const destination = realpathSync.native(new URL(link, pathToFileURL(name)));
    if (
      escapes(physicalRepository, destination) ||
      escapes(physicalRoot, destination)
    ) {
      return `The linked URL resolves outside its plugin: ${target}.`;
    }
  } catch {
    return `Expected an existing packaged URL path: ${target}.`;
  }
  return undefined;
};

const destinationString = (container: MicromarkToken) =>
  container.children
    .find(
      ({ type }) =>
        type === "resourceDestination" || type === "definitionDestination"
    )
    ?.children[0]?.children.find(
      ({ type }) =>
        type === "resourceDestinationString" ||
        type === "definitionDestinationString"
    );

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
 * Check definitions once at their source. The first definition supplies the
 * destination for a reference, and images use the stricter protocol filter.
 */
const checkDestinations = (
  tokens: readonly MicromarkToken[],
  check: (text: string, protocol: RegExp, lineNumber: number) => void
) => {
  const pending = tokens.toReversed();
  const definitions: MicromarkToken[] = [];
  const imageReferences = new Set<string>();
  const checkDestination = (container: MicromarkToken, protocol: RegExp) => {
    const destination = destinationString(container);
    check(
      decodeString(destination?.text ?? ""),
      protocol,
      destination?.startLine ?? container.startLine
    );
  };
  for (let token = pending.pop(); token; token = pending.pop()) {
    if (token.type === "definition") {
      definitions.push(token);
    } else if (token.type === "autolinkProtocol") {
      check(token.text, hrefProtocol, token.startLine);
    } else if (token.type === "resource") {
      checkDestination(
        token,
        token.parent?.type === "image" ? srcProtocol : hrefProtocol
      );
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
        ? srcProtocol
        : hrefProtocol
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
        (text, protocol, lineNumber) => {
          const detail = linkDetail(text, protocol, name, root, repository);
          if (detail !== undefined) {
            onError({ detail, lineNumber });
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
