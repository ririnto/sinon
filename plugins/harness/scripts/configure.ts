import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  rm,
  writeFile
} from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

/**
 * Select the fresh root's native build or frontend renderer.
 */
export type BaselineProfile =
  | "gradle"
  | "kotlin"
  | "maven"
  | "go"
  | "rust"
  | "uv"
  | "shell"
  | "node"
  | "frontend"
  | "react";

/**
 * Select a TypeScript base for the target's actual runtime or framework.
 */
export type TypeScriptProfile =
  | "node"
  | "vite-react"
  | "vue"
  | "react-native"
  | "next";

/**
 * Carry the installer's verified repository eligibility decision.
 */
export type BaselineEligibility =
  | "eligible"
  | "archived"
  | "inactive"
  | "configuration-only";

/**
 * Describe files created or retained without exposing target paths.
 */
export interface BaselineResult {
  status: "configured" | "skipped";
  created: string[];
  kept: string[];
}

interface ManifestFragment {
  scripts: Record<string, string>;
  devDependencies: Record<string, string>;
  dependencies?: Record<string, string>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const stringRecord = (value: unknown): Record<string, string> => {
  if (!isRecord(value)) {
    throw new TypeError("Expected a string mapping.");
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      if (typeof item !== "string") {
        throw new TypeError(`Expected a string at ${key}.`);
      }
      return [key, item];
    })
  );
};

const readManifest = (source: string): ManifestFragment => {
  const value: unknown = JSON.parse(source);
  if (!isRecord(value)) {
    throw new TypeError("Expected a manifest object.");
  }
  return {
    scripts: stringRecord(value.scripts),
    devDependencies: stringRecord(value.devDependencies),
    ...(value.dependencies === undefined
      ? {}
      : { dependencies: stringRecord(value.dependencies) })
  };
};

const isTypeScriptProfile = (value: string): value is TypeScriptProfile =>
  Object.hasOwn(typescriptProfiles, value);

const readRuntime = (source: string) => {
  const runtime: unknown = JSON.parse(source);
  if (
    !isRecord(runtime) ||
    typeof runtime.private !== "boolean" ||
    typeof runtime.type !== "string" ||
    !isRecord(runtime.engines)
  ) {
    throw new TypeError("Expected runtime settings.");
  }
  return {
    private: runtime.private,
    type: runtime.type,
    engines: stringRecord(runtime.engines)
  };
};

const toolingRoot = path.resolve(import.meta.dirname, "../tooling");
const nativeProfiles = {
  frontend: "pnpm/package.fragment.json",
  go: "go/package.json",
  gradle: "gradle/package.json",
  kotlin: "gradle/package.json",
  maven: "maven/package.json",
  node: "pnpm/package.fragment.json",
  react: "pnpm/package.fragment.json",
  rust: "rust/package.json",
  shell: "shell/package.json",
  uv: "uv/package.json"
};
const typescriptProfiles: Record<
  TypeScriptProfile,
  { dependency: string; config: string; typecheck?: string }
> = {
  next: {
    config: "@tsconfig/next/tsconfig.json",
    dependency: "@tsconfig/next",
    typecheck: "tsc --incremental false"
  },
  node: {
    config: "@tsconfig/node-lts/tsconfig.json",
    dependency: "@tsconfig/node-lts",
    typecheck: "tsc --project tsconfig.check.json"
  },
  "react-native": {
    config: "@tsconfig/react-native/tsconfig.json",
    dependency: "@tsconfig/react-native"
  },
  "vite-react": {
    config: "@tsconfig/vite-react/tsconfig.json",
    dependency: "@tsconfig/vite-react"
  },
  vue: {
    config: "@vue/tsconfig/tsconfig.dom.json",
    dependency: "@vue/tsconfig"
  }
};
const ignoredOutputs: Record<BaselineProfile, string[]> = {
  frontend: ["dist/", "storybook-static/", ".vite/"],
  go: [],
  gradle: [".gradle/", "build/"],
  kotlin: [".gradle/", ".kotlin/", "build/"],
  maven: ["target/"],
  node: ["dist/", "coverage/", "build/api-docs/"],
  react: ["dist/", "storybook-static/", ".vite/"],
  rust: ["target/"],
  shell: [],
  uv: [".venv/", ".ruff_cache/", "__pycache__/", "*.pyc", "build/api-docs/"]
};

