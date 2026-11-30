# Copy the box-drawing rule

Copy [no-box-drawing.ts](../plugins/harness/tooling/pnpm/rules/no-box-drawing.ts) and its [MIT license](../plugins/harness/tooling/pnpm/rules/no-box-drawing.LICENSE) to `rules/`.
Register `rules/no-box-drawing.ts` in `customRules` and set `docs/no-box-drawing` to `true` in `config`.
Run `pnpm check:markdownlint-cli2` from the project root.
The rule reports the first U+2500 through U+257F character on each line, including in code.
Use ASCII tree markers such as `+--` and `|`.
