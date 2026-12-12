import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, vi } from "vitest";

import { main } from "../skills/spec-driven-development/scripts/sdd/cli.js";

test.each([
  ["tag", "", []],
  ["tag", "tag: null", []],
  ["tag", 'tag: ""', []],
  ["tag", 'tag: "  "', []],
  ["tag", 'tag: " item "', ["item"]],
  ["tag", "tag: 0", ["0"]],
  ["tag", 'tag: [" item ", "", 2]', ["item", "2"]],
  ["subject", "", ""],
  ["subject", "subject: null", ""],
  ["subject", "subject: {}", ""],
  ["subject", "subject: {name: model}", "model@"],
  ["subject", 'subject: {version: "2"}', "@2"],
  ["subject", 'subject: {name: model, version: "2"}', "model@2"]
] as const)(
  "list-frontmatter renders %s from %j",
  (field, frontmatter, expected) => {
    using scratch = mkdtempDisposableSync(
      path.join(tmpdir(), "sinon-sdd-record-")
    );
    const file = path.join(scratch.path, "SPEC.md");
    writeFileSync(
      file,
      `---\ndescription: Example\n${frontmatter}\n---\n\n# Example\n`
    );
    using output = vi.spyOn(console, "log").mockImplementation(() => {});
    using errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      main(["list-frontmatter", scratch.path, "--jsonl", "--fields", field])
    ).toBe(0);
    expect(output).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(output.mock.calls[0]?.[0]))).toEqual({
      [field]: expected,
      file
    });
    expect(errors).not.toHaveBeenCalled();
  }
);

test.each([
  [["--kind", "research"], [{ name: "RESEARCH.md", title: "Research" }]],
  [["--filter", "status=implemented"], [{ name: "SPEC.md", title: "Ingest" }]],
  [["--filter", "status=removed"], []],
  [
    ["--tag", "domain"],
    [
      { name: "RESEARCH.md", title: "Research" },
      { name: "SPEC.md", title: "Ingest" }
    ]
  ],
  [["--tag", "missing"], []],
  [["--filter", "category=api"], [{ name: "SPEC.md", title: "Ingest" }]],
  [
    [
      "--tag",
      "domain",
      "--filter",
      "category=api",
      "--filter",
      "status=implemented"
    ],
    [{ name: "SPEC.md", title: "Ingest" }]
  ],
  [
    ["--tag", "domain", "--filter", "category=api", "--filter", "status=draft"],
    []
  ]
] as const)("list-frontmatter applies selection %j", (options, expected) => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-selection-")
  );
  writeFileSync(
    path.join(scratch.path, "SPEC.md"),
    "---\nstatus: implemented\ntag: [ingest, domain]\ncategory: [api, ui]\n---\n\n# Ingest\n"
  );
  writeFileSync(
    path.join(scratch.path, "RESEARCH.md"),
    '---\nstatus: draft\ntag: " domain "\ncategory: cli\n---\n\n# Research\n'
  );
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(
    main([
      "list-frontmatter",
      scratch.path,
      "--jsonl",
      "--fields",
      "title",
      ...options
    ])
  ).toBe(0);
  expect(output).toHaveBeenCalledTimes(1);
  expect(
    String(output.mock.calls[0]?.[0])
      .split("\n")
      .filter(Boolean)
      .map((row): unknown => JSON.parse(row))
  ).toEqual(
    expected.map(({ name, title }) => ({
      file: path.join(scratch.path, name),
      title
    }))
  );
  expect(errors).not.toHaveBeenCalled();
});

test("list-frontmatter preserves JavaScript coercion for non-scalar YAML fields", () => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-coercion-")
  );
  const file = path.join(scratch.path, "SPEC.md");
  writeFileSync(
    file,
    "---\ncreated: {value: one}\ndescription: [one, two]\nsubject: {name: {value: model}, version: [1, 2]}\ntag: [{value: one}, [1, 2], null]\n---\n\n# Example\n"
  );
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  expect(
    main([
      "list-frontmatter",
      scratch.path,
      "--jsonl",
      "--fields",
      "created,description,subject,tag"
    ])
  ).toBe(0);
  const parsed: unknown = JSON.parse(String(output.mock.calls[0]?.[0]));
  expect(parsed).toEqual({
    created: "[object Object]",
    description: "one,two",
    file,
    subject: "[object Object]@1,2",
    tag: ["[object Object]", "1,2", "null"]
  });
});
