---
metadata:
  reference:
    pnpm:
      url: https://pnpm.io/catalogs
    EditorConfig:
      url: https://editorconfig.org/
    JetBrains EditorConfig:
      url: https://www.jetbrains.com/help/idea/editorconfig.html
---

# Repository Conventions

Use the sections for the files under change.
Formatting that `pnpm check` enforces is not repeated here.

## Shell

Use the POSIX shell dialect unless a script's shebang declares another dialect.
Start scripts with `#!/usr/bin/env sh`, `# vim: set fileencoding=utf-8 :`, and `set -e`.
Do not use `set -u`, `[[ ]]`, standalone bracket short-circuits, output suppression to `/dev/null`, or `|| true`.
Use uppercase constants, lowercase variables, and visible diagnostics.

## Source Changes

Before using `continue` or an early `return`, try inverting the condition around the work that remains.
When inversion alone would obscure separate paths, use an `else` branch if it keeps their behavior clear.
Keep the early exit when restructuring would change evaluation, cleanup, or the control-flow contract.

Prefer an available AST, PSI, or parser.
Use text or regex surgery only for lexical, small, or no-parser work, and name the edited node when you do.
Use meaningful named regex groups and name-based access whenever extracting captures, including the full match.
Do not use ordinal access such as `match[0]`, `match[1]`, capture destructuring, or numbered subgroup calls.
Use named replacement references instead of positional capture references.
Keep ordinary array indexing separate from regex capture access.
Prefer an existing parser or literal operation when it expresses the extraction more clearly.
For engines without named groups, use a clearer native alternative or report the unsupported requirement.
Do not invent named-group support, add artificial wrappers, or add packages solely for this convention.
Preserve optional groups, selected matches, flags, Unicode, offsets, iteration, replacements, negative cases, evaluation order, and cleanup.
Exclude third-party, vendored, and generated code from this convention's migration scope.

Inline single-use variables and logic when lint and behavior allow.
Leave variables declared inside each test in that test, even when used once.
Avoid nested helpers and keep callbacks and DSL blocks in the scopes their frameworks require.
For a distinct operation that needs a helper, prefer a private member or a module-level function.
Do not extract or retain helpers for hypothetical future reuse or test convenience.
Do not count test references as production reuse.
Preserve types, nullability, evaluation count and order, side effects, resource lifetime, and required interfaces.
Preserve exception timing, mutable snapshots, capture, and overload or receiver resolution.
During review, check whether removing a binding or helper would change behavior.
Do not suppress, weaken, or reconfigure lint to satisfy these preferences.

Remove unnecessary blank lines inside functions.
Keep the spacing required by formatters and between sibling tests and DSL registrations.
Preserve whitespace in strings and fixtures.
In Kotlin `FunSpec` classes, put named helpers from registration, `context`, and test blocks in the spec's private companion object.
Pass dependencies as parameters or extension receivers and create fresh mutable fixtures per test.

Change production code only for a real product requirement or an actual defect.
Never change production code to accommodate tests, expose internals, add test hooks, or manufacture test seams.
Adapt tests to production interfaces and behavior.

Docstrings and source documentation comments are optional.
Use English when writing them.
State a contract or reason instead of restating the identifier.
Use the language's multiline documentation form and put its opening and closing delimiters on separate lines.

## Editor Configuration

Keep supported `continuation_indent_size` and `ij_continuation_indent_size` settings equal to the language's `indent_size`, including narrower section overrides.
Verify section glob matching with the supported consumer before changing valid selectors.
Allow explicit imports and valid wildcard imports without weakening lint rules.
Preserve existing import style and prior or default conversion thresholds.
Do not introduce star-import preferences, threshold-one overrides, or automatic single-import-to-star conversion merely to allow wildcard imports.
Inspect the actual IDE property names instead of deriving them from a UI label.
Preserve target-owned configuration and apply authorized bounded merges.

## Markdown Authoring

Use English headings unless an existing document intentionally differs.
Indent nested-list continuation lines to align under their item text.
Never split a sentence inside code, URLs, or version strings.
Use real `#` heading syntax for structural headings instead of bold text on its own line.
A natural prose lead-in to a code block does not need to become a heading.
Derive specification record titles from the body H1 for validation and graph labels.

## YAML Authoring

Use a `.yaml` extension unless a host or tool contract requires `.yml`.
Do not rely on YAML 1.1 truthy coercion of `on`, `off`, `yes`, and `no`, and quote such scalars.
Do not quote a scalar when its parsed type and value already match the consumer's need.
Use double quotes only when the actual consumer requires the exact string type or value, such as a YAML 1.1 scalar that would coerce, or a version-like or numeric-key scalar that must stay a string.
Use plain or double-quoted short scalars, folded blocks for wrapped logical strings, and literal blocks for meaningful line breaks.

## Dependency Selection

Before adding or upgrading a library or tool, check its registry for the latest stable version compatible with the target's runtime and dependency constraints.
Use the relevant registry, such as npm, Maven Central, PyPI, or crates.io, rather than treating a version in guidance as current.
Respect the target's lockfile, parent POM, BOM, version catalog, and existing pins.
Use the package manager's or build tool's native catalog for dependency versions when it supports catalogs.
Reference catalog entries instead of repeating version literals in consumers.
Treat historical version examples as examples.
Change a target pin only when the task authorizes that dependency change.

## Official References

Read the authoritative upstream documentation before deriving reference content from it.
Prefer vendor-provided Markdown or plain-text pages for the same subject and version.
Request `Accept: text/markdown` when the publisher supports that response format at the cited URL.
Use an official `llms.txt` or documentation index to find a page when its format or location is unclear.
Cite the specific page rather than replacing it with the discovery index.
Verify the response body and preserve the topic, version, and meaningful fragment when changing a source URL.
Use upstream raw-file URLs for source citations when the exact file and ref are verified.
Prefer branch-based source references and use a tag when a claim depends on a specific release.
Do not pin source references to commit, file, or content hashes.
For branch references, state the source basis as `YYYY-MM-DD <branch> branch`, such as `2026-10-31 main branch`.
Retain authoritative HTML pages when no equivalent text page exists.
Keep schemas, package artifacts, registry endpoints, and executable URLs in their native formats.
Keep authoritative citations out of body prose.
Record sources for a skill and its child references once in the owning `SKILL.md` frontmatter under `metadata.reference`.
In `SKILL.md`, use a literal block scalar for the reference mapping so the metadata value remains a string.
When that source metadata prevents a skill from meeting its size limit, keep the complete `metadata.reference` mapping once in a source ledger under the skill's `references/` directory and link it directly from the owning `SKILL.md`.
Preserve every source, version or tag, and URL mapping in that ledger.
Use concise source names as keys.
For documents without an owning skill, keep source metadata in that document's frontmatter.
Omit redundant words such as `Reference` or `README` from source names.
Record its version, tag, or other appropriate identifier in a separate field when available.
Do not repeat the source name in a version value unless it belongs to the official version label.
Use a list of mappings under one source name when distinct versions have distinct URLs.
Keep each `version` or `tag` and its corresponding `url` in the same mapping.
Do not add a read date to tag, release, or other non-branch references.
Use `url` with a scalar for one source page or a list for multiple pages of the same source version.
Never fabricate a commit or version.
Keep the original content faithful within the license and copyright of the source, and preserve its licensing and attribution.
Distinguish exact preservation of official source from our own authored or adapted examples: label an adapted example as adapted, and never call edited code verbatim.
