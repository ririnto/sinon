import { spawnSync } from "node:child_process";
import {
  cp,
  mkdtemp,
  mkdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile
} from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { micromark, parse, postprocess, preprocess } from "micromark";
import { expect, test } from "vitest";

import { waitForFixtureTasks } from "../plugins/harness/tests/fixture-command.ts";

const repositoryRoot = path.resolve(import.meta.dirname, "..");
const markdownlintBin = path.join(
  path.dirname(createRequire(import.meta.url).resolve("markdownlint-cli2")),
  "markdownlint-cli2-bin.mjs"
);

const runMarkdownlint = (directory: string, ...files: string[]) => {
  const result = spawnSync(
    process.execPath,
    [markdownlintBin, ...(files.length > 0 ? ["--no-globs", ...files] : [])],
    {
      cwd: directory,
      encoding: "utf-8",
      timeout: 15_000
    }
  );
  if (result.error) {
    throw result.error;
  }
  return { output: result.stderr + result.stdout, status: result.status };
};

const configureLinkFixture = async (directory: string) => {
  await waitForFixtureTasks([
    symlink(
      path.join(repositoryRoot, "node_modules"),
      path.join(directory, "node_modules"),
      "dir"
    ),
    cp(
      path.join(repositoryRoot, "rules/plugin-instruction-links.ts"),
      path.join(directory, "plugin-instruction-links.ts")
    ),
    writeFile(
      path.join(directory, ".markdownlint-cli2.jsonc"),
      JSON.stringify({
        config: { default: false, "docs/plugin-instruction-links": true },
        customRules: ["plugin-instruction-links.ts"]
      })
    )
  ]);
};

const attributes = /<(?<kind>a href|img src)="(?<destination>[^"]*)"/gu;

const renderedAttributes = (html: string) =>
  [...html.matchAll(attributes)].map(({ groups }) => ({
    destination: groups?.destination?.replaceAll("&amp;", "&") ?? "",
    kind: groups?.kind
  }));

