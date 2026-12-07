---
metadata:
  reference:
    Maven runtime:
      version: 3.10.0
      url: https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven/maven-metadata.xml
    Maven Docker image:
      tag: 3.10.0-eclipse-temurin-25
      url: https://hub.docker.com/v2/repositories/library/maven/tags/3.10.0-eclipse-temurin-25
    Spotless Maven Plugin:
      version: 3.10.4
      url: https://raw.githubusercontent.com/diffplug/spotless/maven/3.10.4/plugin-maven/README.md
    Spotless Releases:
      url: https://github.com/diffplug/spotless/releases
    Palantir Java Format:
      version: 2.103.0
      url: https://github.com/palantir/palantir-java-format/releases/tag/2.103.0
    Checkstyle:
      version: 14.3.0
      url:
        - https://github.com/checkstyle/checkstyle/releases/tag/checkstyle-14.3.0
        - https://raw.githubusercontent.com/checkstyle/checkstyle/checkstyle-14.3.0/pom.xml
    Maven Checkstyle Plugin:
      url: https://maven.apache.org/plugins/maven-checkstyle-plugin/
    Maven Javadoc Plugin:
      version: 3.12.0
      url: https://maven.apache.org/plugins/maven-javadoc-plugin/javadoc-mojo.html
    Dokka Maven:
      version: 2.3.0
      url: https://kotlinlang.org/docs/dokka-maven.html
    Checkstyle Checks:
      url: https://checkstyle.org/checks.html
---

# Maven

Use this profile for an existing Maven project with Java sources.
Detect the tool at the root that owns `pom.xml`.
In a monorepo, repeat the profile for each independent Maven root.

## Native setup

Add the Spotless Maven plugin only when the target has no existing formatter with overlapping Java ownership.
The source profile selects `com.diffplug.spotless:spotless-maven-plugin` `3.10.4`, `palantir-java-format` `2.103.0`, and Checkstyle `14.3.0`.
Before merging any of these tools into a target, check Maven Central for the latest stable compatible versions against the target's Java baseline, parent POM, BOM, and dependency management.
Keep compatible target-managed versions unless the task authorizes changing them.
Use the existing repositories and plugin-management policy.

Merge these version properties into the existing `<project><properties>` section, keeping compatible target-managed values:

```xml
<properties>
  <spotless.maven.version>3.10.4</spotless.maven.version>
  <palantir.java.format.version>2.103.0</palantir.java.format.version>
</properties>
```

Add this adapted plugin configuration to the existing `<build><plugins>` section, preserving all coordinates and existing plugins:

```xml
<plugin>
  <groupId>com.diffplug.spotless</groupId>
  <artifactId>spotless-maven-plugin</artifactId>
  <version>${spotless.maven.version}</version>
  <configuration>
    <java>
      <palantirJavaFormat>
        <version>${palantir.java.format.version}</version>
        <style>PALANTIR</style>
        <formatJavadoc>true</formatJavadoc>
      </palantirJavaFormat>
      <removeUnusedImports />
      <trimTrailingWhitespace />
      <endWithNewline />
    </java>
  </configuration>
  <executions>
    <execution>
      <id>spotless-check</id>
      <phase>verify</phase>
      <goals>
        <goal>check</goal>
      </goals>
    </execution>
  </executions>
</plugin>
```

Spotless uses the target's Java source roots and does not require a generated Java package or project identity.
Use an explicit target only when the target has custom source layout that its existing build already defines.

Add the Maven Checkstyle plugin only when the target has no existing Java static checker with overlapping ownership.
Checkstyle `14.3.0` requires Java 21 or newer in the lint process.
An older source release does not lower that requirement.
Use a supported lint runtime or retain a compatible engine.
Create the target's `tooling/java/checkstyle.xml` only when it is missing.
Keep it when it is identical, and review or merge target-owned rules when it differs.
Do not overwrite target customizations.
The fragment's `configLocation` path must remain aligned with the installed target path.
Set the Checkstyle engine to `14.3.0` through the plugin dependency when the target permits a managed engine override.
Bind the `checkstyle:check` goal to the target's existing validation phase without replacing its lifecycle.

The native configuration enforces braces, unused-import hygiene, Javadoc for public and protected types and their annotation elements, Java naming, line length, and prohibited direct standard streams.
It does not invent Maven coordinates, Java packages, release levels, module names, or test runners.

