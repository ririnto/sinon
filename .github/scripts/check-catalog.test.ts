import { spawnSync } from "node:child_process";
import { mkdir, mkdtempDisposable, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { test } from "vitest";

import { waitForFixtureTasks } from "../../plugins/harness/tests/fixture-command.ts";

const claudeCatalog = ".claude-plugin/marketplace.json";
const codexCatalog = ".agents/plugins/marketplace.json";
const version = "2026.12.12-1";
const url = "https://example.invalid/example.git";

const runCheck = async (
  files: Readonly<Record<string, unknown>>,
  escape?: boolean
) => {
  await using temporary = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-catalog-")
  );
  await using outside = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-catalog-outside-")
  );
  await waitForFixtureTasks(
    Object.entries(files).map(async ([file, contents]) => {
      const target = path.join(temporary.path, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(
        target,
        typeof contents === "string" ? contents : JSON.stringify(contents)
      );
    })
  );
  if (escape === true) {
    await writeFile(path.join(outside.path, "SKILL.md"), "# Outside");
    await mkdir(path.join(temporary.path, "plugins/example/skills"), {
      recursive: true
    });
    await symlink(
      outside.path,
      path.join(temporary.path, "plugins/example/skills/escape")
    );
  }
  return spawnSync(
    process.execPath,
    [path.join(import.meta.dirname, "check-catalog.ts"), temporary.path],
    { encoding: "utf-8" }
  );
};

const local = (name: string) => ({
  name,
  source: `./plugins/${name}`,
  version
});
const codexLocal = (name: string) => ({
  name,
  source: { source: "local", path: `./plugins/${name}` },
  version
});
const remote = (name: string, remoteUrl = url) => ({
  name,
  source: { source: "url", url: remoteUrl }
});
const manifest = (name: string) => ({ name, version });
const catalogs = (claude: unknown[], codex: unknown[]) => ({
  [claudeCatalog]: { version, plugins: claude },
  [codexCatalog]: { plugins: codex }
});

test.concurrent("reports sorted local, remote and intentional host-only entries", async ({
  expect
}) => {
  const result = await runCheck({
    ...catalogs(
      [local("shared"), local("inline"), remote("codex-app-server")],
      [codexLocal("shared"), codexLocal("codex-only")]
    ),
    "plugins/shared/.claude-plugin/plugin.json": manifest("shared"),
    "plugins/shared/.codex-plugin/plugin.json": manifest("shared"),
    "plugins/shared/skills/example/SKILL.md": "# Example",
    "plugins/inline/skills/inline/SKILL.md": "# Inline",
    "plugins/codex-only/.codex-plugin/plugin.json": manifest("codex-only"),
    "plugins/codex-only/skills/only/SKILL.md": "# Only"
  });
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual([
    {
      name: "codex-app-server",
      claude: { source: url, version: null, skills: null },
      codex: null
    },
    {
      name: "codex-only",
      claude: null,
      codex: {
        source: "plugins/codex-only",
        version,
        skills: ["plugins/codex-only/skills/only/SKILL.md"]
      }
    },
    {
      name: "inline",
      claude: {
        source: "plugins/inline",
        version,
        skills: ["plugins/inline/skills/inline/SKILL.md"]
      },
      codex: null
    },
    {
      name: "shared",
      claude: {
        source: "plugins/shared",
        version,
        skills: ["plugins/shared/skills/example/SKILL.md"]
      },
      codex: {
        source: "plugins/shared",
        version,
        skills: ["plugins/shared/skills/example/SKILL.md"]
      }
    }
  ]);
});

