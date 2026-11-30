# Copy the box-drawing rule

Copy [no-box-drawing.ts](../rules/no-box-drawing.ts), its [test](../rules/no-box-drawing.test.ts), and its [MIT license](../rules/no-box-drawing.LICENSE) to `rules/`.
Register `rules/no-box-drawing.ts` in `customRules` and set `docs/no-box-drawing` to `true` in `config`.
The rule reports the first U+2500 through U+257F character on each line, including in code.
It reports the UTF-16 source column and leaves the file unchanged with `--fix`.
Use ASCII tree markers such as `+--` and `|`.

## Verify the rule

From your repository root, run both fixtures through Markdownlint CLI2.

```sh
printf '# Tree\n\n```text\n+-- root\n|   child\n```\n' |
  pnpm exec markdownlint-cli2 --no-globs -
node -e 'process.stdout.write("# Tree\n\n\u2500 root\n")' |
  pnpm exec markdownlint-cli2 --no-globs -
```

The ASCII tree exits 0.
The U+2500 fixture exits 1 and reports `docs/no-box-drawing` on line 3, column 1.
Run `pnpm exec vitest run rules/no-box-drawing.test.ts` and your repository's Markdown check.
