interface State {
  readonly initial: boolean;
  readonly values: Readonly<Record<string, string>>;
}

export const parseGraph = (graph: string) => {
  const states = new Map<string, State>();
  const transitions: { from: string; to: string; action: string }[] = [];
  for (const raw of new Set(graph.split("\n"))) {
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
        action: String(JSON.parse(edge.groups.label))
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
        values
      });
    } else if (/^-?\d+ (?:->|\[)/u.test(line)) {
      throw new Error(`Unsupported TLC graph entry: ${line}`);
    }
  }
  return { states, transitions };
};