const isProfile = (value: string): value is BaselineProfile =>
  Object.hasOwn(nativeProfiles, value);
const isEligibility = (value: string): value is BaselineEligibility =>
  ["eligible", "archived", "inactive", "configuration-only"].includes(value);

const readSource = async (relative: string): Promise<string> =>
  await readFile(path.join(toolingRoot, relative), "utf-8");

const inspect = async (file: string) => {
  try {
    return await lstat(file);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
};

const addDirectory = async (
  sources: Map<string, string | Buffer>,
  source: string,
  target: string
): Promise<void> => {
  const entries = await readdir(path.join(toolingRoot, source), {
    withFileTypes: true
  });
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && !entry.name.endsWith(".test.ts"))
      .map(
        async (entry) =>
          [
            path.join(target, entry.name.replace(/\.fragment$/u, "")),
            await readSource(path.join(source, entry.name))
          ] as const
      )
  );
  for (const [relative, content] of files) {
    sources.set(relative, content);
  }
};

const assertAncestors = async (
  root: string,
  relative: string
): Promise<void> => {
  let current = root;
  const ancestors: string[] = [];
  for (const part of path.dirname(relative).split(path.sep)) {
    current = path.join(current, part);
    ancestors.push(current);
  }
  await Promise.all(
    ancestors.map(async (ancestor) => {
      const entry = await inspect(ancestor);
      if (entry && (!entry.isDirectory() || entry.isSymbolicLink())) {
        throw new Error(`Unsafe destination ancestor for ${relative}.`);
      }
    })
  );
};

const compilerConfiguration = (
  settings: Record<string, unknown>,
  excludeNodeModules = false
): string =>
  [
    `${JSON.stringify(settings, null, 2).slice(0, -2)},`,
    ...(excludeNodeModules ? ['  "exclude": ["node_modules"],'] : []),
    '  "include": ["**/*", "**/.*/**/*"]',
    "}",
    ""
  ].join("\n");

const addTypeScriptProfile = async (
  sources: Map<string, string | Buffer>,
  manifest: ManifestFragment,
  profile: BaselineProfile,
  workspace: string,
  typescriptProfile?: TypeScriptProfile
): Promise<string> => {
  if (typescriptProfile === undefined) {
    if (profile === "node" || profile === "frontend" || profile === "react") {
      if (profile === "node") {
        manifest.devDependencies[typescriptProfiles.node.dependency] =
          "catalog:";
      }
      sources.set(
        "tsconfig.json",
        compilerConfiguration({
          ...(profile === "node"
            ? { extends: typescriptProfiles.node.config }
            : {}),
          compilerOptions: {
            allowImportingTsExtensions: true,
            allowJs: true,
            noEmit: true,
            ...(profile === "node"
              ? {
                  lib: [
                    "ESNext",
                    "DOM",
                    "WebWorker.ImportScripts",
                    "ScriptHost",
                    "DOM.Iterable",
                    "DOM.AsyncIterable"
                  ],
                  moduleResolution: "NodeNext",
                  skipLibCheck: false
                }
              : { module: "NodeNext" }),
            target: "ESNext"
          }
        })
      );
    }
    return workspace;
  }
  if (!(profile === "node" || profile === "frontend" || profile === "react")) {
    throw new Error(
      "TypeScript profiles require a Node, frontend, or React baseline."
    );
  }
  const base = typescriptProfiles[typescriptProfile];
  manifest.scripts["check:typecheck"] = base.typecheck ?? "tsc";
  manifest.devDependencies[base.dependency] = "catalog:";
  const fragment: unknown = JSON.parse(
    await readSource("pnpm/tsconfig.fragment.json")
  );
  if (!isRecord(fragment) || !isRecord(fragment.compilerOptions)) {
    throw new TypeError("Expected compiler options.");
  }
  const compilerOptions = { ...fragment.compilerOptions };
  if (typescriptProfile === "node") {
    compilerOptions.lib = [
      "ES2024",
      "ESNext.Array",
      "ESNext.Collection",
      "ESNext.Error",
      "ESNext.Iterator",
      "ESNext.Promise"
    ];
    compilerOptions.outDir = "./dist";
    sources.set(
      "tsconfig.check.json",
      await readSource("pnpm/tsconfig.check.json")
    );
  }
  if (typescriptProfile === "react-native") {
    delete compilerOptions.verbatimModuleSyntax;
    compilerOptions.module = "preserve";
    compilerOptions.moduleResolution = "bundler";
  }
  if (typescriptProfile === "vue") {
    manifest.devDependencies["@typescript/native"] = "catalog:vue";
    manifest.devDependencies.typescript = "catalog:vue";
    delete compilerOptions.verbatimModuleSyntax;
    if (profile === "react") {
      const storybook = await readSource("react/.storybook/main.ts.fragment");
      sources.set(
        ".storybook/main.ts",
        storybook.replace(
          '  framework: "@storybook/react-vite",',
          '  framework: "@storybook/react-vite",\n  typescript: { docgenSpecifier: "@typescript/native" },\n  viteFinal: async (viteConfig) => {\n    const { mergeConfig } = await import("vite");\n    return mergeConfig(viteConfig, {\n      oxc: { jsx: { runtime: "automatic", importSource: "react" } }\n    });\n  },'
        )
      );
    }
  }
  if (typescriptProfile === "vite-react") {
    delete compilerOptions.noFallthroughCasesInSwitch;
    delete compilerOptions.verbatimModuleSyntax;
    compilerOptions.tsBuildInfoFile =
      "./node_modules/.tmp/tsconfig.app.tsbuildinfo";
  }
  sources.set(
    "tsconfig.json",
    compilerConfiguration(
      {
        compilerOptions: { ...compilerOptions, allowJs: true },
        extends: base.config
      },
      typescriptProfile === "next"
    )
  );
  if (typescriptProfile === "vue") {
    const vueCatalog = await readSource(
      "pnpm/vue.pnpm-workspace.fragment.yaml"
    );
    return (
      workspace +
      vueCatalog
        .replace("catalog:\n", "catalogs:\n  vue:\n")
        .replace('  "@typescript/native":', '    "@typescript/native":')
        .replace("  typescript:", "    typescript:")
    );
  }
  return workspace;
};

