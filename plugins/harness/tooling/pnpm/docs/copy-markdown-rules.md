# Copy the Markdown rules

Copy these files from `tooling/pnpm/rules/` to your repository's `rules/` directory.
Use the Node.js runtime and dependencies selected by the pnpm profile.

| Rule | Files |
| --- | --- |
| `docs/prose-format` | `prose-format.ts` and `prose-format.LICENSE` |
| `docs/no-box-drawing` | `no-box-drawing.ts`, `no-box-drawing.test.ts`, and `no-box-drawing.LICENSE` |
| `docs/no-em-dash` | `no-em-dash.ts`, `markdown-prose.ts`, `no-em-dash.test.ts`, and `no-em-dash.LICENSE` |

Merge these entries into your `.markdownlint-cli2.jsonc`.
When migrating the former box search-replace setup, remove its box entry and remove the plugin registration and dependency if no other search-replace rules use them.

```json
{
  "config": {
    "docs/no-box-drawing": true,
    "docs/no-em-dash": true,
    "docs/prose-format": true
  },
  "customRules": [
    "rules/no-box-drawing.ts",
    "rules/no-em-dash.ts",
    "rules/prose-format.ts"
  ]
}
```

## Coverage

- `docs/prose-format` checks English sentence and semicolon joins in headings, paragraphs, and individual table cells.
  It skips Markdown code, links, and frontmatter, and leaves Korean prose alone.
- `docs/no-box-drawing` checks U+2500 through U+257F in Markdown source, including code.
  Use `+--` and `|` for ASCII trees.
- `docs/no-em-dash` checks paragraphs, list items, and GitHub alerts.
  It skips headings, literal quotations, ordinary block quotes, Markdown code spans and blocks, links and images, frontmatter, license files, and documents marked as generated.
  Inline HTML `<code>` contents are checked as prose.

## Verify the copy

Run the profile's Markdownlint command and the two character-rule behavior tests.

```sh
pnpm check:markdownlint-cli2
pnpm exec vitest run rules/no-box-drawing.test.ts rules/no-em-dash.test.ts
```

Copy `scripts/check-typescript-scripts.ts` and `scripts/typescript-script-allowlist.json` with the profile's `check:typescript-scripts` package script.
Run `pnpm check:typescript-scripts` from the target project root in a Git checkout.
The check reports `.cjs` and `.mjs` paths in the Git index or unignored working tree.
For a host that requires one of those extensions, record the exact project-relative path and a nonempty reason in the allowlist.
