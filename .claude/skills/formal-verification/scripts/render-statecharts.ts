import { Buffer } from "node:buffer";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { render } from "pele";

import { projectGraph } from "./mermaid.ts";
import { models, runTlc } from "./tlc.ts";

const style = `<style>
.pele {
  --pele-bg: #ffffff;
  --pele-fg: #1c1c1c;
  --pele-muted: #656565;
  --pele-line: #808080;
  --pele-surface: #fcfcfc;
  --pele-surface-alt: #f1f1f1;
  --pele-border: #c9c9c9;
}
.pele .blue rect { fill: #c3e0ff; }
.pele .orange rect { fill: #f0d3bf; }
.pele .purple rect { fill: #e3d5ff; }
.pele .yellow rect { fill: #f0dcbf; }
.pele .teal rect { fill: #bfe3df; }
.pele .tan rect { fill: #e5d9ce; }
.pele .pink rect { fill: #ffcbe6; }
.pele .breaks rect {
  fill: #ffecee !important;
  stroke: #e72e3b !important;
  stroke-width: 2.5px !important;
}
.pele .breaks text {
  fill: #cd2834 !important;
}
.pele .mayBreak rect {
  fill: #fff3e6 !important;
  stroke: #e8730c !important;
  stroke-width: 2.5px !important;
}
.pele .mayBreak text {
  fill: #b85a06 !important;
}
.pele .bugPath rect {
  stroke: #1680f3 !important;
  stroke-width: 2.5px !important;
}
.pele .repeats rect {
  stroke: #9b35d6 !important;
  stroke-width: 2.5px !important;
  stroke-dasharray: 6 3;
}
@media (prefers-color-scheme: dark) {
  .pele {
    --pele-bg: #1f1f1f;
    --pele-fg: #f5f5f5;
    --pele-muted: #acacac;
    --pele-line: #939393;
    --pele-surface: #121212;
    --pele-surface-alt: #2c2c2c;
    --pele-border: #4e4e4e;
  }
  .pele .blue rect { fill: #1b3857; }
  .pele .orange rect { fill: #573117; }
  .pele .purple rect { fill: #3c2e57; }
  .pele .yellow rect { fill: #573d17; }
  .pele .teal rect { fill: #174641; }
  .pele .tan rect { fill: #3d3127; }
  .pele .pink rect { fill: #57233e; }
  .pele .breaks rect {
    fill: #2e2021 !important;
    stroke: #cf2b35 !important;
  }
  .pele .breaks text {
    fill: #ff6463 !important;
  }
  .pele .mayBreak rect {
    fill: #2e2619 !important;
    stroke: #d0700f !important;
  }
  .pele .mayBreak text {
    fill: #ffa257 !important;
  }
  .pele .bugPath rect {
    stroke: #116dd2 !important;
  }
  .pele .repeats rect {
    stroke: #9a3fcf !important;
  }
}
</style>`;

const check = process.argv.includes("--check");
for (const model of models) {
  const { status, graph } = runTlc(model, [], true);
  if (graph === undefined) {
    process.exitCode ??= status || 1;
  } else {
    const base = `${model.topic}/${model.name}`;
    const source = new URL(`../references/${base}.mmd`, import.meta.url);
    const current = existsSync(source) ? readFileSync(source, "utf-8") : "";
    const mermaid = projectGraph(graph, current, model.view);
    const { svg } = render(mermaid, {
      limit: 1_000_000,
      outputLimit: 8_000_000,
      maxEdges: 10_000
    });
    const rootEnd = svg.indexOf(">") + 1;
    const expected = Buffer.from(
      `${svg.slice(0, rootEnd)}${style}${svg.slice(rootEnd)}`
    );
    const output = new URL(`../references/${base}.svg`, import.meta.url);
    if (check) {
      if (
        current !== mermaid ||
        !existsSync(output) ||
        !expected.equals(readFileSync(output))
      ) {
        console.error(
          `references/${base} statechart is stale. Run pnpm fix:statecharts.`
        );
        process.exitCode = 1;
      }
    } else {
      writeFileSync(source, mermaid);
      writeFileSync(output, expected);
    }
  }
}
