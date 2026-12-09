# Storybook Smoke Fixtures

These stories exercise the materialized HTML and React Storybook renderers.
Run `pnpm check:network:consumers` from the repository root.
The check materializes each renderer in a disposable directory and compiles the stories.
It does not verify browser interaction or appearance.
