---
metadata:
  reference:
    Markdownlint CLI2 custom rules:
      url: https://github.com/DavidAnson/markdownlint-cli2#markdownlint-cli2jsonc
    Markdownlint relative-links plugin:
      url: https://github.com/theoludwig/markdownlint-rule-relative-links
---

# Copy Markdownlint rules

## Prose formatting

Copy [prose-format.ts](../plugins/harness/tooling/pnpm/rules/prose-format.ts) and its [MIT license](../plugins/harness/tooling/pnpm/rules/prose-format.LICENSE) into your repository's `rules/` directory.
Add `"rules/prose-format.ts"` to `customRules` in `.markdownlint-cli2.jsonc`.
If the configuration disables rules by default, set `"docs/prose-format": true` in `config`.
Use Markdownlint CLI2 with a Node.js runtime that can load TypeScript.
The rule has no runtime imports.

`docs/prose-format` checks headings and paragraphs, including list items, for multiple sentences on one source line and for common semicolon joins.
It checks table cells independently.
The rule uses English punctuation patterns and allows sentences to span multiple lines.
Some abbreviations followed by a capitalized word can match the sentence pattern.
The rule skips code and inline links.
It reports diagnostics without changing files under `--fix`.

From your repository root, run the configured loader against one sentence per line and then two sentences on one line.

```sh
printf '# Example\n\nStart the service.\nCheck its status.\n' |
  pnpm exec markdownlint-cli2 --no-globs -
printf '# Example\n\nStart the service. Check its status.\n' |
  pnpm exec markdownlint-cli2 --no-globs -
```

The first command exits 0.
The second exits 1 and reports `docs/prose-format` on line 3.
Run your repository's regular Markdown check before replacing an existing rule with the same ID.
In Sinon, run `pnpm check:test:unit rules/markdownlint-cli2.test.ts` for the copied-source probe.

## Character rules

Copy the files for each rule you adopt into your repository's `rules/` directory.

| Rule | Files |
| --- | --- |
| `docs/no-box-drawing` | [Rule](../rules/no-box-drawing.ts), [test](../rules/no-box-drawing.test.ts), and [license](../rules/no-box-drawing.LICENSE) |
| `docs/no-em-dash` | [Rule](../rules/no-em-dash.ts), [prose helper](../rules/markdown-prose.ts), [test](../rules/no-em-dash.test.ts), and [license](../rules/no-em-dash.LICENSE) |

Merge these entries into `.markdownlint-cli2.jsonc` for both rules.

```json
{
  "config": {
    "docs/no-box-drawing": true,
    "docs/no-em-dash": true
  },
  "customRules": ["rules/no-box-drawing.ts", "rules/no-em-dash.ts"]
}
```

For U+2500 through U+257F diagnostics and fixtures, see the [box-drawing guide](no-box-drawing.md).
`docs/no-em-dash` reports U+2014 in paragraphs, list items, and GitHub alerts.
It skips headings, literal quotations, ordinary block quotes, Markdown code spans and blocks, links and images, frontmatter, license files, and documents marked as generated.
It checks the contents of inline HTML `<code>` as prose.

Run your repository's Markdown check and use Vitest to run the copied tests.

```sh
pnpm exec vitest run rules/no-box-drawing.test.ts rules/no-em-dash.test.ts
```

## Other Markdown checks

Keep `markdownlint-rule-relative-links` for path and heading resolution.
Keep skill link and frontmatter rules tied to the repository's package layout.
The [Harness pnpm profile](../plugins/harness/docs/tools/pnpm.md) describes its authored-prose and table rules.
Workgraph checks em dashes in headings, tables, and quotations, and checks table delimiters in generated files.
