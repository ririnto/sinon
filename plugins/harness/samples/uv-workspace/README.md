# uv workspace sample

The application consumes the greeting library as a workspace dependency.
Install Python 3.12 or later and uv.
Run the following commands from the workspace root.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm uv:doc
uv run --package workspace-greeter greeter Ada
uv run poe build
```

Run `pnpm check:uv` for Ruff or `pnpm check:test` for the application tests.
Both Git hooks check Markdown before running Ruff and the tests.
Update `uv.lock` separately when dependencies change.
The Python commands use Poe tasks in `pyproject.toml`.
Run `uv run poe --help` to list them.
