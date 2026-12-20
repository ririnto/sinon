import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { RuleTester } from "oxlint/plugins-dev";
import { describe, expect, test } from "vitest";

import {
  createCommandFixture,
  waitForFixtureTasks
} from "../../../tests/fixture-command.ts";
import { runUltracite } from "../../../tests/ultracite-fixture.js";
import blankLines from "../plugins/no-blank-lines-in-functions.js";
import siblingSpacing from "../plugins/sibling-test-spacing.js";

const pluginDirectory = new URL("../plugins/", import.meta.url);

const writeRuleConfiguration = async (
  directory: string,
  pluginFile: string,
  ruleId: string
): Promise<void> => {
  await writeFile(
    path.join(directory, ".oxlintrc.json"),
    JSON.stringify({
      jsPlugins: [fileURLToPath(new URL(pluginFile, pluginDirectory))],
      rules: { [ruleId]: "error" }
    })
  );
};

test("blank-line checks preserve directive, comment, and literal gaps", async ({
  signal
}) => {
  await using fixture = await createCommandFixture("sinon-blank-lines-");
  const { directory } = fixture;
  await writeRuleConfiguration(
    directory,
    "no-blank-lines-in-functions.ts",
    "style/no-blank-lines-in-functions"
  );
  await writeFile(
    path.join(directory, "valid.ts"),
    "function valid() {\n'use strict';\n\n/**\n * Document the nested value.\n\n */\nconst text = `first\n\nlast`;\nreturn text;\n}\nvalid();"
  );
  await writeFile(
    path.join(directory, "invalid.ts"),
    [
      "function blank() {\n\nreturn 1;\n}",
      "function windows() {\r\n\r\nreturn 1;\r\n}",
      "function unicode() {\u2028\u2028return 1;\u2028}",
      "function nested() {\nconst inner = () => {\n// Explain the return value\nreturn 1;\n};\nreturn inner();\n}",
      "blank(); windows(); unicode(); nested();"
    ].join("\n")
  );
  const formatted = await runUltracite(fixture, "valid.ts", signal, "fix");
  expect(formatted.status).toBe(0);
  const valid = await runUltracite(fixture, "valid.ts", signal);
  expect(valid.status).toBe(0);
  expect(
    valid.diagnostics.filter(
      ({ code }) => code === "style(no-blank-lines-in-functions)"
    )
  ).toEqual([]);
  const invalid = await runUltracite(fixture, "invalid.ts", signal);
  expect(invalid.status).toBe(1);
  expect(
    invalid.diagnostics
      .filter(({ code }) => code?.startsWith("style(") === true)
      .map(({ code }) => code)
  ).toEqual([
    "style(no-blank-lines-in-functions)",
    "style(no-blank-lines-in-functions)",
    "style(no-blank-lines-in-functions)"
  ]);
}, 30_000);

