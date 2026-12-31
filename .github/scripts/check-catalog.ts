import path from "node:path";

import { skillPaths } from "./catalog-skills.ts";
import {
  checkCatalogs,
  isRecord,
  portableSchema,
  report
} from "./check-plugin-versions.ts";

interface PackageInfo {
  source: string;
  version: string | null;
  skills: string[] | null;
}

interface Discovery {
  name: string;
  claude: PackageInfo | null;
  codex: PackageInfo | null;
}

const externalSource = (source: unknown, location: string): string => {
  if (
    isRecord(source) &&
    typeof source.url === "string" &&
    URL.canParse(source.url)
  ) {
    const url = new URL(source.url);
    if (
      !["https:", "ssh:"].includes(url.protocol) ||
      url.password ||
      (url.username && url.username !== "git") ||
      url.search ||
      url.hash ||
      "ref" in source ||
      "sha" in source
    ) {
      report(
        `${location}: expected an unpinned repository URL without credentials`
      );
      return "";
    }
    if (source.source === "url") {
      return source.url;
    }
    if (
      source.source === "git-subdir" &&
      typeof source.path === "string" &&
      source.path !== "" &&
      !path.isAbsolute(source.path) &&
      !source.path.split("/").includes("..")
    ) {
      return `${source.url}#${source.path}`;
    }
  }
  report(`${location}: expected a local plugin or an external repository URL`);
  return "";
};

const compare = (row: Discovery): void => {
  const { name, claude, codex } = row;
  if (claude && codex) {
    if (claude.source !== codex.source) {
      report(
        `${name}: inconsistent sources, Claude Code = ${claude.source}, Codex = ${codex.source}`
      );
    }
    if (claude.skills === null && claude.version !== codex.version) {
      report(`${name}: inconsistent external versions across catalogs`);
    }
    if (
      claude.skills &&
      codex.skills &&
      JSON.stringify(claude.skills) !== JSON.stringify(codex.skills)
    ) {
      report(
        `${name}: inconsistent skill entrypoints for Claude Code and Codex`
      );
    }
  } else if (
    name !== "codex-app-server" &&
    (claude ?? codex)?.skills === null
  ) {
    report(
      `${name}: missing external listing in ${claude ? ".agents/plugins/marketplace.json" : ".claude-plugin/marketplace.json"}`
    );
  }
};

try {
  if (process.argv.length > 3) {
    throw new Error("Usage: pnpm check:catalog:report [repository-root]");
  }
  const root = path.resolve(
    process.argv[2] ?? path.join(import.meta.dirname, "../..")
  );
  const rows = new Map<string, Discovery>();
  for (const { host, location, plugin, directory, manifest } of checkCatalogs(
    root
  )) {
    const { name, source, version } = plugin;
    if (typeof name !== "string" || name.trim() === "") {
      report(`${location}: missing plugin name`);
    } else {
      const row = rows.get(name) ?? { name, claude: null, codex: null };
      rows.set(name, row);
      if (host === "codex" && name === "codex-app-server") {
        report(
          `${location}: remove codex-app-server from Codex (Claude Code only)`
        );
      }
      const label = `${location} (${name})`;
      if (directory === undefined) {
        if (
          typeof source !== "string" &&
          !(isRecord(source) && source.source === "local")
        ) {
          row[host] = {
            source: externalSource(source, label),
            version: typeof version === "string" ? version : null,
            skills: null
          };
        }
      } else {
        row[host] = {
          source: directory,
          version: typeof version === "string" ? version : null,
          skills: skillPaths(
            {
              root,
              directory,
              host:
                host === "codex" && manifest?.$schema === portableSchema
                  ? "portable"
                  : host,
              report(message) {
                report(`${label}: ${message}`);
              }
            },
            plugin,
            manifest
          )
        };
      }
    }
  }
  const sorted = [...rows.values()].toSorted((left, right) =>
    left.name < right.name ? -1 : 1
  );
  for (const row of sorted) {
    compare(row);
  }
  process.stdout.write(`${JSON.stringify(sorted, null, 2)}\n`);
} catch (error) {
  report(error instanceof Error ? error.message : "Could not inspect catalogs");
}
