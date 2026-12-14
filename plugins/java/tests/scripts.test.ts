import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
  copyFile,
  mkdir,
  mkdtempDisposable,
  realpath,
  rm,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { buffer } from "node:stream/consumers";

import { describe, test as base } from "vitest";

const scripts = path.resolve(import.meta.dirname, "../scripts");

const test = base
  .extend("javaEnvironment", { scope: "file" }, () => {
    const excluded = new Set([
      "JAVA_ASSISTANT_LOMBOK_JAR",
      "JAVA_ASSISTANT_LOMBOK_ENABLED",
      "JAVA_ASSISTANT_LOMBOK_PROJECT_JAR_ENABLED",
      "JDK_JAVA_OPTIONS"
    ]);
    return Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !excluded.has(key))
    );
  })
  .extend("fixture", async ({ javaEnvironment }, { onCleanup }) => {
    const temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-java-scripts-")
    );
    onCleanup(async () => {
      await temporary.remove();
    });
    const directory = await realpath(temporary.path);
    const bin = path.join(directory, "bin");
    const project = path.join(directory, "project");
    await mkdir(bin);
    await mkdir(project);
    const environment: NodeJS.ProcessEnv = {
      ...javaEnvironment,
      PATH: `${bin}:/usr/bin:/bin`
    };
    await writeFile(path.join(project, "pom.xml"), "<project/>\n");
    await writeFile(
      path.join(bin, "jdtls"),
      `#!${process.execPath}\nprocess.stdout.write(JSON.stringify({ args: process.argv.slice(2), options: process.env.JDK_JAVA_OPTIONS ?? null, pid: process.pid }));\n`,
      { mode: 0o755 }
    );
    return { bin, directory, environment, project };
  });

const readJavaProbe = (output: Buffer) =>
  Object.fromEntries(
    output
      .toString()
      .trimEnd()
      .split("\n")
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      })
  );

const launcherOutput = (source: string) => {
  const output: unknown = JSON.parse(source);
  if (
    typeof output !== "object" ||
    output === null ||
    !("args" in output) ||
    !("options" in output)
  ) {
    throw new TypeError("Expected launcher output");
  }
  return output;
};

const buildJavaFixture = async (
  command: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv
): Promise<void> => {
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: "inherit",
    timeout: 30_000
  });
  await once(child, "close");
  if (child.exitCode !== 0) {
    throw new Error(`${command} failed to build the Java fixture`);
  }
};

const agentTest = test.extend(
  "agents",
  { scope: "file" },
  async ({ javaEnvironment }, { onCleanup }) => {
    const temporary = await mkdtempDisposable(
      path.join(tmpdir(), "sinon-java-agents-")
    );
    onCleanup(async () => {
      await temporary.remove();
    });
    const cwd = await realpath(temporary.path);
    const sources = {
      "OldLombokAgent.java": `public final class OldLombokAgent {
  public static void premain(String args) {
    System.setProperty("old.agent.loaded", "true");
  }
}
`,
      "OtherAgent.java": `public final class OtherAgent {
  public static void premain(String args) {
    System.setProperty("other.agent.loaded", "true");
  }
}
`,
      "Probe.java": `import java.lang.management.ManagementFactory;

public final class Probe {
  public static void main(String[] args) {
    System.out.println("message=" + System.getProperty("message"));
    System.out.println("label=" + System.getProperty("label"));
    System.out.println("keep=" + System.getProperty("keep"));
    System.out.println("selected=" + System.getProperty("selected.agent.loaded"));
    System.out.println("old=" + System.getProperty("old.agent.loaded"));
    System.out.println("other=" + System.getProperty("other.agent.loaded"));
    System.out.println("forwarded=" + String.join("|", args));
    System.out.println("inputArguments=" + ManagementFactory.getRuntimeMXBean().getInputArguments());
  }
}
`,
      "SelectedAgent.java": `public final class SelectedAgent {
  public static void premain(String args) {
    System.setProperty("selected.agent.loaded", "true");
  }
}
`
    };
    const agents = ["SelectedAgent", "OldLombokAgent", "OtherAgent"];
    const files = {
      ...sources,
      ...Object.fromEntries(
        agents.map((name) => [
          `${name}.mf`,
          `Manifest-Version: 1.0\nPremain-Class: ${name}\n\n`
        ])
      )
    };
    const written = await Promise.allSettled(
      Object.entries(files).map(async ([filename, source]) => {
        await writeFile(path.join(cwd, filename), source);
      })
    );
    for (const result of written) {
      if (result.status === "rejected") {
        throw result.reason;
      }
    }
    await buildJavaFixture("javac", Object.keys(sources), cwd, javaEnvironment);
    const packaged = await Promise.allSettled(
      agents.map(async (name) => {
        await buildJavaFixture(
          "jar",
          ["cfm", `${name}.jar`, `${name}.mf`, `${name}.class`],
          cwd,
          javaEnvironment
        );
      })
    );
    for (const result of packaged) {
      if (result.status === "rejected") {
        throw result.reason;
      }
    }
    return cwd;
  }
);

