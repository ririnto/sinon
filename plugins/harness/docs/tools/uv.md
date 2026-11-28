---
metadata:
  reference:
    uv:
      url:
        - https://docs.astral.sh/uv/guides/projects/sync/
        - https://docs.astral.sh/uv/concepts/projects/dependencies/
        - https://docs.astral.sh/uv/getting-started/installation/
    Sphinx:
      url:
        - https://www.sphinx-doc.org/en/master/usage/extensions/autodoc.html
        - https://www.sphinx-doc.org/en/master/man/sphinx-apidoc.html
        - https://www.sphinx-doc.org/en/master/man/sphinx-build.html
    Ruff:
      version: 0.17.3
      url:
        - https://github.com/astral-sh/ruff/releases/tag/0.17.3
        - https://docs.astral.sh/ruff/configuration/
        - https://docs.astral.sh/ruff/rules/
        - https://docs.astral.sh/ruff/rules/forward-annotation-syntax-error/
        - https://docs.astral.sh/ruff/rules/duplicate-bases/
        - https://docs.astral.sh/ruff/rules/unexpected-special-method-signature/
        - https://docs.astral.sh/ruff/rules/asyncio-dangling-task/
        - https://docs.astral.sh/ruff/rules/missing-type-function-argument/
        - https://docs.astral.sh/ruff/rules/missing-return-type-undocumented-public-function/
        - https://docs.astral.sh/ruff/rules/multi-line-summary-second-line/
        - https://docs.astral.sh/ruff/rules/new-line-after-last-paragraph/
    setup-uv:
      tag: v10.3.3
      url: https://raw.githubusercontent.com/astral-sh/setup-uv/v10.3.3/README.md
    Dependabot:
      url: https://docs.github.com/en/code-security/dependabot/dependabot-version-updates/configuration-options-for-the-dependabot.yml-file
---

# uv Tool Reference

This document owns the `uv` profile commands, dependencies, and target integration rules for Python targets.
It accompanies the [Python language rules](../languages/python.md) and [shared rules](../rules.md).
Native configuration sources live under `tooling/uv/`.

## Scope And Detection

Select the `uv` profile for a root that has `pyproject.toml` with a `[tool.uv]` table or a `uv.lock` file.
A `pyproject.toml` alone does not prove uv.
An explicit `uv` selection always wins over detection.
The profile requires an existing project managed by uv and never invents project identity.
For a new empty target, report the initialization gap and run only `uv init` when the user asks for project creation.

## Toolchain

- uv: check the official releases for the latest stable version compatible with the target, then use its official installer.
- Python: the target's `requires-python` field stays authoritative.
- Ruff: `>= 0.17.3,<0.18` through the `dev` dependency group.

These bounds record the source profile's selected versions, not the latest PyPI releases.
Before adding or upgrading Ruff, check PyPI for the latest stable version compatible with the target's `requires-python` and existing constraints.
Honor a newer target-pinned version instead of downgrading it.
Review the target manifest and lockfile before widening a `0.x` minor bound.
Dependabot does not scan arbitrary fragments, so the target's merged `pyproject.toml` remains the native update manifest.
Do not install global Python toolchains to fill a local gap.
Name the gap instead.

## Native Configuration Sources

| Source file | Destination | Write rule |
| --- | --- | --- |
| `tooling/uv/pyproject.fragment.toml` | merge into existing `pyproject.toml` | merge only the `[tool.uv]` and `[dependency-groups]` tables |
| `tooling/uv/ruff.toml` | `ruff.toml` at the project root | create; merge keys when a Ruff config already exists |
| `tooling/uv/.editorconfig` | merge into existing `.editorconfig` | merge only missing sections and keys |

Merge never replaces a whole manifest.
Keep the target's `project` table, name, version, and dependencies untouched.
Never convert a real Python package into a virtual project: when the target declares `package = true`, or builds a distributable wheel or sdist, the existing value stays.
Add `[tool.uv] package = false` only when the target has no `[tool.uv]` table and is an application environment.
Merge `[dependency-groups]` by group name: add a missing group, and add missing requirements to an existing group.
Never replace or drop the target's own group entries.
Preserve existing target hook owners through the shared pnpm profile's bounded integration.
Do not install a competing Python pre-commit configuration.