const commentFixtures = [
  {
    expected: 1,
    filename: "nested.ts",
    source:
      "function nested() {\nconst inner = () => {\n// Explain the return value\nreturn 1;\n};\nreturn inner();\n}\nnested();"
  },
  {
    expected: 0,
    filename: "directives.tsx",
    source: [
      "export function view(value: string) {",
      "/* @jsxImportSource react */",
      "// @ts-expect-error intentional mismatch",
      "const mismatch: number = value;",
      "/* oxlint-disable-next-line no-console */",
      "console.log(mismatch);",
      "return <div>{/* eslint-disable-next-line react/no-danger */}{value}</div>;",
      "}"
    ].join("\n")
  },
  {
    expected: 0,
    filename: "tool-directives.ts",
    source: [
      "function valid() {",
      "  // @ts-expect-error reason",
      "  // @ts-ignore",
      "  // eslint-disable-next-line no-console",
      "  // oxlint-disable-next-line no-console -- reason",
      "  // oxfmt-ignore",
      "  // v8 ignore next",
      "  return 1;",
      "}",
      "valid();"
    ].join("\n")
  },
  {
    expected: 5,
    filename: "comment-boundaries.ts",
    source: [
      "function explanatory() {",
      "  // explain the return value",
      "  return 1;",
      "}",
      "function fakeDirective() {",
      "  // @ts-expect-errors are discouraged",
      "  return 1;",
      "}",
      "function legalProse() {",
      "  // This comment discusses copyright.",
      "  /* The @license marker appears here as prose. */",
      "  return 1;",
      "}",
      "function legalNotices() {",
      "  /*",
      "   * Copyright 2026 Sinon contributors.",
      "   * SPDX-License-Identifier: MIT",
      "   */",
      "  /*! @license MIT */",
      "  /*! Copyright 2026 Sinon contributors. */",
      "  return 1;",
      "}",
      "function unattachedDocumentation() {",
      "  /**",
      "   * Document the return contract.",
      "   */",
      "  return 1;",
      "}",
      "explanatory();",
      "fakeDirective();",
      "legalProse();",
      "legalNotices();",
      "unattachedDocumentation();"
    ].join("\n")
  },
  {
    expected: 0,
    filename: "shebang.ts",
    source:
      '#!/usr/bin/env node\n/// <reference types="node" />\n/* #__PURE__ */\nconst result = work();\nconsume(result);\n'
  },
  {
    expected: 0,
    filename: "docs.ts",
    source: [
      "/** First declaration contract. */",
      "/** Declaration contract. */",
      "const value = 1;",
      "/* @license MIT */",
      "function valid() {",
      "// @ts-expect-error intentional fixture",
      "consume(value);",
      "}"
    ].join("\n")
  },
  {
    expected: 0,
    filename: "documented-object-method.ts",
    source: [
      "/**",
      " * Provide a service status query.",
      " */",
      "export const service = {",
      "  /**",
      "   * Return the current service status.",
      "   */",
      "  status() {",
      '    return "ready";',
      "  }",
      "};"
    ].join("\n")
  },
  {
    expected: 0,
    filename: "documented-object-function-property.ts",
    source: [
      "/**",
      " * Provide a callback status query.",
      " */",
      "export const callbackService = {",
      "  /**",
      "   * Return the current callback status.",
      "   */",
      '  status: () => "ready"',
      "};"
    ].join("\n")
  },
  {
    expected: 2,
    filename: "comments.tsx",
    source: [
      "export function view(value: string) {",
      "/* plain */",
      "return <div>{/* note */}{value}</div>;",
      "}"
    ].join("\n")
  },
  {
    expected: 2,
    filename: "plain.ts",
    source: [
      "// explanatory top-level comment",
      "function invalid() {",
      "/** Not declaration documentation. */",
      "return 1;",
      "}"
    ].join("\n")
  }
] as const;

test("inline-comment checks preserve directives and license notices", async ({
  signal
}) => {
  await using fixture = await createCommandFixture("sinon-inline-comments-");
  const { directory } = fixture;
  await writeRuleConfiguration(
    directory,
    "no-inline-comments-in-functions.ts",
    "style/no-inline-comments-in-functions"
  );
  await waitForFixtureTasks(
    commentFixtures.map(async ({ filename, source }) => {
      await writeFile(path.join(directory, filename), source);
    })
  );
  const validFiles = commentFixtures
    .filter(({ expected }) => expected === 0)
    .map(({ filename }) => filename);
  const formatted = await runUltracite(fixture, validFiles, signal, "fix");
  expect(formatted.status, JSON.stringify(formatted.diagnostics)).toBe(0);
  const valid = await runUltracite(fixture, validFiles, signal);
  expect(valid.status).toBe(0);
  expect(
    valid.diagnostics.filter(
      ({ code }) => code === "style(no-inline-comments-in-functions)"
    )
  ).toHaveLength(0);
  await waitForFixtureTasks(
    commentFixtures
      .filter(({ expected }) => expected > 0)
      .map(async ({ filename, expected }) => {
        const { diagnostics, status } = await runUltracite(
          fixture,
          filename,
          signal
        );
        const comments = diagnostics.filter(
          ({ code }) => code === "style(no-inline-comments-in-functions)"
        );
        expect(comments, filename).toHaveLength(expected);
        expect(status, filename).toBe(1);
      })
  );
  await runUltracite(fixture, "plain.ts", signal, "fix");
  const fixed = await readFile(path.join(directory, "plain.ts"), "utf-8");
  expect(fixed).toContain("// explanatory top-level comment");
  expect(fixed).toContain("/** Not declaration documentation. */");
}, 60_000);

