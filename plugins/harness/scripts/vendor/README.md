# Bundled YAML Parser

`yaml.cjs` bundles `yaml` 2.9.1 for the standalone Harness installer.
The adjacent `yaml-LICENSE` contains the upstream ISC license.
Rebuild the bundle from the locked root dependencies with `pnpm fix:harness-yaml`.
Run `pnpm check:harness-yaml` to verify that the committed bundle matches those dependencies.