The Ruff configuration extends native defaults with `B` for common bugs, `I` for imports, `UP` for supported syntax, and `ASYNC` for asynchronous code defects.
Ruff also reports invalid forward annotations, duplicate base classes, incompatible special-method signatures, and unreferenced asyncio tasks.
Merge `extend-select` entries with the target's existing selections.
Add `PLE0241` to the target's existing `unfixable` list so the class author chooses which base to keep.
Keep its `target-version` and `requires-python` constraints so syntax suggestions match the supported runtime.
The profile adds `PTH` for pathlib replacements and explicit annotation and docstring rules.
Read the [Python annotation requirements](../languages/python.md#syntax-and-style) when configuring the annotation checks.
The selected checks are `ANN001` through `ANN003`, `ANN201`, `ANN204`, `ANN205`, and `ANN206`.
`ANN202` is not selected.
Read the [Python docstring requirements](../languages/python.md#documentation) when configuring documentation checks.
The selected docstring checks are `D209` and `D213`.
Review public contracts for useful docstrings without requiring boilerplate for trivial declarations.
The profile enables no preview rules and avoids formatter-conflicting rules such as `D203`, `D206`, and `D212`.
Its 120-column line length matches the Python EditorConfig section.

## Validation Commands

Use the [project baseline](baseline.md) for the root pnpm manifest, catalog, Markdownlint configuration and real Husky hooks.
The hooks in `tooling/uv/.husky/` run the shared check before Ruff lint and format checks on both commit and push.
Retain the target's own Python test owner when composing an additional push gate.

Run inside the project root after `uv sync`.
The resolver tries the named executable on `PATH` before running the original uv command:

```sh
sh .harness/run-tool.sh uv ruff check .
sh .harness/run-tool.sh uv ruff format --check .
```

`ruff format --check` never rewrites files.
`sh .harness/run-tool.sh uv ruff check --fix` applies safe lint fixes.
There is no bundled Python test runner.
Use the target's own test command when it has one.

## API Documentation

For a Python library, copy `tooling/uv/docs/conf.py` and `index.rst` into the target's `docs/` directory when those files do not exist.
Merge with existing Sphinx configuration when the target already owns documentation.
The supplied configuration reads the project name from `pyproject.toml`.
Merge the `docs` dependency group from the uv fragment into the target manifest, retaining its Python version and existing constraints.
The conditional `tomli` dependency supplies TOML parsing on Python versions before 3.11.
Select a Sphinx release compatible with the target Python version and lock it with `uv sync --group docs`.
Sphinx autodoc imports the documented package.
Make the package and its dependencies importable in the Python environment of the selected Sphinx binary and account for import-time side effects.

Generate Sphinx API source files for the actual public package directory, then build the HTML site:

```sh
sh .harness/run-tool.sh uv-docs sphinx-apidoc -o docs/api src/example_package
pnpm run uv:doc
```

Replace `src/example_package` with the target's real package path.
For multiple public packages, generate each package's sources and compose the target's toctree without overwriting existing authored pages.
Inspect `docs/api/modules.rst` and generated module directives to ensure they cover the intended API.
The shipped index expects that file.
The `uv:doc` script runs `sh .harness/run-tool.sh uv-docs sphinx-build -n -W -b html docs build/api-docs`.
`-n` reports unresolved references and `-W` fails on warnings.
Fix reported docstrings, imports, or references and rerun generation.
The generated HTML belongs in ignored build output; generated source ownership follows the target's documentation convention.

## CI Behavior

The GitHub catalog `ci/github/uv.yaml` and GitLab catalog `ci/gitlab/uv.gitlab-ci.yaml` run the same two checks in one job against the project root.
Before adopting catalog action or image versions, check their official releases against the target's Python baseline and CI policy.
Keep compatible target pins.
Copy `tooling/run-tool.sh` to `.harness/run-tool.sh` when updating an existing profile.
A working-directory adjustment is required when the project is not at the repository root.
Set the job's working directory instead of changing the commands.
The GitLab job declares `stage: validate`.
Add that stage to the target's pipeline stages when it does not exist.

## Known Limitations

- Follow the [Python documentation review requirements](../languages/python.md#documentation) for docstring layout beyond Ruff's checks.
- A local run needs the uv executable.
  When it is missing, report the gap and run nothing in its place.
- `uv.lock` is generated output.
  Never copy it from this plugin.
