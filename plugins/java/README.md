---
description: >-
  Overview of the Java plugin, its included skills, runtime model, skill selection guidance, and Java LSP setup guidance.
metadata:
  reference:
    Claude Code plugins:
      url: https://code.claude.com/docs/en/plugins/manifest-reference.md
    OpenAI Codex plugins:
      url: https://developers.openai.com/plugins/build/plugins.md
---

# Java

Java provides language, API design, testing, dependency, and concurrency skills with local JDTLS integration.

## Included Skills

| Skill | Job | Trigger |
| --- | --- | --- |
| `java-language-syntax` | Java grammar, LTS-boundary syntax differences, foundational `java.base` coverage | "explain Java syntax", "rewrite for Java X", "is this valid on Java 17" |
| `java-language-design` | API shape, type modeling, immutability, exception contracts, collection exposure | "design a Java API", "review class structure", "records vs sealed classes" |
| `java-test` | JUnit Jupiter tests, Mockito boundaries, Awaitility async, and build-tool test wiring | "write a JUnit test", "follow TDD in Java", "fix failing test" |
| `java-performance-concurrency` | Profiling strategy, virtual-thread fit, contention analysis, bottleneck classification | "optimize Java performance", "use virtual threads", "profile Java code" |
| `java-dependency-versioning` | Maven Central coordinate lookup, release-verification path, and install snippets with live registry access for current-release confirmation | "find latest version", "look up artifact coordinate", "check Maven Central" |

The [java-architect](agents/java-architect.md) agent handles decisions that cross Java skills.
It is a read-only agent in Claude Code and does not delegate to other agents.

## Skill Selection

### Applying the skills

Load only the skills needed for the current decision, not every skill in sequence.
Establish the Java baseline for version-sensitive advice and use existing evidence for performance decisions.
Choose native tests for acceptance criteria and regression risks, not a fixed test-layer budget.
Current-release confirmation requires live registry access.

### Scope boundaries

Each skill states its own scope and exclusions.
When work lands on a boundary, keep the active task inside the skill that owns the current implementation blocker instead of turning the answer into transfer instructions.

## Runtime Model

Both hosts load the skills in [skills/](skills/).
Claude Code also loads the agent and [JDTLS configuration](.lsp.json).

## Installation

Register the Sinon marketplace in your host, then install the plugin.

For Claude Code:

```sh
claude plugin install java@sinon
```

For Codex:

```sh
codex plugin add java@sinon
```

For local development:

```sh
claude --plugin-dir /path/to/sinon/plugins/java
```

## Scope Notes

This plugin intentionally focuses on shared, implementation-oriented skill coverage.
It does not yet ship:

- custom MCP servers
- hooks
- framework-specific Spring or Jakarta EE specializations

Dependency lookup guidance can identify the artifact and verification path offline, but current-release claims require a live registry check before hardcoding version text.

## Java LSP Setup

Use JDTLS when the task needs Java symbol navigation, diagnostics, or refactors.
Do not treat it as a substitute for the skills above: the skills explain how to reason about Java work, while JDTLS provides editor intelligence for `.java` files.

### Requirements

- `jdtls` executable available on `PATH`
- Java runtime compatible with the local `jdtls` installation

## LTS Version Framing

- Treat Java version-difference guidance in this plugin as LTS-first: `8`, `11`, `17`, `21`, and `25`.
- Treat `java.base` coverage here as foundational Java SE standard-library guidance rather than as a claim about broader `jdk.*` tooling or diagnostics.
- Use the Java plugin for code-shape questions tied to core packages such as `java.lang`, `java.util`, `java.time`, `java.io`, `java.nio`, `java.net`, and related `java.base` SPI families.
- `jdeps`, `jlink`, `jpackage`, runtime images, packaging chains, and live JVM diagnostics are outside this plugin's scope.

### Lombok Source Selection

The wrapper selects a Lombok source at startup in this order:

1. Explicit override jar from `JAVA_ASSISTANT_LOMBOK_JAR`
2. Compatible project jar discovered from `.classpath` or `.factorypath` only when `JAVA_ASSISTANT_LOMBOK_PROJECT_JAR_ENABLED=true`

Explicit override jars are trusted user configuration and work by default.
Project-local jar discovery is disabled by default because a discovered jar is executable `-javaagent` code.
This plugin does not ship its own fallback Lombok jar.

> [!WARNING]
>
> Project-discovered Lombok jars are trusted executable code loaded as a `-javaagent`.
> Only enable project jar discovery in trusted repositories and workspaces.
> When Lombok support is needed in an untrusted context, provide an explicit trusted override through `JAVA_ASSISTANT_LOMBOK_JAR`.

The wrapper injects the selected jar through `JDK_JAVA_OPTIONS=-javaagent:...`.

To opt into project jar discovery for trusted workspaces, set `JAVA_ASSISTANT_LOMBOK_PROJECT_JAR_ENABLED=true`.

Project detection signals used to prefer a project jar when it can be resolved:

- `pom.xml` with `org.projectlombok` or `lombok`
- `build.gradle` or `build.gradle.kts` with Lombok coordinates, Lombok plugins, or common Lombok dependency configurations
- `gradle/libs.versions.toml` with Lombok aliases or coordinates
- `.classpath` or `.factorypath` entries mentioning Lombok

The wrapper first checks the discovered project root and then scans nested Maven, Gradle, and Eclipse metadata files under that root while skipping common build output directories.

If no override is supplied and no compatible project jar can be resolved, the wrapper starts plain `jdtls` without Lombok support.
Set `JAVA_ASSISTANT_LOMBOK_ENABLED=false` to disable Lombok selection entirely.

For safety, override jar paths must be single filesystem tokens without whitespace.
