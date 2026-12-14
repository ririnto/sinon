import { spawnSync } from "node:child_process";
import { mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, test } from "vitest";
import { parseDocument } from "yaml";

import { arrayValue, stringValue, valueAt } from "./structured-value.ts";

describe("Java CI entrypoints", () => {
  test.each(
    [
      { profile: "gradle", task: "check", wrapper: "gradlew" },
      { profile: "maven", task: "verify", wrapper: "mvnw" }
    ].flatMap((profile) =>
      ["github", "gitlab"].map((provider) => ({ ...profile, provider }))
    )
  )(
    "$provider $profile needs no JavaScript runtime",
    async ({ profile, provider, task, wrapper }) => {
      const catalog: unknown = parseDocument(
        await readFile(
          path.join(
            import.meta.dirname,
            "../ci",
            provider,
            provider === "github"
              ? `${profile}.yaml`
              : `${profile}.gitlab-ci.yaml`
          ),
          "utf-8"
        )
      ).toJS();
      const commands =
        provider === "gitlab"
          ? arrayValue(valueAt(catalog, `${profile}-java`, "script")).map(
              stringValue
            )
          : arrayValue(
              valueAt(catalog, "jobs", `${profile}-java`, "steps")
            ).flatMap((step) => {
              const run = valueAt(step, "run");
              return typeof run === "string" && run !== "" ? [run] : [];
            });
      expect(commands).toEqual([`./${wrapper} ${task}`]);
      await using fixture = await mkdtempDisposable(
        path.join(tmpdir(), "sinon-java-ci-")
      );
      const directory = fixture.path;
      await writeFile(
        path.join(directory, wrapper),
        "#!/bin/sh\n# vim: set fileencoding=utf-8 :\nset -e\nprintf '%s\\n' \"$*\" > calls\n",
        { mode: 0o755 }
      );
      const options = { cwd: directory, env: { PATH: directory } };
      expect(spawnSync("node", ["--version"], options).error).toMatchObject({
        code: "ENOENT"
      });
      expect(spawnSync("pnpm", ["--version"], options).error).toMatchObject({
        code: "ENOENT"
      });
      const result = spawnSync(
        "/bin/sh",
        ["-e", "-c", commands.join("\n")],
        options
      );
      expect(result.status, result.stderr.toString()).toBe(0);
      expect(await readFile(path.join(directory, "calls"), "utf-8")).toBe(
        `${task}\n`
      );
    }
  );
});