const addNativeConfigurations = async (
  sources: Map<string, string | Buffer>,
  root: string,
  profile: BaselineProfile
): Promise<void> => {
  if (profile === "rust" || profile === "shell") {
    const configurationNames =
      profile === "rust"
        ? ([
            [".editorconfig"],
            ["rustfmt.toml", ".rustfmt.toml"],
            ["clippy.toml", ".clippy.toml"],
            ["rust-toolchain.toml", "rust-toolchain"]
          ] as const)
        : ([[".editorconfig"], ["Taskfile.yaml"]] as const);
    const configurations = await Promise.all(
      configurationNames.map(async (names) => {
        const entries = await Promise.all(
          names.map(async (relative) => {
            const target = path.join(root, relative);
            const entry = await inspect(target);
            if (entry && (!entry.isFile() || entry.isSymbolicLink())) {
              throw new Error(`Unsafe destination ${relative}.`);
            }
            return entry
              ? ([relative, await readFile(target, "utf-8")] as const)
              : undefined;
          })
        );
        const existing = entries.filter((entry) => entry !== undefined);
        return existing.length > 0
          ? existing
          : [[names[0], await readSource(`${profile}/${names[0]}`)] as const];
      })
    );
    for (const [relative, content] of configurations.flat()) {
      sources.set(relative, content);
    }
  }
};

/**
 * Derive a valid package name from the target directory.
 */
const packageNameFor = (root: string): string => {
  const sanitized = path
    .basename(root)
    .toLowerCase()
    .replaceAll(/[^a-z\d-]/gu, "-")
    .replaceAll(/-+/gu, "-")
    .replaceAll(/^-|-$/gu, "");
  return sanitized === "" ? "project" : sanitized;
};

/**
 * Materialize the eligible fresh-root baseline after a complete conflict preview.
 * Preserve identical files, native version catalogs and target-owned Rust and shell configuration.
 * Reject differing files or symlink destinations before creating any source.
 * The installer owns eligibility verification, dependency installation and native build integration.
 */