describe("Java shell script behavior", () => {
  test.concurrent.for([
    ["pom.xml", "<artifactId>lombok</artifactId>", 0],
    ["build.gradle.kts", 'compileOnly("org.projectlombok:lombok")', 0],
    ["gradle/libs.versions.toml", 'lombok = "1.18.40"', 0],
    ["module/pom.xml", "org.projectlombok", 0],
    [".git/pom.xml", "org.projectlombok", 1],
    ["node_modules/pom.xml", "org.projectlombok", 1],
    ["build/pom.xml", "org.projectlombok", 1],
    ["target/pom.xml", "org.projectlombok", 1],
    ["pom.xml", "<project/>", 1]
  ] as const)(
    "Lombok detection in %s",
    async ([file, content, status], { expect, fixture }) => {
      const { project } = fixture;
      const target = path.join(project, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
      const result = spawnSync("sh", [
        path.join(scripts, "has-lombok.sh"),
        project
      ]);
      expect(result.status, result.stderr.toString()).toBe(status);
    }
  );

  test.concurrent.for(
    [".git", "node_modules", "build", "target"].flatMap((directory) => [
      directory,
      `${directory}/checkout`
    ])
  )(
    "discovers module metadata when the project is located at %s",
    async (location, { expect, fixture }) => {
      const { project } = fixture;
      const root = path.join(project, location);
      const module = path.join(root, "module");
      await mkdir(module, { recursive: true });
      const jar = path.join(module, "lombok-1.18.40.jar");
      await writeFile(jar, "fixture");
      await writeFile(path.join(module, "pom.xml"), "org.projectlombok");
      await writeFile(
        path.join(module, ".classpath"),
        'path="lombok-1.18.40.jar"'
      );
      const detected = spawnSync("sh", [
        path.join(scripts, "has-lombok.sh"),
        root
      ]);
      expect(detected.status, detected.stderr.toString()).toBe(0);
      const resolved = spawnSync("sh", [
        path.join(scripts, "has-lombok.sh"),
        "--resolve-project-jar",
        root
      ]);
      expect(resolved.status, resolved.stderr.toString()).toBe(0);
      expect(resolved.stdout.toString()).toBe(`${jar}\n`);
    }
  );

  test.concurrent.for([
    ["1.18.39", 1],
    ["1.18.40", 0],
    ["1.18.40.0", 0],
    ["1.18.40-RC_a.1", 0],
    ["1.18.40+build", 1],
    ["1.18.42", 0],
    ["2.0.0", 0]
  ] as const)(
    "project jar version %s",
    async ([version, status], { expect, fixture }) => {
      const { project } = fixture;
      const jar = path.join(project, `lombok-${version}.jar`);
      await writeFile(jar, "fixture");
      await writeFile(
        path.join(project, ".classpath"),
        `path="${path.basename(jar)}"`
      );
      const result = spawnSync("sh", [
        path.join(scripts, "has-lombok.sh"),
        "--resolve-project-jar",
        project
      ]);
      expect(result.status, result.stderr.toString()).toBe(status);
      expect(result.stdout.toString()).toBe(status === 0 ? `${jar}\n` : "");
    }
  );

  test("jar search retains metadata precedence and first compatible candidate", async ({
    expect,
    fixture
  }) => {
    const { project } = fixture;
    const first = path.join(project, "lombok-1.18.40.jar");
    const second = path.join(project, "lombok-1.18.42.jar");
    await writeFile(first, "fixture");
    await writeFile(second, "fixture");
    await writeFile(
      path.join(project, ".classpath"),
      'path="missing/lombok-1.18.39.jar"\npath="lombok-1.18.40.jar"'
    );
    await writeFile(
      path.join(project, ".factorypath"),
      'path="lombok-1.18.42.jar"'
    );
    const result = spawnSync("sh", [
      path.join(scripts, "has-lombok.sh"),
      "--resolve-project-jar",
      project
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout.toString()).toBe(`${first}\n`);
  });

  test.concurrent.for([
    "default",
    "disabled",
    "override",
    "missing-override",
    "unsafe-override",
    "project",
    "override-precedence",
    "fallback"
  ])(
    "launcher %s preserves arguments and selection",
    async (mode, { expect, fixture }) => {
      const { directory, environment, project } = fixture;
      const override = path.join(directory, "override.jar");
      const projectJar = path.join(project, "lombok-1.18.40.jar");
      await writeFile(override, "fixture");
      await writeFile(projectJar, "fixture");
      await writeFile(
        path.join(project, ".classpath"),
        'path="lombok-1.18.40.jar"'
      );
      environment.JDK_JAVA_OPTIONS = `-Xmx1g  -javaagent:old-lombok.jar -Dmessage='hello world' -Dlabel="alpha  beta"  -Dkeep=yes`;
      if (mode === "disabled") {
        environment.JAVA_ASSISTANT_LOMBOK_ENABLED = "false";
        environment.JAVA_ASSISTANT_LOMBOK_JAR = override;
      } else if (mode === "override" || mode === "override-precedence") {
        environment.JAVA_ASSISTANT_LOMBOK_JAR = override;
      } else if (mode === "missing-override" || mode === "fallback") {
        environment.JAVA_ASSISTANT_LOMBOK_JAR = path.join(
          directory,
          "missing.jar"
        );
      } else if (mode === "unsafe-override") {
        environment.JAVA_ASSISTANT_LOMBOK_JAR = path.join(
          directory,
          "unsafe path.jar"
        );
      }
      if (["project", "override-precedence", "fallback"].includes(mode)) {
        environment.JAVA_ASSISTANT_LOMBOK_PROJECT_JAR_ENABLED = "true";
      }
      const nested = path.join(project, "src/nested");
      await mkdir(nested, { recursive: true });
      const args = ["--data", "value with spaces", "*literal*"];
      const result = spawnSync(
        "sh",
        [path.join(scripts, "jdtls-wrapper.sh"), ...args],
        {
          cwd: nested,
          env: environment
        }
      );
      expect(result.status, result.stderr.toString()).toBe(0);
      const output = launcherOutput(result.stdout.toString());
      expect(output.args).toEqual(args);
      let selected: string | undefined;
      if (["override", "override-precedence"].includes(mode)) {
        selected = override;
      } else if (["project", "fallback"].includes(mode)) {
        selected = projectJar;
      }
      expect(output.options).toBe(
        selected === undefined
          ? environment.JDK_JAVA_OPTIONS
          : `-javaagent:${selected} -Xmx1g   -Dmessage='hello world' -Dlabel="alpha  beta"  -Dkeep=yes`
      );
      const warnings: string[] = [];
      if (mode === "missing-override" || mode === "fallback") {
        warnings.push(
          `java: Lombok override jar was not found at ${environment.JAVA_ASSISTANT_LOMBOK_JAR}. Ignoring override.`
        );
      } else if (mode === "unsafe-override") {
        warnings.push(
          "java: Lombok jar path must be a single filesystem token without whitespace. Ignoring override."
        );
      }
      if (selected !== undefined) {
        const source = ["override", "override-precedence"].includes(mode)
          ? "override"
          : "project";
        warnings.push(
          `java: Enabled Lombok support from ${source} source (${selected}).`
        );
      }
      expect(result.stderr.toString()).toBe(
        warnings.length > 0 ? `${warnings.join("\n")}\n` : ""
      );
    }
  );

  agentTest.concurrent.for([
    "lombok's-agent.jar",
    'lombok"-agent.jar',
    `lombok'"-agent.jar`,
    "lombok\\-agent.jar"
  ])(
    "loads a Lombok agent from %s with JVM options preserved",
    { timeout: 30_000 },
    async (agentFilename, { agents, expect, fixture }) => {
      const { bin, directory, environment, project } = fixture;
      environment.PATH = `${bin}:${process.env.PATH ?? environment.PATH}`;
      const selected = path.join(directory, agentFilename);
      const old = path.join(directory, "old-lombok-agent.jar");
      const other = path.join(directory, "lombok-tools", "other-agent.jar");
      await mkdir(path.dirname(other));
      await copyFile(path.join(agents, "SelectedAgent.jar"), selected);
      await copyFile(path.join(agents, "OldLombokAgent.jar"), old);
      await copyFile(path.join(agents, "OtherAgent.jar"), other);
      await copyFile(
        path.join(agents, "Probe.class"),
        path.join(directory, "Probe.class")
      );
      const options = `-Dmessage='hello world'  -Dlabel="alpha  beta" -Dkeep=present -javaagent:${old} -javaagent:${other}`;
      const args = ["--data", "value with spaces"];
      await writeFile(
        path.join(bin, "jdtls"),
        `#!/usr/bin/env sh
exec java -cp "\${0%/*}/.." Probe "$@"
`,
        { mode: 0o755 }
      );
      environment.JAVA_ASSISTANT_LOMBOK_JAR = selected;
      environment.JDK_JAVA_OPTIONS = options;
      const wrapped = spawn(
        "sh",
        [path.join(scripts, "jdtls-wrapper.sh"), ...args],
        { cwd: project, env: environment, timeout: 20_000 }
      );
      const [closed, stdout, stderr] = await Promise.all([
        once(wrapped, "close"),
        buffer(wrapped.stdout),
        buffer(wrapped.stderr)
      ]);
      expect(closed, stderr.toString()).toEqual([0, null]);
      const wrappedProperties = readJavaProbe(stdout);
      expect(wrappedProperties.message).toBe("hello world");
      expect(wrappedProperties.label).toBe("alpha  beta");
      expect(wrappedProperties.keep).toBe("present");
      expect(wrappedProperties.selected).toBe("true");
      expect(wrappedProperties.old).toBe("null");
      expect(wrappedProperties.other).toBe("true");
      expect(wrappedProperties.forwarded).toBe("--data|value with spaces");
      expect(wrappedProperties.inputArguments).toContain(
        `-javaagent:${selected}`
      );
      expect(wrappedProperties.inputArguments).not.toContain(
        `-javaagent:${old}`
      );
      expect(wrappedProperties.inputArguments).toContain(`-javaagent:${other}`);
    }
  );

  test("missing launcher returns its existing status", async ({
    expect,
    fixture
  }) => {
    const { bin, environment, project } = fixture;
    await rm(path.join(bin, "jdtls"));
    const result = spawnSync("sh", [path.join(scripts, "jdtls-wrapper.sh")], {
      cwd: project,
      env: environment
    });
    expect(result.status).toBe(127);
    expect(result.stderr.toString()).toBe(
      "java: jdtls executable not found on PATH. Install jdtls first.\n"
    );
  });

  test("exec preserves the launcher PID and termination contract", async ({
    expect,
    fixture,
    onTestFinished,
    signal
  }) => {
    const { bin, environment, project } = fixture;
    await writeFile(
      path.join(bin, "jdtls"),
      `#!${process.execPath}\nprocess.on('SIGTERM', () => process.exit(143));\nprocess.stdout.write(String(process.pid));\nprocess.stdin.resume();\n`,
      { mode: 0o755 }
    );
    const child = spawn("sh", [path.join(scripts, "jdtls-wrapper.sh")], {
      cwd: project,
      env: environment
    });
    const closed = once(child, "close");
    onTestFinished(async () => {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
      await closed;
    });
    const values: unknown[] = await once(child.stdout, "data", { signal });
    const [ready] = values;
    if (!Buffer.isBuffer(ready)) {
      throw new TypeError("Expected child output bytes");
    }
    expect(Number(ready.toString())).toBe(child.pid);
    child.kill("SIGTERM");
    expect(await closed).toEqual([143, null]);
  });
});
