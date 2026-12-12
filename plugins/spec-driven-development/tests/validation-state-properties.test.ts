import { mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, vi } from "vitest";

import { main } from "../skills/spec-driven-development/scripts/sdd/cli.js";

test.each([
  { invalid: [] },
  { invalid: ["SPEC"] },
  { invalid: ["RESEARCH"] },
  { invalid: ["CONTRACT"] },
  { invalid: ["SPEC", "RESEARCH"] },
  { invalid: ["SPEC", "CONTRACT"] },
  { invalid: ["RESEARCH", "CONTRACT"] },
  { invalid: ["SPEC", "RESEARCH", "CONTRACT"] }
])(
  "validate reports every failure for invalid documents $invalid",
  ({ invalid }) => {
    using scratch = mkdtempDisposableSync(
      path.join(tmpdir(), "sinon-validation-property-")
    );
    const tree = path.join(scratch.path, "spec");
    const documents = [
      [
        "SPEC",
        invalid.includes("SPEC")
          ? "status: invalid\ncall: invalid"
          : "status: draft\ncall: []"
      ],
      [
        "RESEARCH",
        invalid.includes("RESEARCH")
          ? "subject: {}\ntag: []"
          : "subject: {name: library, version: '1'}\ntag: []"
      ],
      ["CONTRACT", ""]
    ] as const;
    for (const [index, [kind, fields]] of documents.entries()) {
      const directory = path.join(tree, `item-${index}`);
      mkdirSync(directory, { recursive: true });
      writeFileSync(
        path.join(directory, `${kind}.md`),
        `---\ndescription: ${kind === "CONTRACT" && invalid.includes(kind) ? "''" : "Example"}\nlast_updated: '2026-01-01'\n${fields}\n---\n\n# Example\n`
      );
    }
    using output = vi.spyOn(console, "log").mockImplementation(() => {});
    using errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(main(["validate", tree])).toBe(invalid.length === 0 ? 0 : 1);
    expect(output).toHaveBeenCalledWith(`- Total checks: ${documents.length}`);
    expect(output).toHaveBeenCalledWith(
      `- Passed: ${documents.length - invalid.length}`
    );
    expect(output).toHaveBeenCalledWith(`- Failed: ${invalid.length}`);
    expect(errors).toHaveBeenCalledTimes(
      invalid.length + Number(invalid.includes("SPEC"))
    );
    if (invalid.includes("CONTRACT")) {
      expect(errors).toHaveBeenCalledWith(
        expect.stringContaining("description")
      );
    }
  }
);
