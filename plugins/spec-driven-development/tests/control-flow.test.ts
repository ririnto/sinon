import { mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, vi } from "vitest";

import { main } from "../skills/spec-driven-development/scripts/sdd/cli.js";

test.each([
  ["child/SPEC.md", ["child/SPEC.md#first", "../child/SPEC.md"]],
  ["spec/child/SPEC.md", ["../child/SPEC.md"]],
  ["../child/SPEC.md", ["../child/SPEC.md"]],
  ["absolute#fragment", ["../child/SPEC.md"]],
  ["child/RESEARCH.md", []],
  ["#fragment", []],
  ["https://example.invalid/SPEC.md", []]
] as const)(
  "list-frontmatter resolves inbound query %s and excludes unsupported calls",
  (query, expectedLinks) => {
    using scratch = mkdtempDisposableSync(
      path.join(tmpdir(), "sinon-sdd-links-")
    );
    const specRoot = path.join(scratch.path, "spec");
    const moduleDirectory = path.join(specRoot, "module");
    mkdirSync(moduleDirectory, { recursive: true });
    const source = path.join(moduleDirectory, "RESEARCH.md");
    const absolute = path.join(specRoot, "child/SPEC.md");
    const target =
      query === "absolute#fragment" ? `${absolute}#fragment` : query;
    writeFileSync(
      path.join(moduleDirectory, "SPEC.md"),
      '---\ncall: "child/SPEC.md"\n---\n'
    );
    writeFileSync(
      source,
      `---\n${JSON.stringify({
        call: [
          " child/SPEC.md#first ",
          { path: "child/SPEC.md#duplicate" },
          { path: "../child/SPEC.md" },
          { path: "../../child/SPEC.md" },
          "https://example.invalid/SPEC.md",
          absolute,
          "child/RESEARCH.md",
          { path: 0 },
          { path: null },
          null,
          [],
          "#fragment"
        ],
        title: "Caller"
      })}\n---\n`
    );
    using output = vi.spyOn(console, "log").mockImplementation(() => {});
    using errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      main(["list-frontmatter", moduleDirectory, "--inbound-of", target])
    ).toBe(0);
    expect(output.mock.calls).toEqual([
      [
        [
          "target\tsource\traw_link",
          ...expectedLinks.map((link) => `${target}\t${source}\t${link}`)
        ].join("\n")
      ]
    ]);
    expect(errors).not.toHaveBeenCalled();
  }
);

test.each([
  "# Changelog\n",
  "## 2026-01-01 - First\n\n## 2026-10-01 - Second\n"
])("validate ignores changelog layout %j", (changelog) => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-validate-")
  );
  const specRoot = path.join(scratch.path, "spec");
  mkdirSync(specRoot);
  writeFileSync(
    path.join(specRoot, "SPEC.md"),
    '---\ndescription: Example.\nlast_updated: "2026-10-23"\nstatus: draft\ncall: []\n---\n\n# Example\n'
  );
  writeFileSync(path.join(specRoot, "CHANGELOG.md"), changelog);
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(["validate", specRoot])).toBe(0);
  expect(output.mock.calls).toEqual([
    ["Validation Summary"],
    ["- Total checks: 1"],
    ["- Passed: 1"],
    ["- Failed: 0"],
    [`OK: Validation complete for ${specRoot}`]
  ]);
  expect(errors).not.toHaveBeenCalled();
});
