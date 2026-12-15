---
metadata:
  reference:
    TypeScript:
      url:
        - https://www.typescriptlang.org/docs/handbook/2/everyday-types.html
        - https://tsdoc.org/pages/intro/approach/
---

# TypeScript Rules

These rules extend the [common rules](../rules.md) for TypeScript files.
Read them together with that document.
The [pnpm tool reference](../tools/pnpm.md) owns TypeScript project detection, Oxc configuration, and native commands.

## Exports And TSDoc

TSDoc is optional for all declarations, exports, and members.
The lint check validates delimiter placement on existing blocks.
When present, TSDoc uses English and the multiline form.
Put the opening `/**` and closing `*/` delimiters on separate lines.
Put each TSDoc sentence on its own source line beginning with `*` when possible.

```ts
/**
 * Reports whether rendering should reduce prefetching.
 * A null value leaves the configured prefetch limit in effect.
 */
export type PressureSignal = (() => boolean) | null
```

Concise TSDoc states the contract, not a restatement of the name.
Add `@param` only when it clarifies a constraint, unit, nullability, or other meaning beyond the identifier and type.
Add `@return` only when it clarifies result meaning, constraints, units, or nullability beyond the signature.

## Function Bodies And Comments

The inline-comment rule rejects explanatory comments inside function bodies but preserves recognized type-checking, lint, formatting, coverage, source, and license directives.
Put braces around every `if` and `else` branch, including guard returns and one-line branches.
Use no trailing comma in TypeScript.

## Bindings And Recursion

Use `const` for values that do not need reassignment.
Prefer immutable data structures when the contract does not require mutation.
Use `readonly` for properties and arrays that must not change.
The common rules govern the conversion from mutable state.
Prefer recursion only when the actual call bound is stack-safe and the recursive form is clearer than an iterative form.
Do not replace an unbounded or unknown-depth loop with recursion.

## Type-Safe Inlining

Apply the common inlining rules and preserve the binding's TypeScript type.
