# Bundled Installer Dependencies

`yaml.cjs` bundles `yaml` 2.9.1 and `string-width` 9.0.0 for the standalone Harness installer.
The adjacent license files contain the upstream ISC and MIT licenses.
Rebuild the bundle from the locked root dependencies with `pnpm fix:harness-yaml`.
Run `pnpm check:harness-yaml` to verify that the committed bundle matches those dependencies.
