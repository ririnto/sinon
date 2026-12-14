# Maven reactor sample

This project builds a catalog module and a checkout module that consumes the catalog.
The root POM manages dependency and plugin versions for both modules.
Use JDK 25 and the Node.js range and pnpm pin in `package.json`.

Run `pnpm install --frozen-lockfile` to install the baseline checks and Git hooks.

Run `pnpm check` to check Markdown and verify the entire reactor.
Run `pnpm check:test` for `./mvnw verify`, which checks formatting, Checkstyle, compilation, and tests.
Run `./mvnw -pl checkout -am test` to build and test checkout with its reactor dependencies.
Both Git hooks check Markdown before verifying the reactor.
