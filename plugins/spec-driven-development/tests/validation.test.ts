import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";

import { validateDocument } from "../skills/spec-driven-development/scripts/sdd/validation.js";
import { repositoryPaths } from "./test-support/paths.js";

test.concurrent.each([
  ["spec", "domain/SPEC.md"],
  ["research", "research/library/demo-lib/RESEARCH.md"]
] as const)(
  "validateDocument marks a valid %s as passed",
  (kind, relativePath) => {
    expect(
      validateDocument(
        path.join(repositoryPaths.sddFixtureRoot, relativePath),
        kind
      ).passed
    ).toBe(true);
  }
);

test.concurrent.each(["", "# ", "## Not a title", "```\n# Not a title\n```"])(
  "validateDocument rejects a missing or invalid body title %j",
  async (heading) => {
    await using scratch = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-sdd-title-")
    );
    const filePath = path.join(scratch.path, "CONTRACT.md");
    await writeFile(
      filePath,
      `---\ndescription: Example\nlast_updated: '2026-01-01'\n---\n\n${heading}\n`
    );
    expect(validateDocument(filePath, "contract").passed).toBe(false);
  }
);

test.concurrent("validateDocument rejects a frontmatter title even with a body title", async () => {
  await using scratch = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-sdd-title-")
  );
  const filePath = path.join(scratch.path, "CONTRACT.md");
  await writeFile(
    filePath,
    "---\ntitle: Old\ndescription: Example\nlast_updated: '2026-01-01'\n---\n\n# New\n"
  );
  expect(validateDocument(filePath, "contract").passed).toBe(false);
});

test.concurrent.each([
  "draft",
  "review",
  "approved",
  "wip",
  "implemented",
  "deprecated",
  "superseded",
  "removed"
])("validateDocument accepts the %s SPEC status", async (status) => {
  await using scratch = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-sdd-status-")
  );
  const filePath = path.join(scratch.path, "SPEC.md");
  await writeFile(
    filePath,
    `---\ndescription: Example.\nlast_updated: "2026-10-23"\nstatus: ${status}\ncall: []\n---\n\n# Status Example\n`
  );
  expect(validateDocument(filePath, "spec")).toEqual({
    errors: [],
    passed: true
  });
});

test.concurrent.each([
  ["number", "status: 1"],
  ["null", "status: null"],
  ["list", "status: [draft]"],
  ["mapping", "status: {value: draft}"],
  ["missing", ""],
  ["unknown string", "status: unknown"],
  ["quoted numeric string", 'status: "1"']
])("validateDocument rejects a %s SPEC status", async (_kind, statusField) => {
  await using scratch = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-sdd-status-")
  );
  const filePath = path.join(scratch.path, "SPEC.md");
  await writeFile(
    filePath,
    `---\ndescription: Example.\nlast_updated: "2026-10-23"\n${statusField}\ncall: []\n---\n\n# Status Example\n`
  );
  const result = validateDocument(filePath, "spec");
  expect(result.passed).toBe(false);
  expect(result.errors).toContainEqual(expect.stringContaining("status"));
});