test("root Markdownlint checks character rules and preserves skill-link scope", async () => {
  const workspace = await mkdtemp(
    path.join(tmpdir(), "sinon-root-markdownlint-")
  );
  const directory = path.join(workspace, "repository");
  try {
    const harnessDirectory = path.join(directory, "plugins/harness");
    await mkdir(harnessDirectory, { recursive: true });
    await waitForFixtureTasks([
      cp(
        path.join(repositoryRoot, ".markdownlint-cli2.jsonc"),
        path.join(directory, ".markdownlint-cli2.jsonc")
      ),
      cp(
        path.join(repositoryRoot, ".gitignore"),
        path.join(directory, ".gitignore")
      ),
      symlink(
        path.join(repositoryRoot, "node_modules"),
        path.join(directory, "node_modules"),
        "dir"
      ),
      symlink(
        path.join(repositoryRoot, "rules"),
        path.join(directory, "rules"),
        "dir"
      ),
      symlink(
        path.join(repositoryRoot, "plugins/harness/tooling"),
        path.join(harnessDirectory, "tooling"),
        "dir"
      )
    ]);
    await writeFile(
      path.join(directory, "ignored.local.md"),
      "# Ignored\n\nA forbidden box \u2500 character.\n"
    );
    await writeFile(
      path.join(directory, "included.md"),
      "# Included\n\nFirst sentence. Second sentence.\n"
    );
    const ignored = runMarkdownlint(directory);
    expect(ignored.status).toBe(0);
    await waitForFixtureTasks([
      rm(path.join(directory, "ignored.local.md")),
      rm(path.join(directory, "included.md"))
    ]);
    const otherDirectory = path.join(
      directory,
      "plugins/spec-driven-development"
    );
    await mkdir(otherDirectory, { recursive: true });
    await waitForFixtureTasks([
      writeFile(
        path.join(harnessDirectory, "rules.md"),
        "# Rule loading\n\nFirst sentence. Second sentence.\n\nA box \u2500 character.\n\n| A |\n| ---- |\n| 1 |\n"
      ),
      writeFile(
        path.join(harnessDirectory, "scoped.md"),
        "# Harness scope\n\nAn em dash \u2014 and a [skill](../skills/example/SKILL.md).\n"
      ),
      writeFile(
        path.join(otherDirectory, "scoped.md"),
        "# Other plugin\n\nRead the guide \u2014 then check [the skill](../skills/example/SKILL.md).\n"
      )
    ]);
    await waitForFixtureTasks(
      ["docs", "plugins/harness/docs"].map(async (scope) => {
        const prose = `${scope}/line-scope.md`;
        const source = "# Line scope\n\nFirst sentence. Second sentence.\n";
        await mkdir(path.join(directory, scope), { recursive: true });
        await writeFile(path.join(directory, prose), source);
        const result = runMarkdownlint(directory, prose);
        expect(result.status, result.output).toBe(1);
        expect(result.output).toContain("docs/prose-format");
        expect(await readFile(path.join(directory, prose), "utf-8")).toBe(
          source
        );
      })
    );
    await writeFile(
      path.join(directory, "heading.md"),
      "Setext heading\n==============\n"
    );
    const heading = runMarkdownlint(directory, "heading.md");
    expect(heading.status, heading.output).toBe(1);
    expect(heading.output).toContain("MD003/heading-style");
    await rm(path.join(directory, "heading.md"));
    const generalRules = runMarkdownlint(directory, "plugins/harness/rules.md");
    expect(generalRules.status).toBe(1);
    expect(generalRules.output).not.toContain("docs/prose-format");
    for (const rule of ["docs/no-box-drawing", "docs/table-separators"]) {
      expect(generalRules.output).toContain(rule);
    }
    await rm(path.join(harnessDirectory, "rules.md"));
    const harnessScope = runMarkdownlint(
      directory,
      "plugins/harness/scoped.md"
    );
    expect(harnessScope.status).toBe(1);
    expect(harnessScope.output).toContain("docs/no-em-dash");
    expect(harnessScope.output).toContain("docs/no-relative-skill-links");
    await rm(path.join(harnessDirectory, "scoped.md"));
    const otherScope = runMarkdownlint(
      directory,
      "plugins/spec-driven-development/scoped.md"
    );
    expect(otherScope.status, otherScope.output).toBe(1);
    expect(otherScope.output).toContain("docs/no-em-dash");
    expect(otherScope.output).not.toContain("docs/no-relative-skill-links");
    await writeFile(
      path.join(otherDirectory, "scoped.md"),
      "# Other plugin\n\nRead the guide, then check [the skill](../skills/example/SKILL.md).\n"
    );
    const skillDirectory = path.join(otherDirectory, "skills/example");
    const fixtureDirectory = path.join(
      directory,
      "fixtures/plugins/vendor/skills/example"
    );
    const references = path.join(otherDirectory, "references");
    await waitForFixtureTasks([
      mkdir(references, { recursive: true }),
      mkdir(skillDirectory, { recursive: true }),
      mkdir(fixtureDirectory, { recursive: true })
    ]);
    const skillFile = path.join(skillDirectory, "SKILL.md");
    const relativeSkill = path.relative(directory, skillFile);
    const validLinks =
      "\n[Package reference](../../references/guide%20one.md#heading) and [upstream](https://example.com/guide.md).\n\n```md\n[Example](../../../guide.md)\n```\n";
    const outsideLinks =
      "\n[Repository guidance](../../../../AGENTS.md)\n\n[Other plugin][other]\n\n[other]: ../../../%2e%2e/plugins/harness/README.md\n";
    const metadata =
      "---\nname: example\ndescription: &summary |\n  A skill with name: in its prose.\nmetadata:\n  summary: *summary\n---\n\n# Example\n";
    await waitForFixtureTasks([
      writeFile(skillFile, metadata + validLinks),
      writeFile(path.join(references, "guide one.md"), "# Heading\n"),
      writeFile(path.join(fixtureDirectory, "SKILL.md"), "# Local fixture\n")
    ]);
    const valid = runMarkdownlint(
      directory,
      "plugins/spec-driven-development/scoped.md",
      "fixtures/plugins/vendor/skills/example/SKILL.md",
      relativeSkill
    );
    expect(valid.status, valid.output).toBe(0);
    await writeFile(skillFile, metadata + outsideLinks);
    const escaped = runMarkdownlint(directory, relativeSkill);
    expect(escaped.status, escaped.output).toBe(1);
    expect(
      escaped.output.match(/error docs\/plugin-instruction-links/gu)
    ).toHaveLength(2);
    await symlink(fixtureDirectory, path.join(references, "outside"), "dir");
    const unavailableLinks =
      "\n[Missing](../../references/missing.md)\n\n[Outside alias](../../references/outside/SKILL.md)\n";
    await writeFile(skillFile, metadata + unavailableLinks);
    const unavailable = runMarkdownlint(directory, relativeSkill);
    expect(unavailable.status, unavailable.output).toBe(1);
    expect(unavailable.output).toContain(
      "Expected an existing packaged path: ../../references/missing.md."
    );
    expect(unavailable.output).toContain("resolves outside its plugin");
    const docs = path.join(otherDirectory, "docs");
    const external = path.join(workspace, "external");
    await waitForFixtureTasks([
      mkdir(path.join(docs, "nested"), { recursive: true }),
      mkdir(path.join(docs, "inward"), { recursive: true }),
      mkdir(path.join(references, "nested"), { recursive: true }),
      mkdir(path.join(references, "url-outside"), { recursive: true }),
      mkdir(path.join(external, "nested"), { recursive: true })
    ]);
    await waitForFixtureTasks([
      symlink("../references/nested", path.join(docs, "alias"), "dir"),
      symlink(
        path.relative(docs, path.join(external, "nested")),
        path.join(docs, "outward"),
        "dir"
      ),
      symlink(references, path.join(external, "inward"), "dir"),
      symlink(
        path.relative(docs, external),
        path.join(docs, "url-outside"),
        "dir"
      ),
      writeFile(path.join(references, "guide.md"), "# Native guide\n"),
      writeFile(path.join(references, "both.md"), "# Native guide\n"),
      writeFile(
        path.join(references, "url-outside/guide.md"),
        "# Native guide\n"
      ),
      writeFile(path.join(external, "guide.md"), "# Outside guide\n")
    ]);
    const sharedFiles = [
      "guide(v2).md",
      "a&b.md",
      "e_f.md",
      "c d.md",
      "d\\e.md"
    ];
    const packagedFiles = [
      ...sharedFiles,
      "diagram.png",
      "2026:guide.md",
      String.raw`nested\guide.md`,
      "nested/guide.md",
      "inward/guide.md",
      "guide\uFFFD.md",
      "both.md",
      "url-only.md"
    ];
    await waitForFixtureTasks([
      ...packagedFiles.map(async (file) => {
        await writeFile(path.join(docs, file), "# Packaged destination\n");
      }),
      ...[...sharedFiles, "escape.md", "escape(v2).md"].map(async (file) => {
        await writeFile(
          path.join(directory, "plugins", file),
          "# Outside destination\n"
        );
      })
    ]);
    const destinations = [
      [String.raw`guide\(v2\).md`, String.raw`../../escape\(v2\).md`],
      ["guide&#40;v2&#41;.md", "../&#46;&#46;/escape.md"],
      ["guide&#x28;v2&#x29;.md", "../&#x2e;&#x2e;/escape.md"],
      ["guide&lpar;v2&rpar;.md", "../&period;&period;/escape.md"],
      ["a&amp;b.md", "../../a&amp;b.md"],
      [String.raw`e\_f.md`, String.raw`../\.\./e\_f.md`],
      ["<c d.md>", "<../../c d.md>"],
      [String.raw`d\\e.md`, String.raw`../../d\\e.md`],
      ["c%20d.md", "%2e%2e/%2e%2e/c%20d.md"],
      ["guide(v2).md", "../../escape(v2).md"]
    ] as const;
    const resolutionForms = [
      ["alias/../guide.md", "alias/../missing.md"],
      ["alias/%2e%2e/guide.md", "alias/%2e%2e/missing.md"],
      ["alias/.%2e/guide.md", "alias/.%2e/missing.md"],
      ["outward/../inward/guide.md", "outward/../inward/missing.md"],
      ["2026:guide.md", "2026:missing.md"],
      [String.raw`nested\guide.md`, String.raw`nested\missing.md`],
      ["nested%2Fguide.md", "nested%2Fmissing.md"],
      ["guide\u0000.md", "missing\u0000.md"]
    ] as const;
    const documents = [
      ...([0, 1] as const).map((side) => [
        ...destinations.map((targets) => `[Guide](${targets[side]})`),
        "[Guide][package]",
        `[package]: ${side === 0 ? "guide&lpar;v2&rpar;.md" : "../&period;&period;/escape.md"}`
      ]),
      ...([0, 1] as const).map((side) =>
        resolutionForms.map((targets) => `[Guide](${targets[side]})`)
      ),
      [
        "[Both inside](alias/../both.md)",
        "[Only URL exists](alias/../url-only.md)",
        "[URL outside](alias/../url-outside/guide.md)",
        "![Colon in source](2026:guide.md)",
        "![Colon in missing source](2026:missing.md)",
        "![Explicitly empty source](<>)",
        "[Explicitly empty link]()",
        "[Mail link](mailto:reader@example.com)",
        "![Mail source](mailto:reader@example.com)",
        "[Mail link reference][Mail Address]",
        "![Mail source reference][MAIL   ADDRESS]",
        "[Mail Address]: mailto:reader@example.com",
        "![empty source reference][]",
        "[empty source reference]: <>",
        "<ftp:guide.md>"
      ],
      [
        "![See [guide](draft.md)](diagram.png)",
        "![Nested ![inner](missing.png)](diagram.png)",
        "[![Real](missing-image.png)](guide.md)",
        "[![See [guide](draft.md)](diagram.png)](guide.md)",
        "[//]: unused.md",
        "[Guide][used]",
        "[used]: used.md",
        "<https://example.com/guide.md>",
        "![Real](missing-image.png)"
      ]
    ];
    const installedRepository = path.join(workspace, "installed/repository");
    const installed = path.join(installedRepository, "plugins/example");
    await cp(otherDirectory, installed, {
      recursive: true,
      verbatimSymlinks: true
    });
    await configureLinkFixture(installedRepository);
    const offline = path.join(workspace, "offline");
    await rename(directory, offline);
    try {
      await waitForFixtureTasks(
        documents.map(async (source, index) => {
          const file = path.join(installed, "docs", `destinations-${index}.md`);
          const markdown = `# Destination forms\n\n${source.join("\n\n")}\n`;
          await writeFile(file, markdown);
          const unchecked = renderedAttributes(
            micromark(markdown, { allowDangerousProtocol: true })
          );
          const failures = await Promise.all(
            renderedAttributes(micromark(markdown)).map(
              async ({ destination: href }, position) => {
                if (!href) {
                  return JSON.stringify(unchecked[position]?.destination ?? "");
                }
                const [target] = href.split(/[?#]/u, 1);
                if (!target || URL.canParse(href) || href.startsWith("/")) {
                  return null;
                }
                try {
                  await readFile(
                    `${path.dirname(file)}${path.sep}${decodeURIComponent(target)}`
                  );
                  await readFile(
                    fileURLToPath(new URL(href, pathToFileURL(file)))
                  );
                  return null;
                } catch {
                  return target;
                }
              }
            )
          );
          const expected = failures.filter((failure) => failure !== null);
          const result = runMarkdownlint(
            installedRepository,
            path.relative(installedRepository, file)
          );
          const diagnostics = result.output
            .split("\n")
            .filter((line) =>
              line.includes(" error docs/plugin-instruction-links ")
            );
          expect
            .soft(result.status, result.output)
            .toBe(expected.length > 0 ? 1 : 0);
          expect.soft(diagnostics, result.output).toHaveLength(expected.length);
          for (const target of new Set(expected)) {
            expect
              .soft(
                diagnostics.filter((line) => line.includes(`: ${target}.]`)),
                result.output
              )
              .toHaveLength(
                expected.filter((failure) => failure === target).length
              );
          }
          for (const target of expected.filter((failure) =>
            failure.startsWith("outward/")
          )) {
            expect
              .soft(diagnostics.find((line) => line.includes(`: ${target}.]`)))
              .toContain('[Context: "docs/outward"]');
          }
        })
      );
    } finally {
      await rename(offline, directory);
    }
    await waitForFixtureTasks([
      writeFile(path.join(external, "guide one.md"), "# Outside guide\n"),
      symlink(
        path.join(external, "nested"),
        path.join(references, "outward"),
        "dir"
      ),
      symlink(references, path.join(workspace, "inward"), "dir"),
      symlink(references, path.join(directory, "checkout-alias"), "dir"),
      symlink(skillDirectory, path.join(references, "internal"), "dir")
    ]);
    await waitForFixtureTasks(
      [
        {
          detail: "The linked path resolves outside its plugin",
          name: "outward",
          target: "../../references/outward/../guide%20one.md"
        },
        {
          detail: "The linked path names a location outside its plugin",
          name: "inward",
          target: "../../../../../inward/guide%20one.md"
        },
        {
          detail: "The linked path names a location outside its plugin",
          name: "checkout-alias",
          target: "../../../../checkout-alias/guide%20one.md"
        },
        {
          detail: "The linked path names a location outside its plugin",
          name: "outside",
          target: "../../../../fixtures/plugins/vendor/skills/example/SKILL.md"
        },
        {
          detail: "The linked path resolves outside its plugin",
          name: "internal",
          target: "../../references/internal/SKILL.md"
        }
      ].map(async ({ detail, name, target }) => {
        const file = path.join(skillDirectory, `${name}.md`);
        await writeFile(file, `# Symlinked target\n\n[Guide](${target})\n`);
        const result = runMarkdownlint(
          directory,
          path.relative(directory, file)
        );
        expect.soft(result.status, `${target}\n${result.output}`).toBe(1);
        expect.soft(result.output).toContain(`${detail}: ${target}.`);
        expect
          .soft(result.output.match(/error docs\/plugin-instruction-links/gu))
          .toHaveLength(1);
      })
    );
    await waitForFixtureTasks(
      Object.entries({
        duplicate: metadata.replace(
          "name: example",
          "name: example\nname: duplicate"
        ),
        alias: metadata.replace("*summary", "*missing")
      }).map(async ([kind, broken]) => {
        const invalidDirectory = path.join(otherDirectory, "skills", kind);
        await mkdir(invalidDirectory);
        const file = path.join(invalidDirectory, "SKILL.md");
        await writeFile(file, broken);
        const invalid = runMarkdownlint(
          directory,
          "--fix",
          path.relative(directory, file)
        );
        expect(invalid.status, invalid.output).toBe(1);
        expect(await readFile(file, "utf-8")).toBe(broken);
      })
    );
  } finally {
    await rm(workspace, { force: true, recursive: true });
  }
}, 60_000);

const missingTargets = [
  "missing.md",
  "<missing file.md>",
  String.raw`missing\(file\).md`,
  "missing&amp;file.md",
  "missing%20file.md"
];

const destinationForms = [
  ...["", "!"].flatMap((image) =>
    missingTargets.flatMap((target) =>
      ["", ' "title"'].map((title) => `${image}[label](${target}${title})`)
    )
  ),
  ...["", "!"].flatMap((image) =>
    ["[label][target]", "[target][]", "[target]"].map(
      (use) => `${image}${use}\n\n[target]: missing.md`
    )
  ),
  "[label][target]\n![label][target]\n\n[target]: missing.md",
  "[target]: missing.md",
  "[first][target]\n[second][target]\n\n[target]: missing.md",
  "<ftp:missing.md>",
  "<https://missing.invalid/missing.md>",
  "<missing@example.invalid>",
  "# [heading](missing.md)",
  "- [list](missing.md)",
  "> [quote](missing.md)",
  "| Heading |\n| --- |\n| [cell](missing.md) |",
  "![See [guide](missing-alt.md)](missing-image.md)",
  "![Nested ![inner](missing-alt.md)](missing-image.md)",
  "[![image](missing-inner.md)](missing-outer.md)",
  "[![image](missing-inner.md)\n](missing-outer.md)",
  "[label](\nmissing.md\n)",
  "[label](missing<!--token-->.md)",
  "[missing<!--token-->]\n\n[missing<!--other-->]: missing.md"
];

const corpus = [
  ...destinationForms.flatMap((form, index) =>
    Object.entries({
      plain: form,
      open: `<details>\n\n${form}\n\n</details>`,
      tight: `<details>\n${form.replaceAll("\n\n", "\n")}\n</details>`,
      span: `\`${form.replaceAll("\n", " ")}\``,
      fence: `\`\`\`markdown\n${form}\n\`\`\``,
      comment: `<!--\n${form.replaceAll("-->", "-- >")}\n-->`
    }).map(([context, source]) => [`${context}-${index}`, source] as const)
  ),
  ["html-review", "<details>\n[inside an HTML block](missing.md)\n</details>"],
  ["url-review", "[Guide](alias/../bounce/guide.md)"],
  ["absolute-review", "[Guide](abs/guide.md)"],
  [
    "reference-review",
    "![image][\u0000]\n\n[�]: mailto:missing@example.invalid"
  ]
] as const;

const expectedMissing = (markdown: string) => {
  const events = postprocess(
    parse()
      .document()
      .write(preprocess()(markdown, undefined, true))
  );
  const constructs = events
    .filter(([phase]) => phase === "enter")
    .map(([, token]) => token);
  const images = constructs.filter(({ type }) => type === "image");
  const emitted = constructs.filter(
    (token) =>
      ["link", "image", "autolinkProtocol", "autolinkEmail"].includes(
        token.type
      ) &&
      !images.some(
        (image) =>
          image.start.offset < token.start.offset &&
          token.end.offset <= image.end.offset
      )
  );
  const rendered = renderedAttributes(micromark(markdown));
  const unchecked = renderedAttributes(
    micromark(markdown, { allowDangerousProtocol: true })
  );
  expect(
    rendered.map(({ kind }) => kind),
    markdown
  ).toEqual(
    emitted.map(({ type }) => (type === "image" ? "img src" : "a href"))
  );
  return emitted.flatMap(({ start }, index) => {
    const destination = rendered[index]?.destination ?? "";
    return URL.canParse(destination) ||
      destination.startsWith("/") ||
      destination.startsWith("#") ||
      destination.startsWith("?")
      ? []
      : [
          {
            destination:
              destination || JSON.stringify(unchecked[index]?.destination),
            line: String(start.line)
          }
        ];
  });
};

test("instruction-link diagnostics agree with the whole-document renderer", async () => {
  const workspace = await mkdtemp(path.join(tmpdir(), "sinon-rendered-links-"));
  const directory = path.join(workspace, "repository");
  const external = path.join(workspace, "external");
  const docs = path.join(directory, "plugins/example/docs");
  const references = path.join(directory, "plugins/example/references");
  try {
    await mkdir(directory);
    await waitForFixtureTasks([
      configureLinkFixture(directory),
      mkdir(docs, { recursive: true }),
      mkdir(path.join(references, "nested"), { recursive: true }),
      mkdir(path.join(references, "bounce"), { recursive: true }),
      mkdir(path.join(directory, "outside")),
      mkdir(path.join(external, "docs"), { recursive: true })
    ]);
    await waitForFixtureTasks([
      symlink("../references/nested", path.join(docs, "alias"), "dir"),
      symlink("../../../outside/back", path.join(docs, "bounce"), "dir"),
      symlink(
        "../plugins/example/references",
        path.join(directory, "outside/back"),
        "dir"
      ),
      symlink(references, path.join(docs, "abs"), "dir"),
      symlink("loop", path.join(docs, "loop"), "dir"),
      symlink(external, path.join(directory, "plugins/external"), "dir"),
      writeFile(path.join(external, "docs/guide.md"), "# Guide\n"),
      writeFile(path.join(references, "guide.md"), "# Guide\n"),
      writeFile(path.join(references, "bounce/guide.md"), "# Guide\n")
    ]);
    const documents = [
      ...corpus.map(
        ([name, source]) => [`plugins/example/docs/${name}.md`, source] as const
      ),
      ["plugins/example/docs/loop-cap.md", "[Guide](loop/guide.md)"],
      ["plugins/external/docs/canonical-root.md", "[Guide](guide.md)"],
      [
        "plugins/example/docs/directory-target.md",
        "[Guide](../references/nested)"
      ]
    ].map(([file, source]) => ({
      file,
      markdown: `# Destination forms\n\n${source}\n`
    }));
    await waitForFixtureTasks(
      documents.map(async ({ file, markdown }) => {
        await writeFile(path.join(directory, file), markdown);
      })
    );
    const result = runMarkdownlint(
      directory,
      ...documents.map(({ file }) => file)
    );
    expect(result.status, result.output).toBe(1);
    const diagnostics = result.output
      .split("\n")
      .filter((line) => line.includes(" error docs/plugin-instruction-links "));
    const parsed = diagnostics.map(
      (line) =>
        /^(?<file>[^:]+):(?<line>\d+) error docs\/plugin-instruction-links [^[]+\[[^:]+: (?<destination>.*?)\.\](?: \[Context: .*\])?$/u.exec(
          line
        )?.groups
    );
    expect(parsed, result.output).not.toContain(undefined);
    for (const { file, markdown } of documents) {
      expect
        .soft(
          parsed
            .filter((group) => group?.file === file)
            .map((group) => ({
              destination: group?.destination,
              line: group?.line
            })),
          file
        )
        .toEqual(expectedMissing(markdown));
    }
    expect(result.output).toContain(
      '[The linked URL resolves outside its plugin: alias/../bounce/guide.md.] [Context: "docs/bounce"]'
    );
    expect(result.output).toContain(
      '[The linked path resolves outside its plugin: abs/guide.md.] [Context: "docs/abs"]'
    );
  } finally {
    await rm(workspace, { force: true, recursive: true });
  }
}, 35_000);

const boxes = [
  "# Box coverage",
  "",
  "  \u{1F600} \u2500\u2501 and \u257F",
  "",
  "`\u257F`",
  "",
  "<!-- -->\u2500 \u257F",
  "",
  "<!-- --> \u2500",
  "",
  "<!-- note",
  "end -->\u2500 \u257F",
  "",
  "<!-- \u2500 -->",
  "",
  "<!-- markdownlint-disable-next-line docs/no-box-drawing -->",
  "\u2500",
  "",
  "```text",
  ...Array.from({ length: 128 }, (_, index) =>
    String.fromCodePoint(0x25_00 + index)
  ),
  "ASCII +-- | and \u24FF\u2580",
  "```",
  ""
].join("\r\n");

const rangeLocations = Array.from({ length: 128 }, (_, index) => [
  index + 20,
  1
]);

test("a copied local box drawing rule preserves its diagnostics through CLI2", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "sinon-copied-boxes-"));
  try {
    await waitForFixtureTasks([
      cp(
        path.join(repositoryRoot, "rules/no-box-drawing.ts"),
        path.join(directory, "no-box-drawing.ts")
      ),
      writeFile(
        path.join(directory, ".markdownlint-cli2.jsonc"),
        JSON.stringify({
          config: { "docs/no-box-drawing": true },
          customRules: ["no-box-drawing.ts"]
        })
      ),
      writeFile(path.join(directory, "boxes.md"), boxes),
      writeFile(
        path.join(directory, "valid.md"),
        "# Valid\n\n```text\n+-- root\n|   child\n```\n\nAdjacent characters \u24FF \u2580.\n"
      )
    ]);
    const valid = runMarkdownlint(directory, "valid.md");
    expect(valid.status, valid.output).toBe(0);
    const invalid = runMarkdownlint(directory, "--fix", "boxes.md");
    expect(invalid.status, invalid.output).toBe(1);
    const diagnostics = invalid.output
      .split("\n")
      .filter((line) => line.startsWith("boxes.md:"));
    expect(
      diagnostics.map((line) => line.split(" error docs/no-box-drawing ")[0])
    ).toEqual(
      [[3, 6], [5, 2], [7, 9], [9, 10], [12, 8], ...rangeLocations].map(
        ([line, column]) => `boxes.md:${line}:${column}`
      )
    );
    expect(diagnostics[0]).toBe(
      'boxes.md:3:6 error docs/no-box-drawing Unicode box drawing characters are not allowed in Markdown [Use ASCII tree markers such as +-- and | instead.] [Context: "\u{1F600} \u2500\u2501 and \u257F"]'
    );
    expect(await readFile(path.join(directory, "boxes.md"), "utf-8")).toBe(
      boxes
    );
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}, 35_000);

test("the copied prose rule reports sentence and clause joins without fixing them", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "sinon-copied-prose-"));
  try {
    await waitForFixtureTasks([
      cp(
        path.join(
          repositoryRoot,
          "plugins/harness/tooling/pnpm/rules/prose-format.ts"
        ),
        path.join(directory, "prose-format.ts")
      ),
      writeFile(
        path.join(directory, ".markdownlint-cli2.jsonc"),
        JSON.stringify({
          config: { default: false, "docs/prose-format": true },
          customRules: ["prose-format.ts"]
        })
      ),
      ...["valid", "invalid"].map(async (name) => {
        await cp(
          path.join(
            repositoryRoot,
            `rules/fixtures/prose-format/${name}.md.txt`
          ),
          path.join(directory, `${name}.md`)
        );
      })
    ]);
    const valid = runMarkdownlint(directory, "valid.md");
    expect(valid.status, valid.output).toBe(0);
    const invalid = runMarkdownlint(directory, "--fix", "invalid.md");
    expect(invalid.status, invalid.output).toBe(1);
    expect(
      invalid.output
        .split("\n")
        .filter((line) => line.startsWith("invalid.md:"))
    ).toEqual(
      [1, 3, 5, 7, 9, 12, 14, 16].map(
        (line) =>
          `invalid.md:${line} error docs/prose-format Prose sentences must be separated by source lines [${line === 7 || line === 16 ? "Do not join prose with semicolons." : "Put each sentence on its own source line."}]`
      )
    );
    expect(await readFile(path.join(directory, "invalid.md"), "utf-8")).toBe(
      await readFile(
        path.join(repositoryRoot, "rules/fixtures/prose-format/invalid.md.txt"),
        "utf-8"
      )
    );
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}, 35_000);
