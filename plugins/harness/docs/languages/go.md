---
metadata:
  reference:
    Go:
      url:
        - https://go.dev/doc/effective_go
        - https://go.dev/doc/comment
---

# Go Language Rules

This document owns Go-specific rules for the `go` profile.
The [shared rules](../rules.md) apply alongside these Go-only invariants.
The [Go tool reference](../tools/go.md) owns commands and configuration.

## Errors

Wrap errors with `%w` so callers can inspect the chain.
Return the error rather than logging it.
Log at the boundary where handling ends.
Name error variables `err` and check them immediately after the call.
Do not discard errors with `_`.
The linter gate enforces this.
Sentinel errors stay package-level and named `ErrXxx`.
Error types stay named `XxxError`.

## Context And Concurrency

Pass `context.Context` as the first parameter of request-scoped functions.
Do not store contexts in structs.
Pass them explicitly.
Every goroutine launched inside a function must have a documented shutdown path: a context cancellation, a channel close, or a `WaitGroup` the caller joins.
Never share memory between goroutines without synchronization.
The race detector gate enforces this.

## Interfaces And Values

Define interfaces where they are consumed, not where they are implemented.
Accept interfaces, return concrete types.
Take pointer receivers only when mutation or shared identity is needed.
Keep value receivers as the default for small structs.
Use `any` over `interface{}` in new code.

## Strings, Maps, And Slices

Use `strings.Builder` for repeated concatenation in loops.
Copy or pre-size maps and slices in hot paths.
`make(T, 0, n)` states the intent.
Never rely on map iteration order.
Sort keys when order is observable.
Use `slices` and `maps` packages over hand-written loops for standard operations.

## Documentation

Document exported contracts when the declaration alone does not explain their behavior.
Explain constraints, results, errors, and relevant links when callers need them.
Start a declaration's doc comment with its name.
Package comments state the package's single responsibility.
Comments stay grammatical English prose with no restatement of the signature.
Go doc syntax owns the format.
Put each sentence in a Go doc comment on its own source line when possible.
Do not force Kotlin KDoc or Javadoc tags onto it.

## Testing

Table-driven tests with subtests are the default shape for pure logic.
Name test cases by the behavior they protect.
Use `t.Parallel()` for independent cases.
Test observable output, not implementation wording.
