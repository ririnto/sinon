import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";

import { parseGraph } from "./graph.ts";

export interface Step {
  readonly action: string;
  readonly values: Readonly<Record<string, string>>;
}

export const observe = <T>(operation: Promise<T>) => {
  const result = Promise.allSettled([operation]);
  return async () => {
    await setImmediate();
    const [settled] = await Promise.race([result, Promise.resolve([])]);
    return settled;
  };
};

export const schedules = (graph: string, automatic: readonly string[]) => {
  const { states, transitions } = parseGraph(graph);
  const edges = Map.groupBy(
    transitions.filter(({ from, to }) => from !== to),
    ({ from }) => from
  );
  const pending = [...states]
    .filter(([, state]) => state.initial)
    .map(([to]) => [{ to, action: "Init" }]);
  const paths: Step[][] = [];
  while (pending.length > 0) {
    const path = pending.pop();
    const last = path?.at(-1);
    assert.ok(path && last);
    const next = edges.get(last.to) ?? [];
    if (next.length === 0) {
      const steps: Step[] = [];
      for (const { action, to } of path) {
        const input = automatic.includes(action) ? steps.pop()?.action : action;
        const state = states.get(to);
        assert.ok(input !== undefined && state, action);
        steps.push({ action: input, values: state.values });
      }
      paths.push(steps);
    } else {
      const internal = next.filter(({ action }) => automatic.includes(action));
      assert.ok(internal.length <= 1, "Ambiguous automatic transition");
      for (const edge of internal.length ? internal : next) {
        assert.ok(
          !path.some(({ to }) => to === edge.to),
          "Unexpected lifecycle cycle"
        );
        pending.push([...path, edge]);
      }
    }
  }
  return paths;
};
