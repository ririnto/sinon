import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test, vi } from "vitest";

import { main } from "../skills/spec-driven-development/scripts/sdd/cli.js";
import { repositoryPaths } from "./test-support/paths.js";

const runCli = (args: readonly string[]) =>
  spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      fileURLToPath(
        new URL(
          "../skills/spec-driven-development/scripts/sdd.ts",
          import.meta.url
        )
      ),
      ...args
    ],
    { encoding: "utf-8" }
  );

test("generate-diagram prints the linked fixture", () => {
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(["generate-diagram", repositoryPaths.sddFixtureRoot])).toBe(0);
  expect(output.mock.calls).toEqual([
    [
      [
        "flowchart TD",
        '  domain_ingest_SPEC_md["Domain Ingest"]',
        '  domain_SPEC_md["Domain Capability"]',
        "  domain_SPEC_md --> domain_ingest_SPEC_md"
      ].join("\n")
    ]
  ]);
  expect(errors).not.toHaveBeenCalled();
});

test("diagram generation keeps colliding path IDs distinct", () => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-graph-")
  );
  const specRoot = path.join(scratch.path, "spec");
  const callerPath = path.join(specRoot, "domain", "foo-bar", "SPEC.md");
  const calleePath = path.join(specRoot, "domain", "foo_bar", "SPEC.md");
  mkdirSync(path.dirname(callerPath), { recursive: true });
  mkdirSync(path.dirname(calleePath), { recursive: true });
  writeFileSync(
    callerPath,
    '---\ndescription: Example.\nlast_updated: "2026-10-23"\nstatus: implemented\ncall:\n  - ../foo_bar/SPEC.md\n---\n\n# Hyphen Caller\n'
  );
  writeFileSync(
    calleePath,
    '---\ndescription: Example.\nlast_updated: "2026-10-23"\nstatus: implemented\ncall: []\n---\n\n# Underscore Callee\n'
  );
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(["validate", scratch.path])).toBe(0);
  expect(errors).not.toHaveBeenCalled();
  output.mockClear();
  expect(main(["generate-diagram", specRoot])).toBe(0);
  const diagram = String(output.mock.calls[0]?.[0] ?? "");
  const callerId = /^\s+(?<id>[A-Za-z0-9_]+)\["Hyphen Caller"\]$/mu.exec(
    diagram
  )?.groups?.id;
  const calleeId = /^\s+(?<id>[A-Za-z0-9_]+)\["Underscore Callee"\]$/mu.exec(
    diagram
  )?.groups?.id;
  expect(callerId).toBeDefined();
  expect(calleeId).toBeDefined();
  expect(callerId).not.toBe(calleeId);
  expect(diagram.split("\n").filter((line) => line.includes("-->"))).toEqual([
    `  ${callerId} --> ${calleeId}`
  ]);
  expect(errors).not.toHaveBeenCalled();
});

test.each([
  [[], 1],
  [["--help"], 0],
  [["validate", repositoryPaths.sddFixtureRoot, "--unknown"], 1],
  [["unknown-command"], 1]
] as const)("main reports the command outcome for %j", (args, expected) => {
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(args)).toBe(expected);
  expect(output).not.toHaveBeenCalled();
  expect(errors).toHaveBeenCalled();
});

test("list-tags preserves lexical ordering and counts", () => {
  using scratch = mkdtempDisposableSync(path.join(tmpdir(), "sinon-sdd-tags-"));
  writeFileSync(
    path.join(scratch.path, "SPEC.md"),
    '---\ntag: [z, Z, alpha, "2", "10", z]\n---\n'
  );
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  expect(main(["list-tags", scratch.path, "--count"])).toBe(0);
  expect(output.mock.calls).toEqual([
    ["10\t1"],
    ["2\t1"],
    ["Z\t1"],
    ["alpha\t1"],
    ["z\t2"]
  ]);
});