export const configureBaseline = async (
  targetRoot: string,
  profile: BaselineProfile,
  eligibility: BaselineEligibility,
  typescriptProfile?: TypeScriptProfile
): Promise<BaselineResult> => {
  if (eligibility !== "eligible") {
    return { created: [], kept: [], status: "skipped" };
  }
  const root = path.resolve(targetRoot);
  const rootEntry = await lstat(root);
  if (!rootEntry.isDirectory() || rootEntry.isSymbolicLink()) {
    throw new Error("The target must be a regular directory.");
  }
  const sources = new Map<string, string | Buffer>();
  const manifest = readManifest(await readSource(nativeProfiles[profile]));
  if (profile === "kotlin") {
    manifest.scripts["check:test"] = "./gradlew ktlintCheck check";
  }
  const javascript =
    profile === "node" || profile === "frontend" || profile === "react";
  let workspace = await readSource("pnpm/pnpm-workspace.fragment.yaml");
  if (javascript) {
    workspace =
      (await readSource("pnpm/allow-builds.fragment.yaml")) + workspace;
  }
  if (profile === "node") {
    const docs = readManifest(
      await readSource("pnpm/api-docs.package.fragment.json")
    );
    Object.assign(manifest.scripts, docs.scripts);
    Object.assign(manifest.devDependencies, docs.devDependencies);
    const docsCatalog = await readSource(
      "pnpm/api-docs.pnpm-workspace.fragment.yaml"
    );
    workspace += docsCatalog.replace(/^catalog:\n/u, "");
    sources.set("typedoc.json", await readSource("pnpm/typedoc.json"));
  }
  if (profile === "uv") {
    await addDirectory(sources, "uv/docs", "docs");
  }
  if (profile === "frontend" || profile === "react") {
    const extra = readManifest(
      await readSource(`${profile}/package.fragment.json`)
    );
    Object.assign(manifest.scripts, extra.scripts);
    Object.assign(manifest.devDependencies, extra.devDependencies);
    manifest.dependencies = extra.dependencies;
    const extraCatalog = await readSource(
      `${profile}/pnpm-workspace.fragment.yaml`
    );
    const archive = "vendor/google-design.md-0.5.0-sinon.1.tgz";
    sources.set(
      archive,
      await readFile(path.join(toolingRoot, "frontend", archive))
    );
    workspace += extraCatalog.replace(/^catalog:\n/u, "");
    await addDirectory(sources, `${profile}/.storybook`, ".storybook");
    sources.set(
      ".storybook/check.ts",
      await readSource("frontend/check-storybook.ts")
    );
    sources.set("DESIGN.md", await readSource("frontend/DESIGN.md.fragment"));
  }
  workspace = await addTypeScriptProfile(
    sources,
    manifest,
    profile,
    workspace,
    typescriptProfile
  );
  const runtime = readRuntime(await readSource("pnpm/runtime.fragment.json"));
  const { engines } = runtime;
  sources.set(
    "package.json",
    `${JSON.stringify(
      Object.fromEntries([
        ["name", packageNameFor(root)],
        ["private", runtime.private],
        ["type", runtime.type],
        [
          "scripts",
          Object.fromEntries(
            Object.entries(manifest.scripts).toSorted(([left], [right]) =>
              left.localeCompare(right)
            )
          )
        ],
        ...(manifest.dependencies
          ? [["dependencies", manifest.dependencies]]
          : []),
        [
          "devDependencies",
          Object.fromEntries(
            Object.entries(manifest.devDependencies).toSorted(
              ([left], [right]) => left.localeCompare(right)
            )
          )
        ],
        ["engines", engines]
      ]),
      null,
      2
    )}\n`
  );
  sources.set("pnpm-workspace.yaml", workspace);
  sources.set(
    ".gitignore",
    [
      "node_modules/",
      ".husky/_/",
      ".bin/",
      ...ignoredOutputs[profile],
      ""
    ].join("\n")
  );
  const markdownConfiguration = await readSource(
    "pnpm/.markdownlint-cli2.jsonc"
  );
  sources.set(
    ".markdownlint-cli2.jsonc",
    markdownConfiguration.replace(
      '"$schema": "../../../../node_modules/',
      '"$schema": "./node_modules/'
    )
  );
  await addDirectory(sources, "pnpm/rules", "rules");
  if (profile === "go") {
    sources.set("Taskfile.yaml", await readSource("go/Taskfile.yaml"));
    await addDirectory(sources, "go/scripts", "scripts");
  }
  if (profile === "shell") {
    sources.set(
      ".config/harness/check-shell-output.go",
      await readSource("shell/check-output.go")
    );
  }
  if (javascript) {
    await addDirectory(sources, "pnpm/.husky", ".husky");
    await Promise.all(
      ["no-box-drawing.test.ts", "no-em-dash.test.ts"].map(async (file) => {
        sources.set(`rules/${file}`, await readSource(`pnpm/rules/${file}`));
      })
    );
    await addDirectory(sources, "pnpm/scripts", "scripts");
    sources.set("oxlint.config.ts", await readSource("pnpm/oxlint.profile.ts"));
    sources.set("oxfmt.config.ts", await readSource("pnpm/oxfmt.profile.ts"));
    await addDirectory(sources, "pnpm/plugins", "plugins");
  } else {
    await addDirectory(sources, "native/.husky", ".husky");
    sources.set(
      ".husky/.gitignore",
      await readSource("pnpm/.husky/.gitignore")
    );
  }
  const catalog = "gradle/libs.versions.toml";
  if (profile === "gradle" || profile === "kotlin") {
    sources.set(
      catalog,
      await readSource(
        profile === "kotlin"
          ? "kotlin/gradle/libs.versions.toml"
          : "gradle/libs.versions.toml.fragment"
      )
    );
  }
  await addNativeConfigurations(sources, root, profile);
  const result: BaselineResult = {
    created: [],
    kept: [],
    status: "configured"
  };
  const states = await Promise.all(
    [...sources].map(async ([relative, content]) => {
      const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
      await assertAncestors(root, relative);
      const target = path.join(root, relative);
      const entry = await inspect(target);
      if (entry) {
        if (!entry.isFile() || entry.isSymbolicLink()) {
          throw new Error(`Unsafe destination ${relative}.`);
        }
        if (relative !== catalog && !bytes.equals(await readFile(target))) {
          throw new Error(
            `Conflict at ${relative}; use a target-owned bounded merge.`
          );
        }
      }
      return { content: bytes, exists: Boolean(entry), relative };
    })
  );
  result.kept = states
    .filter(({ exists }) => exists)
    .map(({ relative }) => relative);
  result.created = states
    .filter(({ exists }) => !exists)
    .map(({ relative }) => relative);
  const writes = states
    .filter(({ exists }) => !exists)
    .map(async ({ relative, content }) => {
      const target = path.join(root, relative);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content, { flag: "wx" });
      return { target, content };
    });
  try {
    await Promise.all(writes);
  } catch (error) {
    const settled = await Promise.allSettled(writes);
    await Promise.allSettled(
      settled.map(async (write) => {
        if (write.status === "fulfilled") {
          const { target, content } = write.value;
          if (content.equals(await readFile(target))) {
            await rm(target);
          }
        }
      })
    );
    throw error;
  }
  return result;
};

