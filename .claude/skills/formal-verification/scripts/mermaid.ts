import type { models } from "./tlc.ts";

interface State {
  readonly initial: boolean;
  readonly values: Readonly<Record<string, string>>;
  readonly label: string;
}

export const projectGraph = (
  graph: string,
  current: string,
  view: (typeof models)[number]["view"]
): string => {
  const states = new Map<string, State>();
  const transitions: { from: string; to: string; action: string }[] = [];
  for (const raw of graph.split("\n")) {
    const line = raw.trim();
    const edge =
      /^(?<from>-?\d+) -> (?<to>-?\d+) \[label=(?<label>"(?:\\.|[^"\\])*")/u.exec(
        line
      );
    const node =
      /^(?<id>-?\d+) \[label=(?<label>"(?:\\.|[^"\\])*")(?<options>.*)$/u.exec(
        line
      );
    if (edge?.groups) {
      transitions.push({
        from: edge.groups.from,
        to: edge.groups.to,
        action: String(JSON.parse(edge.groups.label)).split("(")[0]
      });
    } else if (node?.groups) {
      const values = Object.fromEntries(
        [
          ...String(JSON.parse(node.groups.label)).matchAll(
            /^\/\\ (?<name>\w+) = (?<value>.+)$/gmu
          )
        ].map(({ groups }) => {
          const value = groups?.value ?? "";
          return [
            groups?.name ?? "",
            value.startsWith('"') ? String(JSON.parse(value)) : value
          ];
        })
      );
      states.set(node.groups.id, {
        initial: node.groups.options.includes("style = filled"),
        values,
        label: view.state(values)
      });
    } else if (/^-?\d+ (?:->|\[)/u.test(line)) {
      throw new Error(`Unsupported TLC graph entry: ${line}`);
    }
  }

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
      names.add(view.step(action, start.values));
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