test.each([
  ["mixed document kinds", [], ["domain", "ingest", "research"]],
  ["SPEC documents only", ["--kind", "spec"], ["domain", "ingest"]]
] as const)(
  "list-tags lists %s without errors",
  (_description, options, expected) => {
    using output = vi.spyOn(console, "log").mockImplementation(() => {});
    using errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      main(["list-tags", repositoryPaths.sddFixtureRoot, ...options])
    ).toBe(0);
    expect(output.mock.calls.map(([line]: unknown[]) => line)).toEqual(
      expected
    );
    expect(errors).not.toHaveBeenCalled();
  }
);

test.each([
  ["mixed document kinds", []],
  ["SPEC documents only", ["--kind", "spec"]]
] as const)(
  "list-frontmatter finds the known inbound SPEC caller for %s without errors",
  (_description, options) => {
    using output = vi.spyOn(console, "log").mockImplementation(() => {});
    using errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      main([
        "list-frontmatter",
        repositoryPaths.sddFixtureRoot,
        "--inbound-of",
        "spec/domain/ingest/SPEC.md",
        ...options
      ])
    ).toBe(0);
    expect(output.mock.calls).toEqual([
      [
        [
          "target\tsource\traw_link",
          `spec/domain/ingest/SPEC.md\t${path.join(repositoryPaths.sddFixtureRoot, "domain", "SPEC.md")}\t./ingest/SPEC.md`
        ].join("\n")
      ]
    ]);
    expect(errors).not.toHaveBeenCalled();
  }
);

test.each([
  ["empty", "---\n---\n\n# Changelog\n", "Empty YAML frontmatter"],
  [
    "unterminated",
    "---\ntitle: Missing closing delimiter\n",
    "Unterminated YAML frontmatter"
  ]
] as const)(
  "list-tags still rejects %s frontmatter",
  (_kind, content, diagnostic) => {
    using scratch = mkdtempDisposableSync(
      path.join(tmpdir(), "sinon-sdd-empty-yaml-")
    );
    const changelogPath = path.join(scratch.path, "CHANGELOG.md");
    writeFileSync(changelogPath, content);
    using errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main(["list-tags", scratch.path])).toBe(1);
    expect(errors).toHaveBeenCalledWith(
      expect.stringContaining(`${changelogPath}]: ${diagnostic}`)
    );
  }
);

test("validate reports an invalid status and exits nonzero", () => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-status-cli-")
  );
  const specDirectory = path.join(scratch.path, "spec", "domain");
  mkdirSync(specDirectory, { recursive: true });
  const file = path.join(specDirectory, "SPEC.md");
  writeFileSync(
    file,
    '---\ndescription: Example.\nlast_updated: "2026-10-23"\nstatus: unknown\ncall: []\n---\n\n# Status Example\n'
  );
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(["validate", scratch.path])).toBe(1);
  expect(errors).toHaveBeenCalledWith(expect.stringContaining(file));
  expect(errors).toHaveBeenCalledWith(expect.stringContaining("status"));
});

test("validate rejects a directory named SPEC.md as a call target", () => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-call-target-")
  );
  const specRoot = path.join(scratch.path, "spec");
  const callerPath = path.join(specRoot, "SPEC.md");
  mkdirSync(path.join(specRoot, "callee", "SPEC.md"), { recursive: true });
  writeFileSync(
    callerPath,
    "---\ndescription: Example.\nlast_updated: 2026-10-23\nstatus: draft\ncall:\n  - ./callee/SPEC.md\n---\n\n# Caller\n"
  );
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(["validate", specRoot])).toBe(1);
  expect(errors.mock.calls).toEqual([
    [`FAIL [${callerPath}]: call target is not a file: ./callee/SPEC.md`]
  ]);
});

