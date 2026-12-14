# Cargo workspace sample

The workspace shares package metadata and the local greeting dependency between a library and an application.
Install the stable Rust toolchain with rustfmt and Clippy.
Run the following commands from the workspace root.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm rust:doc
cargo run -p greeter -- Ada
```

Run `pnpm check:test` for the workspace tests alone.
Both Git hooks check Markdown before running the Cargo checks.
Update `Cargo.lock` separately when dependencies change.
