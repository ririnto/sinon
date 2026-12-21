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
import { isDeepStrictEqual, parseArgs } from "node:util";

import yaml from "./vendor/yaml.cjs";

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

interface JsonSource {
  json: Record<string, unknown>;
}

type Source = string | Buffer | JsonSource;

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
  sources: Map<string, Source>,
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

interface Workspace {
  allowBuilds?: Record<string, boolean>;
  catalog: Record<string, string>;
  catalogs?: Record<string, Record<string, string>>;
  overrides?: Record<string, string>;
}

const yamlValue = (value: unknown, ancestors: Set<unknown>): unknown => {
  if (value instanceof Map) {
    if (ancestors.has(value)) {
      throw new TypeError("Cyclic YAML mappings are not supported.");
    }
    ancestors.add(value);
    const entries: [string, unknown][] = [];
    for (const [key, item] of value as Map<unknown, unknown>) {
      if (typeof key !== "string") {
        throw new TypeError("YAML mapping keys must be strings.");
      }
      entries.push([key, yamlValue(item, ancestors)]);
    }
    ancestors.delete(value);
    return Object.fromEntries(entries);
  }
  return value;
};

const parseWorkspace = (source: string, file: string): unknown => {
  const document = yaml.parseDocument(source, { uniqueKeys: true });
  const diagnostics = [...document.errors, ...document.warnings];
  if (diagnostics.length > 0) {
    throw new Error(
      `${file}: invalid YAML: ${diagnostics.map((error) => error.message).join("; ")}`
    );
  }
  return yamlValue(document.toJS({ mapAsMap: true }), new Set());
};

const parseWorkspaceFragment = async (
  file: string,
  expected: readonly string[]
): Promise<Record<string, unknown>> => {
  const value = parseWorkspace(await readSource(file), file);
  if (
    !isRecord(value) ||
    Object.keys(value).some((key) => !expected.includes(key)) ||
    expected.some((key) => !Object.hasOwn(value, key))
  ) {
    throw new TypeError(`${file}: expected ${expected.join(", ")} mappings.`);
  }
  return value;
};

const sameWorkspace = (source: string, workspace: Workspace): boolean => {
  try {
    return isDeepStrictEqual(
      parseWorkspace(source, "pnpm-workspace.yaml"),
      workspace
    );
  } catch {
    return false;
  }
};

const sameJsonValue = (actual: unknown, expected: unknown): boolean => {
  if (Array.isArray(actual) && Array.isArray(expected)) {
    const values: unknown[] = actual;
    const expectedValues: unknown[] = expected;
    return (
      values.length === expectedValues.length &&
      values.every((value, index) =>
        sameJsonValue(value, expectedValues[index])
      )
    );
  }
  if (isRecord(actual) && isRecord(expected)) {
    const keys = Object.keys(actual);
    const expectedKeys = Object.keys(expected);
    return (
      keys.length === expectedKeys.length &&
      keys.every(
        (key, index) =>
          key === expectedKeys[index] &&
          sameJsonValue(actual[key], expected[key])
      )
    );
  }
  return Object.is(actual, expected);
};

const sameJson = (
  source: string,
  expected: Record<string, unknown>
): boolean => {
  try {
    return sameJsonValue(JSON.parse(source), expected);
  } catch {
    return false;
  }
};

const mergeCatalog = (
  target: Record<string, string>,
  source: unknown,
  file: string
): void => {
  const entries = stringRecord(source);
  for (const [name, version] of Object.entries(entries)) {
    if (
      name.trim() !== name ||
      name.length === 0 ||
      version.trim() !== version ||
      version.length === 0
    ) {
      throw new TypeError(
        `${file}: catalog names and versions must be nonempty and have no surrounding whitespace.`
      );
    }
    if (Object.hasOwn(target, name) && target[name] !== version) {
      throw new Error(`${file}: conflicting catalog entry ${name}.`);
    }
    Object.defineProperty(target, name, {
      value: version,
      enumerable: true,
      writable: true,
      configurable: true
    });
  }
};