test.each([
  ["./callee/SPEC.md", true],
  ["path: ./callee/SPEC.md", true],
  ["path: [./callee/SPEC.md]", false]
])("SPEC dependency consumers accept only scalar paths: %s", (call, valid) => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-call-path-")
  );
  const specRoot = path.join(scratch.path, "spec");
  const calleePath = path.join(specRoot, "callee", "SPEC.md");
  mkdirSync(path.dirname(calleePath), { recursive: true });
  writeFileSync(
    path.join(specRoot, "SPEC.md"),
    `---\ndescription: Example.\nlast_updated: 2026-10-23\nstatus: draft\ncall:\n  - ${call}\n---\n\n# Caller\n`
  );
  writeFileSync(
    calleePath,
    "---\ndescription: Example.\nlast_updated: 2026-10-23\nstatus: draft\ncall: []\n---\n\n# Callee\n"
  );
  const validation = runCli(["validate", specRoot]);
  expect(validation.status).toBe(valid ? 0 : 1);
  if (!valid) {
    expect(validation.stderr).toContain(
      "call entries must be relative SPEC.md links"
    );
  }
  const diagram = runCli(["generate-diagram", specRoot]);
  expect(diagram.status).toBe(0);
  expect(diagram.stdout.includes("-->")).toBe(valid);
  const inbound = runCli([
    "list-frontmatter",
    specRoot,
    "--inbound-of",
    calleePath,
    "--jsonl"
  ]);
  expect(inbound.status).toBe(0);
  expect(inbound.stdout.trim().length > 0).toBe(valid);
});

test("generate-diagram prints the containing directory when the title is missing", () => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-untitled-")
  );
  const specDirectory = path.join(scratch.path, "untitled");
  mkdirSync(specDirectory);
  writeFileSync(
    path.join(specDirectory, "SPEC.md"),
    "---\nstatus: draft\n---\n"
  );
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(["generate-diagram", scratch.path])).toBe(0);
  expect(output.mock.calls).toEqual([
    ['flowchart TD\n  untitled_SPEC_md["untitled"]']
  ]);
  expect(errors).not.toHaveBeenCalled();
});

test.each([
  ["2024-02-29", 0],
  ["2000-02-29", 0],
  ["1900-02-29", 1],
  ["2026-04-31", 1],
  ["2026-13-01", 1]
])("validate checks last_updated calendar date %s", (date, status) => {
  using scratch = mkdtempDisposableSync(path.join(tmpdir(), "sdd-date-"));
  const specRoot = path.join(scratch.path, "spec");
  mkdirSync(specRoot);
  writeFileSync(
    path.join(specRoot, "SPEC.md"),
    `---\ndescription: Example.\nlast_updated: ${date}\nstatus: implemented\ncall: []\n---\n\n# Example\n`
  );
  const result = runCli(["validate", specRoot]);
  expect(result.status).toBe(status);
  if (status === 1) {
    expect(result.stderr).toContain("last_updated must be a calendar date");
  } else {
    expect(result.stdout).toContain("- Passed: 1");
    expect(result.stderr).toBe("");
  }
});

test.each([["--kind", "typo"], ["--kind", "spec"], ["--count"]])(
  "validate rejects the unsupported option %s",
  (...options) => {
    const [option] = options;
    const result = runCli([
      "validate",
      repositoryPaths.sddFixtureRoot,
      ...options
    ]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      `Unsupported option for validate: ${option}`
    );
    expect(result.stdout).toBe("");
  }
);

test("validate rejects a second path before scanning documents", () => {
  const result = runCli([
    "validate",
    repositoryPaths.sddFixtureRoot,
    path.dirname(repositoryPaths.sddFixtureRoot)
  ]);
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
});

test("validate still accepts help", () => {
  const result = runCli(["validate", "--help"]);
  expect(result.status).toBe(0);
  expect(result.stderr).toContain("validate [spec_path]");
});

test.each(["list-tags", "list-frontmatter"])(
  "%s still filters documents by kind",
  (command) => {
    const result = runCli([
      command,
      repositoryPaths.sddFixtureRoot,
      "--kind",
      "research"
    ]);
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("research");
    expect(result.stdout).not.toContain("ingest");
  }
);