const registrationCases = [
  [
    "node-test.ts",
    'import { test } from "node:test";\nawait test("first", () => {});\nawait test("second", () => {});',
    1,
    0
  ],
  [
    "node-suite.ts",
    'import run, { suite as group, before as prepare, it, after } from "node:test";\nawait group("suite", async () => {\nprepare(() => {});\n\nawait run.todo("first");\n\nawait it.skip("second");\n\n\nafter(() => {});\n});',
    1,
    0
  ],
  [
    "node-factories.ts",
    'import { describe, test } from "node:test";\ndescribe("suite", () => {\ntest.each([0])("first", () => {});\n\ntest.for([1])("second", () => {});\n});',
    0,
    1
  ],
  [
    "vitest-suite.ts",
    'import { suite as group, test } from "vitest";\ngroup.skipIf(false)("suite", () => {\ntest.runIf(true)("first", () => {});\n\ntest.todo("second");\n});',
    0,
    0
  ],
  [
    "vitest-combined.ts",
    'import { aroundAll, aroundEach, suite, test } from "vitest";\nsuite.shuffle("cases", () => {\naroundAll(async (run) => { await run(); });\n\naroundEach(async (run) => { await run(); });\n\ntest.fails("bad", () => {});\n\ntest.runIf(true).for([2])("number %s", () => {});\n});',
    0,
    0
  ],
  [
    "vitest-callback.ts",
    'import { describe, test } from "vitest";\ndescribe("suite", (() => {\ntest("first", () => {});\n\ntest("second", () => {});\n}) satisfies () => void);',
    0,
    0
  ],
  [
    "vitest-tagged.ts",
    `import { describe, test } from "vitest";\ndescribe.each\`value\\n\${1}\`("suite", () => {\ntest.for\`value\\n\${1}\`("first", () => {});\n\ntest("second", () => {});\n});`,
    0,
    0
  ],
  [
    "vitest-unsupported.ts",
    'import { describe, test } from "vitest";\ndescribe("group", () => {\ntest.shuffle("first", () => {});\n\ndescribe.fails("second", () => {});\n});',
    0,
    1
  ],
  [
    "vitest-missing-conditions.ts",
    'import { test } from "vitest";\ntest.skipIf(true).each([[1]])("first", () => {});\ntest.runIf(true).for([1])("second", () => {});',
    1,
    0
  ],
  [
    "vitest-unknown.ts",
    'import { test } from "vitest";\ntest.anything(true).each([[1]])("first", () => {});\ntest.for([1])("second", () => {});',
    0,
    0
  ],
  [
    "node-negative.ts",
    'import { test, it, before } from "node:test";\nawait test.concurrent("first", () => {});\nawait it("second", () => {});\nbefore.skip(() => {});',
    0,
    0
  ],
  [
    "typed-alias.ts",
    'import { describe, "test" as check } from "vitest";\nconst group = describe;\nconst run = check satisfies typeof check;\n(group as typeof group)("suite", () => {\nrun!("first", () => {});\n\ncheck("second", () => {});\nrun("third", () => {});\n});',
    1,
    0
  ],
  [
    "type-only.ts",
    'import type { test } from "vitest";\nimport { type it } from "vitest";\ntest("first", () => {});\ntest("second", () => {});\nit("third", () => {});\nit("fourth", () => {});',
    0,
    0
  ],
  [
    "type-shadow.ts",
    'import { describe, test } from "vitest";\ndescribe("suite", () => {\ntype test = string;\ntest("first", () => {});\ntest("second", () => {});\n});',
    1,
    0
  ],
  [
    "type-and-value.ts",
    'import { test } from "vitest";\nconst run = test;\ntype run = typeof test;\nrun("first", () => {});\nrun("second", () => {});',
    1,
    0
  ],
  [
    "value-shadow.ts",
    'import { describe, test } from "vitest";\ndescribe("suite", () => {\nconst test = local;\ntest("first", () => {});\n\ntest("second", () => {});\n});',
    0,
    1
  ],
  [
    "unproven.ts",
    'import { test } from "vitest";\nimport * as runner from "node:test";\nlet run = test;\nconst a = b;\nconst b = a;\nrun("first", () => {});\ntest("second", () => {});\nrunner.test("third", () => {});\na("fourth", () => {});',
    0,
    0
  ],
  [
    "nested-directive.ts",
    'function outer() {\nfunction inner() {\n"use strict";\n\nfirst();\n\nsecond();\n}\nreturn inner();\n}',
    0,
    1
  ],
  [
    "valid.ts",
    'import { describe as suite, test as example, beforeEach } from "vitest";\nsuite("group", () => {\nbeforeEach(() => {});\n\nexample("first", () => {});\n\nexample.skip("second", () => {});\n});',
    0,
    0
  ],
  [
    "missing.ts",
    'import { describe, test, afterEach } from "@jest/globals";\ndescribe("group", () => {\ntest("first", () => {});\nafterEach(() => {});\n});',
    1,
    0
  ],
  [
    "extra.ts",
    'import { test, afterAll } from "bun:test";\ntest("first", () => {});\n\n\nafterAll(() => {});',
    1,
    0
  ],
  [
    "shadow.ts",
    'import { describe, test } from "vitest";\nfunction ordinary(describe: Function) {\ndescribe("group", () => {\ntest("first", () => {});\n\ntest("second", () => {});\n});\n}',
    0,
    1
  ],
  [
    "callback.ts",
    'import { describe, test } from "vitest";\ndescribe("group", () => {\ntest("first", () => {\nfirst();\n\nsecond();\n});\n\ntest("second", () => {});\n});',
    0,
    1
  ],
  [
    "global.ts",
    'describe("group", () => {\ntest("first", () => {});\n\ntest("second", () => {});\n});',
    0,
    1
  ],
  [
    "dynamic.ts",
    'import { describe, test } from "vitest";\ndescribe.factory([[1]])("group", () => {\ntest("first", () => {});\n\ntest("second", () => {});\n});',
    0,
    1
  ],
  [
    "directive-gap.ts",
    'import { describe, test } from "vitest";\ndescribe("group", () => {\ntest("first", () => {});\n\n// @ts-expect-error intentional directive\ntest("second", () => {});\n});',
    0,
    0
  ],
  [
    "each.ts",
    'import { describe, test, beforeEach } from "vitest";\ndescribe.each([[1]])("group", () => {\nbeforeEach(() => {});\n\ntest.each([[1]])("first", () => {});\n\ntest("second", () => {});\n});',
    0,
    0
  ],
  [
    "concurrent-for.ts",
    'import { describe, test } from "vitest";\ndescribe.for([1])("group", () => {\ntest.concurrent.for([1])("first", () => {});\n\ntest("second", () => {});\ntest.for([2])("third", () => {});\n});',
    1,
    0
  ],
  [
    "unsupported-for.ts",
    'import { describe, test } from "@jest/globals";\ndescribe("group", () => {\ntest.for([1])("first", () => {});\n\ntest("second", () => {});\n});',
    0,
    1
  ]
] as const;

type RegistrationCase = (typeof registrationCases)[number];

RuleTester.describe = (name, run) => {
  describe(name, run);
};
RuleTester.it = test;

for (const { expectedCount, messageId, rule, ruleId } of [
  {
    expectedCount: (testCase: RegistrationCase) => testCase[2],
    messageId: "siblingSpacing",
    rule: siblingSpacing.rules["sibling-test-spacing"],
    ruleId: "style/sibling-test-spacing"
  },
  {
    expectedCount: (testCase: RegistrationCase) => testCase[3],
    messageId: "noBlankLines",
    rule: blankLines.rules["no-blank-lines-in-functions"],
    ruleId: "style/no-blank-lines-in-functions"
  }
]) {
  new RuleTester().run(ruleId, rule, {
    invalid: registrationCases
      .filter((fixture) => expectedCount(fixture) > 0)
      .map((fixture) => ({
        code: fixture[1],
        errors: Array.from({ length: expectedCount(fixture) }, () => ({
          messageId
        })),
        filename: fixture[0],
        output: null
      })),
    valid: registrationCases
      .filter((fixture) => expectedCount(fixture) === 0)
      .map(([filename, code]) => ({ code, filename }))
  });
}
