# uv workspace sample

The application consumes the greeting library as a workspace dependency.
Install Python 3.12 or later and uv, then run:

```sh
pnpm install
uv sync --all-packages
pnpm check:uv
pnpm check:test:uv
pnpm uv:doc
uv run --package workspace-greeter greeter Ada
uv run poe build
```

Both hooks run Markdownlint, Ruff and the application tests through pnpm.
The Python commands use Poe tasks in `pyproject.toml`.
Run `uv run poe --help` to list them.