const readAllowBuilds = async (): Promise<Record<string, boolean>> => {
  const fragment = await parseWorkspaceFragment(
    "pnpm/allow-builds.fragment.yaml",
    ["allowBuilds"]
  );
  if (
    !isRecord(fragment.allowBuilds) ||
    Object.values(fragment.allowBuilds).some(
      (value) => typeof value !== "boolean"
    )
  ) {
    throw new TypeError("Expected boolean allowBuilds mapping.");
  }
  return Object.fromEntries(
    Object.entries(fragment.allowBuilds).map(([name, value]) => [
      name,
      value === true
    ])
  );
};

const createWorkspace = async (javascript: boolean): Promise<Workspace> => {
  const rootWorkspace = await parseWorkspaceFragment(
    "pnpm/pnpm-workspace.fragment.yaml",
    ["overrides", "catalog"]
  );
  const workspace: Workspace = {
    catalog: {},
    overrides: stringRecord(rootWorkspace.overrides)
  };
  mergeCatalog(
    workspace.catalog,
    rootWorkspace.catalog,
    "pnpm/pnpm-workspace.fragment.yaml"
  );
  if (javascript) {
    workspace.allowBuilds = await readAllowBuilds();
  }

  return workspace;
};

const compilerConfiguration = (
  settings: Record<string, unknown>,
  excludeNodeModules = false
): JsonSource => ({
  json: {
    ...settings,
    ...(excludeNodeModules ? { exclude: ["node_modules"] } : {}),
    include: ["**/*", "**/.*/**/*"]
  }
});

const reactStorybookConfiguration = (vue: boolean): string => {
  const config = {
    framework: "@storybook/react-vite",
    stories: ["../src/**/*.stories.@(js|jsx|ts|tsx)"],
    ...(vue ? { typescript: { docgenSpecifier: "@typescript/native" } } : {})
  };
  return [
    'import type { StorybookConfig } from "@storybook/react-vite";',
    "",
    "const config: StorybookConfig = {",
    `  framework: ${JSON.stringify(config.framework)},`,
    ...(vue
      ? [
          `  typescript: { docgenSpecifier: ${JSON.stringify(config.typescript?.docgenSpecifier)} },`,
          "  viteFinal: async (viteConfig) => {",
          '    const { mergeConfig } = await import("vite");',
          "    return mergeConfig(viteConfig, {",
          '      oxc: { jsx: { runtime: "automatic", importSource: "vue" } }',
          "    });",
          "  },"
        ]
      : [
          "  viteFinal: async (viteConfig) => {",
          '    const { default: react } = await import("@vitejs/plugin-react");',
          '    const { mergeConfig } = await import("vite");',
          "    return mergeConfig(viteConfig, {",
          "      plugins: [react({ compiler: true })]",
          "    });",
          "  },"
        ]),
    `  stories: ${JSON.stringify(config.stories)}`,
    "};",
    "",
    "/**",
    " * Build the selected Vite renderer's component stories.",
    " */",
    "export default config;",
    ""
  ].join("\n");
};

const addReactStorybook = async (
  sources: Map<string, Source>,
  manifest: ManifestFragment,
  workspace: Workspace,
  vue: boolean
): Promise<void> => {
  sources.set(".storybook/main.ts", reactStorybookConfiguration(vue));
  if (!vue) {
    const file = "react/compiler.pnpm-workspace.fragment.yaml";
    const compiler = await parseWorkspaceFragment(file, ["catalog"]);
    mergeCatalog(workspace.catalog, compiler.catalog, file);
    manifest.devDependencies["@vitejs/plugin-react"] = "catalog:";
    manifest.devDependencies["oxc-transform-react"] = "catalog:";
  }
};