if (
  process.argv[1] &&
  (await realpath(process.argv[1])) === import.meta.filename
) {
  const { values } = parseArgs({
    options: {
      eligibility: { type: "string" },
      help: { type: "boolean" },
      "non-interactive": { default: true, type: "boolean" },
      profile: { type: "string" },
      target: { type: "string" },
      "typescript-profile": { type: "string" }
    }
  });
  if (values.help === true) {
    process.stdout.write(
      "Usage: node configure.ts --target <root> --profile <gradle|kotlin|maven|go|rust|uv|shell|node|frontend|react> --eligibility <eligible|archived|inactive|configuration-only> [--typescript-profile <node|vite-react|vue|react-native|next>] --non-interactive\n"
    );
  } else {
    if (
      values.target === undefined ||
      values.target === "" ||
      values.profile === undefined ||
      values.profile === "" ||
      !isProfile(values.profile) ||
      values.eligibility === undefined ||
      values.eligibility === "" ||
      !isEligibility(values.eligibility)
    ) {
      throw new Error(
        "Provide --target, a supported --profile, and verified --eligibility."
      );
    }
    if (
      values["typescript-profile"] !== undefined &&
      !isTypeScriptProfile(values["typescript-profile"])
    ) {
      throw new Error("Provide a supported --typescript-profile.");
    }
    if (
      values["typescript-profile"] !== undefined &&
      !["node", "frontend", "react"].includes(values.profile)
    ) {
      throw new Error(
        "TypeScript profiles require a Node, frontend, or React baseline."
      );
    }
    process.stdout.write(
      `${JSON.stringify(await configureBaseline(values.target, values.profile, values.eligibility, values["typescript-profile"]))}\n`
    );
  }
}
