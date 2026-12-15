# Invoice workspace

This sample uses pnpm workspaces and a shared dependency catalog.
The invoice package validates line items and imports the money package through a workspace dependency.
Node.js runs the TypeScript tests directly, and esbuild bundles the invoice CLI as JavaScript.

The Harness sample materializer copies the Oxlint and Oxfmt configurations under their active names.
If you copy the sample manually, rename `oxlint.config.sample.ts` to `oxlint.config.ts` and `oxfmt.config.sample.ts` to `oxfmt.config.ts` in the copied sample root before running the checks.

Use the Node.js range and pnpm pin in `package.json`.
Use the [pnpm installation guide](https://pnpm.io/installation#installing-a-specific-version) to install the version declared in `package.json` under `packageManager`.
Start in the copied sample root.
Initialize Git if the sample does not already belong to a repository.

```sh
git init
pnpm install --frozen-lockfile
pnpm check
pnpm build
node packages/invoice/dist/invoice.js '[{"unitCents":199,"quantity":3}]'
```

The CLI prints `597`, the total in cents.
`pnpm check` runs lint, type checking and `pnpm check:test`.
Run `pnpm check:typecheck` to check both packages, their tests and the workspace tooling without building the CLI.
Run `pnpm check:test:money`, `pnpm check:test:invoice`, or `pnpm check:test:rules` to select one suite.
The invoice test builds a temporary CLI, so each suite works before the first build and leaves existing output intact.
Use `pnpm build` to update `packages/invoice/dist/invoice.js`.
