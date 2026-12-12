import { mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, vi } from "vitest";

import { main } from "../skills/spec-driven-development/scripts/sdd/cli.js";

test.each([
  [
    [],
    { description: "Hidden", status: "draft", tag: ["one"], title: "Value" },
    undefined
  ],
  [
    ["--fields", ""],
    { description: "Hidden", status: "draft", tag: ["one"], title: "Value" },
    undefined
  ],
  [
    ["--fields", ", ,"],
    { description: "Hidden", status: "draft", tag: ["one"], title: "Value" },
    undefined
  ],
  [
    ["--fields", " status, tags, ,title"],
    { status: "draft", tag: ["one"], title: "Value" },
    ["status", "tag", "title"]
  ]
] as const)(
  "get-frontmatter selects fields with options %j and reports the header boundary",
  (options, expected, fieldOrder) => {
    using scratch = mkdtempDisposableSync(
      path.join(tmpdir(), "sinon-sdd-fields-")
    );
    const file = path.join(scratch.path, "SPEC.md");
    writeFileSync(
      file,
      "---\ntag: [one]\nstatus: draft\ndescription: Hidden\n---\n\n# Value\n\nbody: ignored\n"
    );
    using output = vi.spyOn(console, "log").mockImplementation(() => {});
    using errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main(["get-frontmatter", "spec", file, ...options])).toBe(0);
    expect(output).toHaveBeenCalledTimes(1);
    const parsed: unknown = JSON.parse(String(output.mock.calls[0]?.[0]));
    expect(parsed).toEqual({
      ...expected,
      file,
      frontmatter_end_line: 5,
      kind: "spec"
    });
    if (fieldOrder !== undefined) {
      if (typeof parsed !== "object" || parsed === null) {
        throw new Error("Expected an object in JSON output");
      }
      expect(Object.keys(parsed)).toEqual([
        "file",
        "frontmatter_end_line",
        "kind",
        ...fieldOrder
      ]);
    }
    expect(errors).not.toHaveBeenCalled();
  }
);

test.each([
  ["missing", "title: value\n---"],
  ["unterminated", "---\ntitle: value"]
])("get-frontmatter rejects a %s header without output", (_kind, content) => {
  using scratch = mkdtempDisposableSync(
    path.join(tmpdir(), "sinon-sdd-header-")
  );
  const file = path.join(scratch.path, "SPEC.md");
  writeFileSync(file, content);
  using output = vi.spyOn(console, "log").mockImplementation(() => {});
  using errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(main(["get-frontmatter", "spec", file])).toBe(1);
  expect(output).not.toHaveBeenCalled();
  expect(errors).toHaveBeenCalledTimes(1);
  expect(errors).toHaveBeenCalledWith(expect.stringContaining(file));
  expect(errors).toHaveBeenCalledWith(expect.stringContaining("frontmatter"));
});