test.concurrent("rejects codex-app-server in the Codex catalog", async ({
  expect
}) => {
  const result = await runCheck(
    catalogs([remote("codex-app-server")], [remote("codex-app-server")])
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("codex-app-server");
});

test.concurrent("reports a missing default skill entrypoint", async ({
  expect
}) => {
  const result = await runCheck({
    ...catalogs([local("example")], []),
    "plugins/example/skills/broken/README.md": "# Broken"
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("plugins/example/skills/broken");
  expect(result.stderr).toContain("SKILL.md");
});

test.concurrent("reports mismatched versions", async ({ expect }) => {
  const result = await runCheck({
    ...catalogs(
      [local("example")],
      [{ ...codexLocal("example"), version: "2026.12.12-2" }]
    ),
    "plugins/example/.codex-plugin/plugin.json": manifest("example")
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("example");
  expect(result.stderr).toContain("version");
});

test.concurrent("reports mismatched external sources", async ({ expect }) => {
  const result = await runCheck(
    catalogs(
      [remote("example")],
      [remote("example", "https://example.invalid/other.git")]
    )
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("example");
});

test.concurrent("rejects skill paths that escape the repository", async ({
  expect
}) => {
  const result = await runCheck(
    {
      ...catalogs([local("example")], []),
      "plugins/example/settings.json": {}
    },
    true
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("escape");
});

test.concurrent("compares declared entrypoints without reading installed plugins", async ({
  expect
}) => {
  const result = await runCheck({
    ...catalogs(
      [{ ...local("example"), skills: ["./commands/one", "./commands/two"] }],
      [codexLocal("example")]
    ),
    "plugins/example/.codex-plugin/plugin.json": {
      ...manifest("example"),
      skills: "./commands/one"
    },
    "plugins/example/commands/one/SKILL.md": "# One",
    "plugins/example/commands/two/SKILL.md": "# Two"
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("inconsistent skill entrypoints");
  expect(result.stdout).toContain("plugins/example/commands/two/SKILL.md");
});

test.concurrent.for([
  { skills: "./extra", status: 1 },
  { skills: ["./skills", "./extra", "./extra/other", "./listed"], status: 0 }
])(
  "combines Claude skill roots and compares Codex skills $skills",
  async ({ skills, status }, { expect }) => {
    const result = await runCheck({
      ...catalogs(
        [{ ...local("example"), skills: "./listed" }],
        [codexLocal("example")]
      ),
      "plugins/example/.claude-plugin/plugin.json": {
        ...manifest("example"),
        skills: "./extra"
      },
      "plugins/example/.codex-plugin/plugin.json": {
        ...manifest("example"),
        skills
      },
      "plugins/example/skills/local/SKILL.md": "# Local",
      "plugins/example/extra/other/SKILL.md": "# Other",
      "plugins/example/listed/SKILL.md": "# Listed"
    });
    expect(result.status, result.stderr).toBe(status);
    const entry: unknown = JSON.parse(result.stdout);
    const all = [
      "plugins/example/extra/other/SKILL.md",
      "plugins/example/listed/SKILL.md",
      "plugins/example/skills/local/SKILL.md"
    ];
    expect(entry).toMatchObject([
      {
        claude: { skills: all },
        codex: {
          skills: status === 0 ? all : ["plugins/example/extra/other/SKILL.md"]
        }
      }
    ]);
  }
);

test.concurrent("uses the native Codex manifest before the catalog fallback", async ({
  expect
}) => {
  const result = await runCheck({
    ...catalogs([], [{ ...codexLocal("example"), skills: "./missing" }]),
    "plugins/example/.codex-plugin/plugin.json": manifest("example"),
    "plugins/example/skills/local/SKILL.md": "# Local"
  });
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject([
    { codex: { skills: ["plugins/example/skills/local/SKILL.md"] } }
  ]);
});

test.concurrent("rejects conflicting Claude skill declarations in non-strict mode", async ({
  expect
}) => {
  const result = await runCheck({
    ...catalogs(
      [{ ...local("example"), skills: "./extra", strict: false }],
      []
    ),
    "plugins/example/.claude-plugin/plugin.json": manifest("example"),
    "plugins/example/extra/other/SKILL.md": "# Other"
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("conflicting");
  expect(JSON.parse(result.stdout)).toMatchObject([
    { claude: { source: "plugins/example", version, skills: [] } }
  ]);
});

test.concurrent("reports a lone Claude root skill missing from Codex", async ({
  expect
}) => {
  const result = await runCheck({
    ...catalogs([local("example")], [codexLocal("example")]),
    "plugins/example/.claude-plugin/plugin.json": manifest("example"),
    "plugins/example/.codex-plugin/plugin.json": manifest("example"),
    "plugins/example/SKILL.md": "# Example"
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("inconsistent skill entrypoints");
  expect(JSON.parse(result.stdout)).toMatchObject([
    {
      claude: { skills: ["plugins/example/SKILL.md"] },
      codex: { skills: [] }
    }
  ]);
});

test.concurrent.for([
  { entry: {}, file: "skills/README.md" },
  { entry: { skills: [] }, file: "README.md" }
])(
  "keeps an empty Claude skill selection with $file and $entry",
  async ({ entry, file }, { expect }) => {
    const result = await runCheck({
      ...catalogs([{ ...local("example"), ...entry }], []),
      "plugins/example/SKILL.md": "# Example",
      [`plugins/example/${file}`]: "# Readme"
    });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject([
      { claude: { skills: [] } }
    ]);
  }
);

test.concurrent.for([".", "./"])(
  "accepts Claude's plugin root %s alongside default skills",
  async (skills, { expect }) => {
    const result = await runCheck({
      ...catalogs([{ ...local("example"), skills }], []),
      "plugins/example/.claude-plugin/plugin.json": manifest("example"),
      "plugins/example/example/SKILL.md": "# Example",
      "plugins/example/skills/local/SKILL.md": "# Local"
    });
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject([
      {
        claude: {
          skills: [
            "plugins/example/example/SKILL.md",
            "plugins/example/skills/local/SKILL.md"
          ]
        }
      }
    ]);
  }
);

test.concurrent("scans nested Codex skills within the native depth limit", async ({
  expect
}) => {
  const result = await runCheck({
    ...catalogs([], [codexLocal("example")]),
    "plugins/example/.codex-plugin/plugin.json": manifest("example"),
    "plugins/example/skills/group/demo/SKILL.md": "# Grouped",
    "plugins/example/skills/group/.hidden/SKILL.md": "# Hidden",
    "plugins/example/skills/a/b/c/d/e/f/SKILL.md": "# At the limit",
    "plugins/example/skills/a/b/c/d/e/f/g/SKILL.md": "# Beyond the limit"
  });
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject([
    {
      codex: {
        skills: [
          "plugins/example/skills/a/b/c/d/e/f/SKILL.md",
          "plugins/example/skills/group/demo/SKILL.md"
        ]
      }
    }
  ]);
});

test.concurrent.for([
  { skills: "extra" },
  { skills: "./" },
  { skills: ["./extra", 1] }
])(
  "reports an invalid Codex declaration $skills and scans the default root",
  async ({ skills }, { expect }) => {
    const result = await runCheck({
      ...catalogs([], [codexLocal("example")]),
      "plugins/example/.codex-plugin/plugin.json": {
        ...manifest("example"),
        skills
      },
      "plugins/example/extra/other/SKILL.md": "# Other",
      "plugins/example/skills/local/SKILL.md": "# Local"
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("invalid skill path");
    expect(JSON.parse(result.stdout)).toMatchObject([
      { codex: { skills: ["plugins/example/skills/local/SKILL.md"] } }
    ]);
  }
);

test.concurrent.for(["./missing", "../other", "./empty", "other"])(
  "rejects a broken skill reference %s",
  async (skills, { expect }) => {
    const result = await runCheck({
      ...catalogs([{ ...local("example"), skills }], []),
      "plugins/example/empty/README.md": "# Empty",
      "plugins/example/other/SKILL.md": "# Other"
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("example");
    expect(result.stderr).toContain("skill");
  }
);

test.concurrent("names the missing external catalog", async ({ expect }) => {
  const result = await runCheck(catalogs([remote("example")], []));
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(codexCatalog);
  expect(result.stderr).toContain("example");
});

const portable = {
  ...manifest("example"),
  $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"
};

test.concurrent("reports only direct portable skills even with a catalog override", async ({
  expect
}) => {
  const result = await runCheck({
    ...catalogs([], [{ ...codexLocal("example"), skills: "./extra" }]),
    "plugins/example/plugin.json": portable,
    "plugins/example/extra/other/SKILL.md": "# Other",
    "plugins/example/skills/demo/SKILL.md": "# Demo",
    "plugins/example/skills/demo/references/sample/SKILL.md": "# Sample"
  });
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject([
    { codex: { skills: ["plugins/example/skills/demo/SKILL.md"] } }
  ]);
});

test.concurrent.for([
  {
    root: { ...portable, version: "2026.12.13-1" },
    native: false,
    issue: "conflicting versions"
  },
  {
    root: {
      ...portable,
      $schema: "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json"
    },
    native: false,
    issue: "schema"
  },
  { root: portable, native: true, issue: "choose one" }
])(
  "rejects a portable release with $issue",
  async ({ root, native, issue }, { expect }) => {
    const result = await runCheck({
      ...catalogs([], [codexLocal("example")]),
      "plugins/example/plugin.json": root,
      ...(native
        ? { "plugins/example/.codex-plugin/plugin.json": manifest("example") }
        : {})
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(issue);
  }
);
