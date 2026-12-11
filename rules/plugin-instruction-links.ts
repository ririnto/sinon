import {
  lstatSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  statSync
} from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import type { Rule } from "markdownlint";
import { compile, parse, postprocess, preprocess } from "micromark";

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
 * Follow each native component without normalizing away parent segments.
 * Walk symlink expansions too: an alias can leave and re-enter within one prefix.
 */
const outsidePrefix = (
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
          return parts.slice(0, index + 1).join("/");
        }
        pending.push(...target.split(separators).toReversed());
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

const attributes = /<(?:a href|img src)="(?<destination>[^"]*)"/gu;

/**
 * Pair the renderer's attributes with parser positions in opening-tag order.
 * Media inside an image label contributes alt text, not another tag.
 */
const renderedLinks = (markdown: string) => {
  const events = postprocess(
    parse()
      .document()
      .write(preprocess()(markdown, undefined, true))
  );
  const destinations = compile()(events).matchAll(attributes);
  const unchecked = compile({ allowDangerousProtocol: true })(events).matchAll(
    attributes
  );
  let imageDepth = 0;
  const links: {
    lineNumber: number;
    link: string;
    unchecked: string;
  }[] = [];
  for (const [phase, token] of events) {
    if (phase === "enter") {
      if (
        imageDepth === 0 &&
        (token.type === "link" ||
          token.type === "image" ||
          token.type === "autolinkProtocol" ||
          token.type === "autolinkEmail")
      ) {
        const link = destinations.next().value?.groups?.destination;
        const original = unchecked.next().value?.groups?.destination;
        if (link === undefined || original === undefined) {
          throw new Error(
            "Expected an attribute for each rendered link or image"
          );
        }
        links.push({
          lineNumber: token.start.line,
          link: link.replaceAll("&amp;", "&"),
          unchecked: original.replaceAll("&amp;", "&")
        });
      }
      if (token.type === "image") {
        imageDepth += 1;
      }
    } else if (token.type === "image") {
      imageDepth -= 1;
    }
  }
  if (destinations.next().done !== true || unchecked.next().done !== true) {
    throw new Error(
      "Expected a source position for each rendered link or image"
    );
  }
  return links;
};

interface LinkError {
  readonly detail: string;
  readonly context?: string;
}

const linkError = (
  link: string,
  unchecked: string,
  name: string,
  root: string,
  repository: string
): LinkError | undefined => {
  if (!link) {
    return {
      detail: `The rendered link destination is empty: ${JSON.stringify(unchecked)}.`
    };
  }
  const [target] = link.split(/[?#]/u, 1);
  if (!target || /^(?:[a-z][a-z\d+.-]*:|\/)/iu.test(link)) {
    return undefined;
  }
  let physicalRoot: string;
  let physicalRepository: string;
  const checkPath = (
    spelled: string,
    reader: "path" | "URL"
  ): LinkError | undefined => {
    const outside = outsidePrefix(root, physicalRoot, spelled);
    if (outside !== undefined) {
      return {
        detail: `The linked ${reader} resolves outside its plugin: ${target}.`,
        context: outside
      };
    }
    if (escapes(physicalRepository, physicalRoot)) {
      return {
        detail: `The linked ${reader} resolves outside its plugin: ${target}.`
      };
    }
    if (!statSync(spelled).isFile()) {
      throw new Error("A packaged path does not name a file");
    }
    return undefined;
  };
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
    const error = checkPath(spelled, "path");
    if (error !== undefined) {
      return error;
    }
  } catch {
    return { detail: `Expected an existing packaged path: ${target}.` };
  }
  try {
    return checkPath(fileURLToPath(new URL(link, pathToFileURL(name))), "URL");
  } catch {
    return { detail: `Expected an existing packaged URL path: ${target}.` };
  }
};

/**
 * Check both native resolution, which follows symlinks before parent segments,
 * and URL resolution, which removes dot segments before filesystem lookup.
 */
const instructionLinks: Rule = {
  description: "Packaged instruction links must resolve inside their plugin",
  function: ({ name, frontMatterLines }, onError) => {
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
      const markdown = readFileSync(name, "utf-8")
        .split(/\r\n?|\n/u)
        .slice(frontMatterLines.length)
        .join("\n");
      for (const { lineNumber, link, unchecked } of renderedLinks(markdown)) {
        const error = linkError(link, unchecked, name, root, repository);
        if (error !== undefined) {
          onError({ ...error, lineNumber });
        }
      }
    }
  },
  names: ["docs/plugin-instruction-links"],
  parser: "none",
  tags: ["docs", "links"]
};

export default instructionLinks;
