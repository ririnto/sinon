import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

import { createCommandFixture } from "../../tests/fixture-command.ts";
import { runUltracite } from "../../tests/ultracite-fixture.js";

test("Harness promise policy reports unhandled work without rewriting void", async ({
  signal
}) => {
  await using fixture = await createCommandFixture("sinon-promises-");
  const { directory } = fixture;
  await writeFile(
    path.join(directory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: { strict: true, target: "ES2022" },
      include: ["*.ts"]
    })
  );
  await writeFile(
    path.join(directory, "sample.ts"),
    [
      "declare function work(): Promise<void>;",
      "declare function report(error: unknown): void;",
      "work();",
      "void work();",
      "void work().catch(report);",
      "async function handled() { await work(); }",
      "function returned() { return work(); }",
      "void handled().catch(report);",
      "void returned().catch(report);",
      "work().catch(report);"
    ].join("\n")
  );
  await writeFile(path.join(directory, ".oxlintrc.json"), "{}\n");
  const configuration = fileURLToPath(
    new URL("oxlint.profile.ts", import.meta.url)
  );
  const fixed = await runUltracite(
    fixture,
    "sample.ts",
    signal,
    "fix",
    configuration
  );
  const checked = await runUltracite(
    fixture,
    "sample.ts",
    signal,
    "check",
    configuration
  );
  for (const { diagnostics, status } of [fixed, checked]) {
    expect(status).toBe(1);
    expect(
      diagnostics.filter(({ code }) => code === "eslint(no-void)")
    ).toHaveLength(4);
    expect(
      diagnostics.filter(
        ({ code }) => code === "typescript(no-floating-promises)"
      )
    ).toHaveLength(2);
  }
  const text = await readFile(path.join(directory, "sample.ts"), "utf-8");
  expect(text).toContain("void work();");
  expect(text).toContain("void work().catch(report);");
}, 30_000);
