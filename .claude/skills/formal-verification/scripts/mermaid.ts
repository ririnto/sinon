import { parseGraph } from "./graph.ts";
import type { models } from "./tlc.ts";

export const projectGraph = (
  graph: string,
  current: string,
  view: (typeof models)[number]["view"]
): string => {
  const { states: nodes, transitions } = parseGraph(graph);
  const states = new Map(
    [...nodes].map(([id, node]) => [
      id,
      { ...node, label: view.state(node.values) }
    ])
  );
  const labels = new Set(
    [...states.values()].map(({ label }) => label).toSorted()
  );
  const ids = new Map<string, string>();
  const usedIds = new Set<string>();
  let next = 0;
  for (const { groups } of current.matchAll(
    /^ {2}(?<id>s\d+): (?<label>.+)$/gmu
  )) {
    if (groups && !usedIds.has(groups.id) && labels.delete(groups.label)) {
      ids.set(groups.label, groups.id);
      usedIds.add(groups.id);
    }
  }
  for (const label of labels) {
    while (usedIds.has(`s${next}`)) {
      next += 1;
    }
    ids.set(label, `s${next}`);
    next += 1;
  }
  const arrows = new Set(
    [...states.values()]
      .filter(({ initial }) => initial)
      .map(({ label }) => `  [*] --> ${ids.get(label)}`)
  );
  if (arrows.size === 0) {
    throw new Error("TLC graph has no initial state.");
  }
  const steps = new Map<string, Set<string>>();
  for (const { from, to, action } of transitions) {
    const start = states.get(from);
    const end = states.get(to);
    if (!start || !end) {
      throw new Error("TLC transition references an unknown state.");
    }
    if (start.label !== end.label) {
      const arrow = `  ${ids.get(start.label)} --> ${ids.get(end.label)}`;
      const names = steps.get(arrow) ?? new Set<string>();
      names.add(view.step(action.split("(")[0], start.values));
      steps.set(arrow, names);
    }
  }
  for (const [arrow, names] of steps) {
    arrows.add(`${arrow}: ${[...names].toSorted().join(" or ")}`);
  }
  return [
    "---",
    `title: "${view.title}"`,
    "---",
    "stateDiagram-v2",
    ...[...ids].map(([label, id]) => `  ${id}: ${label}`),
    ...current.split("\n").filter((line) => arrows.delete(line)),
    ...[...arrows].toSorted(),
    ""
  ].join("\n");
};