Merge the Javadoc plugin and its version property from `pom.xml.fragment` into the existing build, retaining a compatible target-managed version when present.
Run `./mvnw javadoc:javadoc` to generate Java API documentation in `target/reports/apidocs`.
DocLint validates documentation comments and reports missing comments or tags as warnings as well as malformed markup and references.
Review and address the warnings in the context of the public contract.
The plugin fails on Javadoc errors by default, while warnings alone do not fail the build.
DocLint also warns about undocumented trivial public fields, so assess those warnings rather than adding text that merely repeats a field name.

## Existing target merge

Inspect the complete `pom.xml`, parent POM, profiles, dependency management, plugin management, wrapper, and Java release properties before editing.
Prefer an existing version property or management section for plugin versions.
If the target already owns Spotless, Checkstyle, or an equivalent formatter, keep that owner and report the overlap.
Merge the selected plugins, properties, Checkstyle configuration, and lifecycle execution.
Do not overwrite the whole POM or replace an incompatible parent, compiler release, repository, module, test, or publication configuration.
Keep the target's existing groupId, artifactId, version, source roots, and toolchain.

Kotlin Maven support is conditional.
Select it only when the target already has a supported Kotlin Maven plugin and a verified way to attach the canonical ruleset at `tooling/kotlin/`.
This Java profile does not claim to configure arbitrary Kotlin Maven builds.

For the bundled Kotlin `2.5.0` module, use a wrapper within its [supported Gradle range](gradle.md#kotlin-ruleset-integration) of `8.14` through `9.8.1`.
For an existing supported Kotlin Maven build, copy the complete `tooling/kotlin/` module into a target-owned tooling directory and build its JAR with the target's normal Gradle task.
Run KtLint through the target's existing Maven integration, such as `exec-maven-plugin`, and put the produced JAR on the KtLint CLI classpath.
Make the Maven lint execution depend on the native Gradle `jar` task through the target's existing build orchestration when the two builds are coupled.
If that orchestration cannot express the dependency, report the gap rather than requiring a hidden manual build step.
KtLint discovers `com.ririnto.sinon.harness.ktlint.RuleSetProvider` through its `RuleSetProviderV3` service descriptor.
Use the module coordinates `com.ririnto.sinon.harness:harness-kotlin:1.0.0` only as the local artifact identity.
Do not claim that arbitrary Maven builds can consume the ruleset.
Do not use a machine-specific `systemPath` or require a Maven publication for local installation.
If the target cannot express the local JAR classpath and its build dependency, report the integration gap instead of documenting a stale prebuilt JAR.
Keep this Kotlin path independent from the Java Spotless and Checkstyle setup above.

For a Kotlin Maven project, merge `dokka.pom.xml.fragment` into its build, preserving an existing compatible Dokka version.
Run `./mvnw dokka:dokka` in each documented module to generate HTML in `target/dokka`.
Dokka analyzes the project's compile source roots by default, so verify that the target's Kotlin source roots are registered or configure its existing roots in Dokka.
The Maven plugin does not aggregate multiple modules.
The supplied configuration fails generation on Dokka warnings, but does not report every undocumented declaration by default.
Review KDoc for useful contract descriptions alongside generation.

## Commands

Run `./mvnw spotless:check checkstyle:check` for the focused Java gate when the wrapper and goals are available.
Run `./mvnw verify` for the target's normal full lifecycle.
Run `./mvnw spotless:apply` only after reviewing the resulting Java diff.

Spotless Maven plugin `3.10.4` requires Maven to run on Java 17 or newer.
Checkstyle engine `14.3.0` is the selected version for this profile.
If the target's Java baseline is older, retain compatible existing tools or obtain explicit approval for an upgrade.

Use the [project baseline](baseline.md) for the root pnpm manifest, Markdownlint configuration, catalog, and real Husky hooks.
Both hooks run `check`, which completes Markdown validation before `check:test:maven` runs Maven verify.
The Maven lifecycle includes Checkstyle during validate and Spotless during verify.
The native commands are `./mvnw spotless:check checkstyle:check` and `./mvnw verify` respectively.
Preserve existing hook and script owners through the pnpm profile's bounded merge.
The GitLab catalog's `maven:3.10.0-eclipse-temurin-25` image records a profile baseline, not the current stable runtime.
Before adopting it, check the official Maven and JDK image releases against the target's wrapper and Java baseline.
The CI catalog assumes that the target contains a checked-in `./mvnw` wrapper.
For a non-root Maven module, add `working-directory: <existing-root>` to the GitHub run step and run `cd <existing-root> && ./mvnw verify` in GitLab.
Replace `<existing-root>` with a real target-owned path before activating the catalog.
