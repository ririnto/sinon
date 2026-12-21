import { spawnSync } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtempDisposable,
  readFile,
  symlink,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test } from "vitest";
import { parse } from "yaml";

import { waitForFixtureTasks } from "../../plugins/harness/tests/fixture-command.ts";
import { valueAt } from "../../plugins/harness/tests/structured-value.ts";

const root = path.resolve(import.meta.dirname, "../..");

test("version snapshots detect drift, update, and remain self-contained", async () => {
  await using temporary = await mkdtempDisposable(
    path.join(tmpdir(), "sinon-version-sync-")
  );
  const fixture = temporary.path;
  await mkdir(path.join(fixture, ".github/scripts"), { recursive: true });
  await cp(
    path.join(root, ".github/scripts/sync-versions.ts"),
    path.join(fixture, ".github/scripts/sync-versions.ts")
  );
  await symlink(
    path.join(root, "node_modules"),
    path.join(fixture, "node_modules"),
    "dir"
  );
  await writeFile(
    path.join(fixture, "package.json"),
    JSON.stringify({ engines: { node: "^26.1.0" } })
  );
  await writeFile(
    path.join(fixture, "pnpm-workspace.yaml"),
    'catalog:\n  example: "^2.0.0"\ncatalogs:\n  api-docs:\n    example: "^3.0.0"\n  vue:\n    example: "^4.0.0"\n'
  );
  await waitForFixtureTasks(
    [
      "plugins/harness/tooling/pnpm",
      "plugins/harness/tooling/frontend",
      "plugins/harness/tooling/react"
    ].map(async (directory) => {
      await mkdir(path.join(fixture, directory), { recursive: true });
      await writeFile(
        path.join(fixture, directory, "pnpm-workspace.fragment.yaml"),
        'catalog:\n  example: "^1.0.0"\n'
      );
    })
  );
  const compilerFragment = path.join(
    fixture,
    "plugins/harness/tooling/react/compiler.pnpm-workspace.fragment.yaml"
  );
  await writeFile(compilerFragment, 'catalog:\n  example: "^1.0.0"\n');
  await writeFile(
    path.join(
      fixture,
      "plugins/harness/tooling/pnpm/api-docs.pnpm-workspace.fragment.yaml"
    ),
    'catalog:\n  example: "^1.0.0"\n'
  );
  await writeFile(
    path.join(
      fixture,
      "plugins/harness/tooling/pnpm/vue.pnpm-workspace.fragment.yaml"
    ),
    'catalog:\n  example: "^1.0.0"\n'
  );
  await mkdir(path.join(fixture, "plugins/harness/ci/gitlab"), {
    recursive: true
  });
  await writeFile(
    path.join(fixture, "plugins/harness/ci/gitlab/pnpm.gitlab-ci.yaml"),
    "pnpm:\n  image: node:24\n"
  );
  await writeFile(
    path.join(fixture, "plugins/harness/tooling/pnpm/runtime.fragment.json"),
    JSON.stringify({ engines: { node: "^24.0.0" }, private: true })
  );
  const script = path.join(fixture, ".github/scripts/sync-versions.ts");
  expect(spawnSync(process.execPath, [script]).status).toBe(1);
  expect(spawnSync(process.execPath, [script, "--write"]).status).toBe(0);
  expect(spawnSync(process.execPath, [script]).status).toBe(0);
  const runtime: unknown = JSON.parse(
    await readFile(
      path.join(fixture, "plugins/harness/tooling/pnpm/runtime.fragment.json"),
      "utf-8"
    )
  );
  const workspace: unknown = parse(
    await readFile(
      path.join(
        fixture,
        "plugins/harness/tooling/frontend/pnpm-workspace.fragment.yaml"
      ),
      "utf-8"
    )
  );
  expect(valueAt(runtime, "engines", "node")).toBe("^26.1.0");
  expect(valueAt(workspace, "catalog", "example")).toBe("^2.0.0");
  const compilerCatalog: unknown = parse(
    await readFile(compilerFragment, "utf-8")
  );
  expect(valueAt(compilerCatalog, "catalog", "example")).toBe("^2.0.0");
  const docsCatalog: unknown = parse(
    await readFile(
      path.join(
        fixture,
        "plugins/harness/tooling/pnpm/api-docs.pnpm-workspace.fragment.yaml"
      ),
      "utf-8"
    )
  );
  expect(valueAt(docsCatalog, "catalog", "example")).toBe("^3.0.0");
  const vueCatalog: unknown = parse(
    await readFile(
      path.join(
        fixture,
        "plugins/harness/tooling/pnpm/vue.pnpm-workspace.fragment.yaml"
      ),
      "utf-8"
    )
  );
  expect(valueAt(vueCatalog, "catalog", "example")).toBe("^4.0.0");
  const ci: unknown = parse(
    await readFile(
      path.join(fixture, "plugins/harness/ci/gitlab/pnpm.gitlab-ci.yaml"),
      "utf-8"
    )
  );
  expect(valueAt(ci, "pnpm", "image")).toBe("node:26");
});