const addTypeScriptProfile = async (
  sources: Map<string, Source>,
  manifest: ManifestFragment,
  profile: BaselineProfile,
  workspace: Workspace,
  typescriptProfile?: TypeScriptProfile
): Promise<void> => {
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
    return;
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
    await readSource("pnpm/tsconfig.fragment.json"),
    (_key: string, value: unknown): unknown => {
      if (typeof value !== "number") {
        return value;
      }
      if (!Number.isFinite(value)) {
        return null;
      }
      return Object.is(value, -0) ? 0 : value;
    }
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
    const file = "pnpm/vue.pnpm-workspace.fragment.yaml";
    const vueFragment = await parseWorkspaceFragment(file, ["catalog"]);
    const vue: Record<string, string> = {};
    mergeCatalog(vue, vueFragment.catalog, file);
    workspace.catalogs = { vue };
  }
};

const addNativeConfigurations = async (
  sources: Map<string, Source>,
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
  const sources = new Map<string, Source>();
  const manifest = readManifest(await readSource(nativeProfiles[profile]));
  if (profile === "kotlin") {
    manifest.scripts["check:test"] = "./gradlew ktlintCheck check";
  }
  const javascript =
    profile === "node" || profile === "frontend" || profile === "react";
  const workspace = await createWorkspace(javascript);
  if (profile === "node") {
    const docs = readManifest(
      await readSource("pnpm/api-docs.package.fragment.json")
    );
    Object.assign(manifest.scripts, docs.scripts);
    Object.assign(manifest.devDependencies, docs.devDependencies);
    const file = "pnpm/api-docs.pnpm-workspace.fragment.yaml";
    const docsCatalog = await parseWorkspaceFragment(file, ["catalog"]);
    mergeCatalog(workspace.catalog, docsCatalog.catalog, file);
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
    const file = `${profile}/pnpm-workspace.fragment.yaml`;
    const extraCatalog = await parseWorkspaceFragment(file, ["catalog"]);
    const archive = "vendor/google-design.md-0.5.0-sinon.1.tgz";
    sources.set(
      archive,
      await readFile(path.join(toolingRoot, "frontend", archive))
    );
    mergeCatalog(workspace.catalog, extraCatalog.catalog, file);
    await (profile === "react"
      ? addReactStorybook(
          sources,
          manifest,
          workspace,
          typescriptProfile === "vue"
        )
      : addDirectory(sources, `${profile}/.storybook`, ".storybook"));
    sources.set(
      ".storybook/check.ts",
      await readSource("frontend/check-storybook.ts")
    );
    sources.set("DESIGN.md", await readSource("frontend/DESIGN.md.fragment"));
  }
  await addTypeScriptProfile(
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
  sources.set(
    "pnpm-workspace.yaml",
    yaml.stringify(workspace, { lineWidth: 0 })
  );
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
      const json =
        typeof content === "object" && !Buffer.isBuffer(content)
          ? content.json
          : undefined;
      let bytes: Buffer;
      if (typeof content === "string") {
        bytes = Buffer.from(content);
      } else if (Buffer.isBuffer(content)) {
        bytes = content;
      } else {
        bytes = Buffer.from(`${JSON.stringify(content.json, null, 2)}\n`);
      }
      await assertAncestors(root, relative);
      const target = path.join(root, relative);
      const entry = await inspect(target);
      if (entry) {
        if (!entry.isFile() || entry.isSymbolicLink()) {
          throw new Error(`Unsafe destination ${relative}.`);
        }
        const existing = await readFile(target);
        if (
          relative !== catalog &&
          !bytes.equals(existing) &&
          !(
            relative === "pnpm-workspace.yaml" &&
            sameWorkspace(existing.toString("utf-8"), workspace)
          ) &&
          !(
            relative === "tsconfig.json" &&
            json !== undefined &&
            sameJson(existing.toString("utf-8"), json)
          )
        ) {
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
