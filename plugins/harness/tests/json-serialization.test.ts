import { spawnSync } from "node:child_process";
import { mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";

import { jsonFile } from "../scripts/json.ts";

const root = path.resolve(import.meta.dirname, "../../..");

const values: unknown[] = [
  {
    compilerOptions: {
      paths: { "@quoted/*": ['./src/quote"d/*', "./src/한글/*"] },
      plugins: [{ name: "example", nested: ["x", "y"] }],
      types: ["node"],
      lib: []
    },
    include: ["**/*", "**/.*/**/*"],
    exclude: ["node_modules"]
  },
  {
    arrays: [
      ["a", "b"],
      ["x", "y"]
    ],
    objects: [{ x: 1 }, { x: 2 }],
    empty: [{}, {}],
    escape: '"\\\n\u2028',
    control: "\u009B[31m\u0000\uD800",
    infinity: Number.POSITIVE_INFINITY,
    negativeZero: -0
  },
  {
    veryLongPropertyNameThatIsDesignedToBeNearThePrintWidthBoundary: [
      "short",
      "a".repeat(40)
    ],
    unicode: ["한".repeat(25), "😀".repeat(10)],
    controlBoundary: ["\u009B".repeat(25), "😀".repeat(22)],
    escapeBoundary: ["\n".repeat(20), "x".repeat(20)]
  },
  {
    ["x".repeat(100)]: [],
    ["n".repeat(100)]: [1, 2, 3],
    emptyObjects: [{}],
    values: Array.from({ length: 50 }, (_, index) => index),
    positiveExponent: 1e21,
    negativeExponent: 1e-7,
    negativeLarge: -1e21
  },
  JSON.parse('{"__proto__":{"safe":true},"constructor":{"prototype":1}}')
];

test.each(values)(
  "serializes complete JSON values into formatter-compatible files",
  async (value) => {
    await using fixture = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-json-")
    );
    const file = path.join(fixture.path, "tsconfig.json");
    const output = jsonFile(value);
    const native = JSON.stringify(value);
    expect(JSON.parse(output)).toEqual(JSON.parse(native));
    await writeFile(file, output);
    const result = spawnSync(
      path.join(root, "node_modules/.bin/oxfmt"),
      [
        "--check",
        "--config",
        path.join(root, "plugins/harness/tooling/pnpm/oxfmt.profile.ts"),
        file
      ],
      { encoding: "utf-8" }
    );
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(await readFile(file, "utf-8")).toBe(output);
  }
);

test("rejects unsupported and cyclic values", () => {
  const array: unknown[] = [];
  array.push(array);
  const object: Record<string, unknown> = {};
  object.self = object;
  expect(() => jsonFile(array)).toThrow("Cyclic JSON values");
  expect(() => jsonFile(object)).toThrow("Cyclic JSON values");
  expect(() => jsonFile({ invalid: undefined })).toThrow(
    "Expected a JSON value"
  );
  expect(() => jsonFile({ invalid: 1n })).toThrow("Expected a JSON value");
  expect(() => jsonFile({ invalid: new Date(0) })).toThrow(
    "Expected a plain JSON object"
  );
});
