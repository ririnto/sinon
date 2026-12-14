# Go Workspace Sample

This sample contains an application module and a sibling greeting module.
The application declares its dependency and local replacement in its own `go.mod`, so it works with or without `go.work`.
The project's golangci-lint configuration permits that local replacement.
Copy this directory into a project to own its configuration.
Install Go 1.27.0 or newer and the Node and pnpm versions declared in `package.json`.
Install project dependencies with `pnpm install --frozen-lockfile`.
The root `go.mod` pins the Go tools used by the Taskfile.

Exercise the application and each module with and without the workspace.

```sh
go run .
go test ./...
go test ./greeting/...
GOWORK=off go test ./...
(cd greeting && GOWORK=off go test ./...)
```

`pnpm check` runs Markdownlint, Go lint, formatting checks, NilAway and race tests across both modules.
Run `pnpm check:test` for the race tests alone.
`pnpm go:docs` serves local API documentation.
The project-owned hooks run those checks on commit and push, and both CI configurations use the same Taskfile.
